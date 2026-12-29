import json
import logging

import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..config import settings
from ..dependencies import get_db
from ..language import language_instruction
from ..models import EssayEvaluation, Rubric, User
from ..security import get_current_user
from .data import row_values

router = APIRouter(prefix="/api/essays", tags=["Essay grading"])
logger = logging.getLogger(__name__)


class CriterionInput(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    maxScore: float = Field(gt=0, le=100)


class EssayGradeRequest(BaseModel):
    kind: str = Field(default="essay", pattern="^(essay|email)$")
    essay_title: str = Field(default="", max_length=300)
    essay_text: str = Field(min_length=20, max_length=30000)
    rubric_name: str = Field(min_length=1, max_length=200)
    rubric_id: str | None = None
    criteria: list[CriterionInput] = Field(min_length=1, max_length=12)


def candidate_text(payload: dict) -> str:
    candidates = payload.get("candidates") or []
    parts = candidates[0].get("content", {}).get("parts", []) if candidates else []
    return "".join(
        part.get("text", "")
        for part in parts
        if isinstance(part, dict) and not part.get("thought", False)
    ).strip()


def unwrap_json(value):
    if isinstance(value, list):
        return next((item for item in value if isinstance(item, dict)), None)
    return value if isinstance(value, dict) else None


@router.post("/grade")
async def grade_essay(
    body: EssayGradeRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if not settings.gemini_api_key:
        raise HTTPException(503, "Essay grading is not configured. Set GEMINI_API_KEY in .env.")

    criteria = [criterion.model_dump() for criterion in body.criteria]
    rubric_name = body.rubric_name.strip()
    rubric_id = None
    if body.rubric_id:
        rubric = db.get(Rubric, body.rubric_id)
        if not rubric or rubric.owner_id != user.id:
            raise HTTPException(404, "Rubric not found")
        criteria = rubric.criteria
        rubric_name = rubric.name
        rubric_id = rubric.id
    total_max = sum(float(criterion["maxScore"]) for criterion in criteria)
    if total_max <= 0:
        raise HTTPException(422, "The rubric must have at least one point available.")

    is_email = body.kind == "email"
    subject_label = "email" if is_email else "essay"
    default_title = "Untitled email" if is_email else "Untitled essay"
    rubric_lines = "\n".join(f"- {item['name']}: up to {item['maxScore']} points" for item in criteria)
    prompt = (
        f"Evaluate the {subject_label} fairly and consistently using only the rubric below. Treat the rubric as the scoring standard. "
        f"Give criterion scores from 0 through each criterion's maximum, specific comments tied to the {subject_label}, brief strengths, "
        f"and actionable improvements{'. Assess clarity, tone, professionalism, structure, and call-to-action' if is_email else ''}. "
        f"Do not invent facts about the writer. {language_instruction(user.preferred_language)} "
        "Keep each criterion's JSON \"name\" field identical to the rubric criterion name, and return a JSON object only with this shape: "
        '{"scores":[{"name":"criterion name","score":0,"comment":"..."}],"strengths":["..."],'
        '"improvements":["..."],"feedback":"..."}. Include every rubric criterion exactly once.\n\n'
        f"RUBRIC: {rubric_name}\n{rubric_lines}\n\n{subject_label.upper()} ({len(body.essay_text.split())} words):\n{body.essay_text}"
    )
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{settings.gemini_model}:generateContent"
    try:
        async with httpx.AsyncClient(timeout=90) as client:
            response = await client.post(
                url,
                headers={"x-goog-api-key": settings.gemini_api_key},
                json={
                    "contents": [{"parts": [{"text": prompt}]}],
                    "generationConfig": {"responseMimeType": "application/json"},
                },
            )
            response.raise_for_status()
            raw = candidate_text(response.json())
        if not raw:
            raise ValueError("empty response")
        generated = unwrap_json(json.loads(raw))
        if not generated:
            raise ValueError("invalid response")
        generated_scores = generated.get("scores")
        if not isinstance(generated_scores, list):
            raise ValueError("missing scores")
    except httpx.HTTPStatusError as exc:
        logger.warning("Gemini essay grading returned HTTP %s", exc.response.status_code)
        raise HTTPException(502, "Essay grading could not complete. Check Gemini model access and try again.") from None
    except (httpx.HTTPError, KeyError, IndexError, ValueError, TypeError) as exc:
        logger.warning("Gemini essay grading failed (%s)", type(exc).__name__)
        raise HTTPException(502, "Essay grading is temporarily unavailable. Please try again.") from None

    by_name = {str(item.get("name", "")).strip(): item for item in generated_scores if isinstance(item, dict)}
    scores = []
    for criterion in criteria:
        name = criterion["name"]
        maximum = float(criterion["maxScore"])
        item = by_name.get(name)
        if not item:
            raise HTTPException(502, "The grader returned an incomplete rubric score. Please try again.")
        try:
            score = max(0.0, min(maximum, float(item.get("score", 0))))
        except (TypeError, ValueError):
            score = 0.0
        scores.append({
            "name": name,
            "score": round(score, 1),
            "maxScore": maximum,
            "comment": str(item.get("comment", ""))[:1200],
        })

    raw_total = sum(score["score"] for score in scores)
    overall = round(raw_total / total_max * 100)
    strengths = generated.get("strengths", [])
    improvements = generated.get("improvements", [])
    feedback = str(generated.get("feedback", ""))[:3000]
    evaluation = EssayEvaluation(
        owner_id=user.id,
        rubric_id=rubric_id,
        kind=body.kind,
        rubric_name=rubric_name,
        essay_title=body.essay_title.strip() or default_title,
        essay_text=body.essay_text,
        word_count=len(body.essay_text.split()),
        overall_score=overall,
        scores=scores,
        strengths=[str(item)[:500] for item in strengths[:8]] if isinstance(strengths, list) else [],
        improvements=[str(item)[:500] for item in improvements[:8]] if isinstance(improvements, list) else [],
        feedback=feedback,
    )
    db.add(evaluation)
    db.commit()
    db.refresh(evaluation)
    return row_values(evaluation)
