import base64
import json
import logging
import re
from datetime import datetime, timedelta, timezone
from typing import Any

import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import settings
from ..dependencies import get_db
from ..language import language_instruction
from ..models import Document, Flashcard, FocusSession, Note, Task, User
from ..security import get_current_user
from .data import row_values

router = APIRouter(prefix="/api/study", tags=["study tools"])
logger = logging.getLogger(__name__)


class SourceRequest(BaseModel):
    source_type: str
    source_id: str
    count: int = Field(default=12, ge=4, le=40)


class ReviewRequest(BaseModel):
    rating: int = Field(ge=0, le=5)


class ImageSolveRequest(BaseModel):
    image_base64: str = Field(min_length=100, max_length=12_000_000)
    mime_type: str = "image/jpeg"
    question: str = Field(default="Solve or explain what is shown, step by step.", max_length=1000)


class FocusSessionRequest(BaseModel):
    task_id: str | None = None
    duration_seconds: int = Field(ge=60, le=7200)
    session_type: str = "focus"
    started_at: datetime
    completed_at: datetime


def source_text(source_type: str, source_id: str, db: Session, user: User) -> tuple[str, str]:
    if source_type == "document":
        source = db.scalar(select(Document).where(Document.id == source_id, Document.owner_id == user.id))
        if source:
            return source.title, source.content
    elif source_type == "note":
        source = db.scalar(select(Note).where(Note.id == source_id, Note.owner_id == user.id))
        if source:
            return source.title, source.content
    else:
        raise HTTPException(422, "source_type must be document or note")
    raise HTTPException(404, "Study source not found")


async def generate(prompt: str, *, image: dict[str, str] | None = None) -> str:
    if not settings.gemini_api_key:
        raise HTTPException(503, "AI tools are not configured. Set GEMINI_API_KEY in .env.")
    parts: list[dict[str, Any]] = [{"text": prompt}]
    if image:
        parts.append({"inline_data": {"mime_type": image["mime_type"], "data": image["data"]}})
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{settings.gemini_model}:generateContent"
    try:
        async with httpx.AsyncClient(timeout=90) as client:
            response = await client.post(url, headers={"x-goog-api-key": settings.gemini_api_key}, json={"contents": [{"parts": parts}], "generationConfig": {"responseMimeType": "application/json"}})
            response.raise_for_status()
            payload = response.json()
            candidates = payload.get("candidates") or []
            output = "".join(part.get("text", "") for part in (candidates[0].get("content", {}).get("parts", []) if candidates else []) if isinstance(part, dict))
            if not output.strip():
                raise ValueError("Empty response")
            return output
    except httpx.HTTPStatusError as exc:
        logger.warning("Gemini study request returned HTTP %s", exc.response.status_code)
        raise HTTPException(502, "Gemini could not complete this study request. Check backend model access.") from None
    except (httpx.HTTPError, KeyError, IndexError, ValueError) as exc:
        logger.warning("Gemini study request failed (%s)", type(exc).__name__)
        raise HTTPException(502, "AI study tools are temporarily unavailable. Please try again.") from None


def parse_json(text: str) -> Any:
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        match = re.search(r"\{.*\}|\[.*\]", text, re.DOTALL)
        if not match:
            raise HTTPException(502, "Gemini returned an invalid study response.") from None
        try:
            return json.loads(match.group(0))
        except json.JSONDecodeError:
            raise HTTPException(502, "Gemini returned an invalid study response.") from None


