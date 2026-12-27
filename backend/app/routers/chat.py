import json
import logging
import httpx
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session
from ..config import settings
from ..dependencies import get_db
from ..models import ChatMessage, Document, User
from ..schemas import ChatRequest
from ..security import get_current_user
from .data import row_values

router = APIRouter(prefix="/api/chat", tags=["AI chat"])
logger = logging.getLogger(__name__)

@router.post("")
async def chat(body: ChatRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    document = db.scalar(select(Document).where(Document.id == body.document_id, Document.owner_id == user.id))
    if not document: raise HTTPException(404, "Document not found")
    if not settings.gemini_api_key: raise HTTPException(503, "AI chat is not configured. Set GEMINI_API_KEY in .env.")
    prompt = f"Answer the user's question using only the supplied study document. If it doesn't contain the answer, say so. Give concise helpful explanations and provide up to three brief exact supporting excerpts as sources. Return JSON with answer (string) and sources (array of {{text, position}}).\n\nDOCUMENT:\n{document.content[:90000]}\n\nQUESTION:\n{body.question}"
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{settings.gemini_model}:generateContent"
    try:
        async with httpx.AsyncClient(timeout=60) as client:
            response = await client.post(
                url,
                headers={"x-goog-api-key": settings.gemini_api_key},
                json={"contents": [{"parts": [{"text": prompt}]}], "generationConfig": {"responseMimeType": "application/json"}},
            )
            response.raise_for_status()
            payload = response.json()
            candidates = payload.get("candidates") or []
            parts = candidates[0].get("content", {}).get("parts", []) if candidates else []
            result = "".join(
                part.get("text", "")
                for part in parts
                if isinstance(part, dict) and not part.get("thought", False)
            ).strip()
            if not result:
                logger.warning("Gemini returned no visible text (finish reason: %s)", candidates[0].get("finishReason") if candidates else "no candidates")
                raise ValueError("Gemini returned an empty answer")
    except httpx.HTTPStatusError as exc:
        logger.warning("Gemini API returned HTTP %s", exc.response.status_code)
        raise HTTPException(502, "Gemini could not complete this request. Check the backend configuration.") from None
    except (httpx.HTTPError, KeyError, IndexError, ValueError) as exc:
        logger.warning("Gemini request failed (%s)", type(exc).__name__)
        raise HTTPException(502, "AI chat is temporarily unavailable. Please try again.") from None
    try:
        parsed = json.loads(result)
        if isinstance(parsed, list):
            parsed = next((item for item in parsed if isinstance(item, dict)), None)
        if isinstance(parsed, dict) and isinstance(parsed.get("answer"), str):
            answer = {
                "answer": parsed["answer"].strip(),
                "sources": parsed.get("sources") if isinstance(parsed.get("sources"), list) else [],
            }
        else:
            answer = {"answer": result, "sources": []}
    except json.JSONDecodeError:
        answer = {"answer": result, "sources": []}
    if not answer["answer"].strip():
        raise HTTPException(502, "Gemini returned an empty answer. Please try again.")
    messages = [ChatMessage(document_id=document.id, role="user", content=body.question), ChatMessage(document_id=document.id, role="assistant", content=json.dumps(answer))]
    db.add_all(messages); db.commit()
    for message in messages: db.refresh(message)
    return {"answer": answer, "messages": [row_values(message) for message in messages]}
