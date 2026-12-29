from datetime import datetime, timedelta, timezone
import logging

from fastapi import APIRouter, Depends, HTTPException
from google import genai
from google.genai import types
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import settings
from ..dependencies import get_db
from ..language import language_instruction
from ..models import Document, User
from ..security import get_current_user

router = APIRouter(prefix="/api/live", tags=["Live tutor"])
logger = logging.getLogger(__name__)


class LiveSessionRequest(BaseModel):
    document_id: str


@router.post("/session")
async def create_live_session(
    body: LiveSessionRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    document = db.scalar(
        select(Document).where(Document.id == body.document_id, Document.owner_id == user.id)
    )
    if not document:
        raise HTTPException(404, "Document not found")
    if not settings.gemini_api_key:
        raise HTTPException(503, "AI chat is not configured. Set GEMINI_API_KEY in .env.")

    lang_hint = language_instruction(user.preferred_language)
    instructions = (
        "You are Chat Scholar, a friendly voice tutor. Explain the selected study document clearly, "
        "ask short follow-up questions when useful, and answer only from the document. If the answer "
        "is not in the document, say so. Keep spoken answers concise.\n"
        f"LANGUAGE: {lang_hint} Speak and respond in that language.\n\n"
        f"DOCUMENT TITLE: {document.title}\nDOCUMENT TEXT:\n{document.content[:60000]}"
    )
    now = datetime.now(timezone.utc)
    client = genai.Client(
        api_key=settings.gemini_api_key,
        http_options=types.HttpOptions(api_version="v1beta"),
    )
    try:
        token = await client.aio.auth_tokens.create(
            config=types.CreateAuthTokenConfig(
                uses=1,
                expire_time=now + timedelta(minutes=30),
                new_session_expire_time=now + timedelta(minutes=2),
                live_connect_constraints=types.LiveConnectConstraints(
                    model=settings.gemini_live_model,
                    config=types.LiveConnectConfig(
                        response_modalities=["AUDIO"],
                        system_instruction=instructions,
                        input_audio_transcription=types.AudioTranscriptionConfig(),
                        output_audio_transcription=types.AudioTranscriptionConfig(),
                    ),
                ),
            )
        )
    except Exception as exc:
        logger.warning("Gemini Live token creation failed (%s)", type(exc).__name__)
        raise HTTPException(502, "Live tutor is unavailable. Check Gemini Live access in backend configuration.") from None
    finally:
        await client.aio.aclose()

    return {"token": token.name, "model": settings.gemini_live_model}