@router.post("/flashcards")
async def generate_flashcards(body: SourceRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    title, content = source_text(body.source_type, body.source_id, db, user)
    generated = await generate(f"Create {body.count} high-quality active-recall flashcards from this study source. Keep each front concise and each back accurate and explanatory. {language_instruction(user.preferred_language)} Return JSON only as {{\"cards\":[{{\"front\":\"...\",\"back\":\"...\"}}]}}. Source title: {title}\nSOURCE:\n{content[:70000]}")
    payload = parse_json(generated)
    cards = payload.get("cards", []) if isinstance(payload, dict) else payload
    if not isinstance(cards, list) or not cards:
        raise HTTPException(502, "Gemini did not produce any flashcards.")
    rows = [Flashcard(owner_id=user.id, source_type=body.source_type, source_id=body.source_id, front=str(card.get("front", "")).strip(), back=str(card.get("back", "")).strip()) for card in cards[:body.count] if isinstance(card, dict) and str(card.get("front", "")).strip() and str(card.get("back", "")).strip()]
    if not rows:
        raise HTTPException(502, "Gemini returned incomplete flashcards.")
    db.add_all(rows)
    db.commit()
    for row in rows:
        db.refresh(row)
    return [row_values(row) for row in rows]


@router.post("/quiz")
async def generate_quiz(body: SourceRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    title, content = source_text(body.source_type, body.source_id, db, user)
    prompt = f"Create {body.count} varied study questions from the source. Mix multiple-choice (4 options), short-answer, and true/false. Include correct answer and a concise explanation. {language_instruction(user.preferred_language)} Keep \"type\" values as multiple_choice|short_answer|true_false. Return JSON only as {{\"title\":\"...\",\"questions\":[{{\"type\":\"multiple_choice|short_answer|true_false\",\"question\":\"...\",\"options\":[\"...\"],\"answer\":\"...\",\"explanation\":\"...\"}}]}}. Source title: {title}\nSOURCE:\n{content[:70000]}"
    payload = parse_json(await generate(prompt))
    questions = payload.get("questions", []) if isinstance(payload, dict) else []
    if not isinstance(questions, list) or not questions:
        raise HTTPException(502, "Gemini did not produce quiz questions.")
    return {"title": str(payload.get("title") or f"Practice: {title}"), "questions": questions[:body.count]}


@router.post("/summary")
async def audio_summary(body: SourceRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    title, content = source_text(body.source_type, body.source_id, db, user)
    text = await generate(f"Write a short spoken audio recap (about 1 to 2 minutes) of the study source. Use natural, clear sentences without headings or markdown. Include only the most important ideas. {language_instruction(user.preferred_language)} Return JSON {{\"summary\":\"...\"}}. Title: {title}\nSOURCE:\n{content[:70000]}")
    parsed = parse_json(text)
    if not isinstance(parsed, dict) or not isinstance(parsed.get("summary"), str):
        raise HTTPException(502, "Gemini did not return a summary.")
    return {"title": title, "summary": parsed["summary"]}


@router.post("/syllabus")
async def parse_syllabus(body: SourceRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    title, content = source_text("document", body.source_id, db, user)
    parsed = parse_json(await generate(f"Extract only explicitly stated upcoming assignments, exams, and recurring class schedule items from this syllabus. Never invent dates or times. Use ISO dates YYYY-MM-DD and 24-hour times HH:MM. {language_instruction(user.preferred_language)} Keep day names in English (Monday..Sunday) and priority in English (low|medium|high). Return JSON {{\"tasks\":[{{\"title\":\"...\",\"course\":\"...\",\"due_date\":\"YYYY-MM-DD or null\",\"priority\":\"low|medium|high\"}}],\"classes\":[{{\"title\":\"...\",\"day\":\"Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday\",\"start_time\":\"HH:MM\",\"end_time\":\"HH:MM\",\"location\":\"...\"}}]}}. If a year is absent, use the next future occurrence of the stated month/day. Source: {title}\n{content[:70000]}"))
    return parsed


def validate_image_payload(body: ImageSolveRequest) -> dict[str, str]:
    if body.mime_type not in {"image/jpeg", "image/png", "image/webp"}:
        raise HTTPException(415, "Use a JPG, PNG, or WebP image.")
    try:
        data = base64.b64decode(body.image_base64, validate=True)
    except ValueError:
        raise HTTPException(422, "The uploaded image is not valid base64.") from None
    if len(data) > 8 * 1024 * 1024:
        raise HTTPException(413, "Image must be under 8 MB.")
    return {"mime_type": body.mime_type, "data": base64.b64encode(data).decode("ascii")}


@router.post("/summary-image")
async def audio_summary_image(body: ImageSolveRequest, user: User = Depends(get_current_user)):
    image = validate_image_payload(body)
    text = await generate(
        "Read the provided photo (whiteboard notes, slides, textbook page, or handout) carefully. "
        "Write a short spoken audio recap (about 1 to 2 minutes) explaining the key ideas shown in natural, "
        f"clear sentences without headings, markdown, or LaTeX. If anything is unreadable, mention it briefly. {language_instruction(user.preferred_language)} "
        "Return JSON {\"title\":\"short descriptive title\",\"summary\":\"...\"}.",
        image=image,
    )
    parsed = parse_json(text)
    if not isinstance(parsed, dict) or not isinstance(parsed.get("summary"), str):
        raise HTTPException(502, "Gemini could not create a recap from this image.")
    return {"title": str(parsed.get("title") or "Photo recap").strip(), "summary": parsed["summary"].strip()}


@router.post("/syllabus-image")
async def parse_syllabus_image(body: ImageSolveRequest, user: User = Depends(get_current_user)):
    image = validate_image_payload(body)
    parsed = parse_json(await generate(
        "Read the provided photo (whiteboard schedule, syllabus handout, notice board, or class timetable). "
        "Extract only explicitly stated upcoming assignments, exams, deadlines, and recurring class schedule items. "
        f"Never invent dates or times. Use ISO dates YYYY-MM-DD and 24-hour times HH:MM. {language_instruction(user.preferred_language)} "
        "Keep day names in English (Monday..Sunday) and priority in English (low|medium|high). "
        "Return JSON {\"tasks\":[{\"title\":\"...\",\"course\":\"...\",\"due_date\":\"YYYY-MM-DD or null\",\"priority\":\"low|medium|high\"}],"
        "\"classes\":[{\"title\":\"...\",\"day\":\"Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday\",\"start_time\":\"HH:MM\",\"end_time\":\"HH:MM\",\"location\":\"...\"}]}. "
        "If a year is absent, use the next future occurrence of the stated month/day.",
        image=image,
    ))
    if not isinstance(parsed, dict):
        raise HTTPException(502, "Gemini could not extract schedule details from this image.")
    return {"tasks": parsed.get("tasks") if isinstance(parsed.get("tasks"), list) else [], "classes": parsed.get("classes") if isinstance(parsed.get("classes"), list) else []}


@router.post("/solve-image")
async def solve_image(body: ImageSolveRequest, user: User = Depends(get_current_user)):
    image = validate_image_payload(body)
    text = await generate(f"You are a careful study tutor. Read the provided image, transcribe relevant text or equations, then answer this request clearly and step by step. Use simple readable headings, bullet points, and bold key terms. Do not use LaTeX $...$ delimiters; write math with plain readable Unicode symbols (for example ×, ·, ², ³, ₁, ₂, →, ≤, ≥, √, Σ). If anything is unclear, say what cannot be read. {language_instruction(user.preferred_language)} User request: {body.question}. Return JSON {{\"answer\":\"...\"}}.", image=image)
    parsed = parse_json(text)
    if not isinstance(parsed, dict) or not isinstance(parsed.get("answer"), str):
        raise HTTPException(502, "Gemini could not read this image.")
    return {"answer": parsed["answer"]}


@router.post("/flashcards/{card_id}/review")
def review_flashcard(card_id: str, body: ReviewRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    card = db.scalar(select(Flashcard).where(Flashcard.id == card_id, Flashcard.owner_id == user.id))
    if not card:
        raise HTTPException(404, "Flashcard not found")
    rating = body.rating
    if rating < 3:
        card.repetitions = 0
        card.interval_days = 1
    else:
        card.repetitions += 1
        card.interval_days = 1 if card.repetitions == 1 else 6 if card.repetitions == 2 else round(card.interval_days * float(card.ease_factor))
    card.ease_factor = max(1.3, float(card.ease_factor) + (0.1 - (5 - rating) * (0.08 + (5 - rating) * 0.02)))
    card.last_reviewed_at = datetime.now(timezone.utc)
    card.due_at = card.last_reviewed_at + timedelta(days=card.interval_days)
    db.commit()
    db.refresh(card)
    return row_values(card)


@router.post("/sessions")
def log_focus_session(body: FocusSessionRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    if body.task_id and not db.scalar(select(Task.id).where(Task.id == body.task_id, Task.owner_id == user.id)):
        raise HTTPException(404, "Planner task not found")
    if body.session_type not in {"focus", "break"}:
        raise HTTPException(422, "session_type must be focus or break")
    session = FocusSession(owner_id=user.id, task_id=body.task_id, duration_seconds=body.duration_seconds, session_type=body.session_type, started_at=body.started_at, completed_at=body.completed_at)
    db.add(session)
    db.commit()
    db.refresh(session)
    return row_values(session)
