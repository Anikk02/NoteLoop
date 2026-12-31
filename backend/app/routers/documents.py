import base64
import logging
from io import BytesIO
from pathlib import Path
from xml.etree import ElementTree
from zipfile import BadZipFile, ZipFile

import httpx
from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, UploadFile
from pypdf import PdfReader
from pypdf.errors import PdfReadError
from sqlalchemy.orm import Session

from ..config import settings
from ..dependencies import get_db
from ..gemini_client import get_gemini_client
from ..language import language_instruction
from ..models import Document, User
from ..security import get_current_user
from .data import row_values

router = APIRouter(prefix="/api/documents", tags=["documents"])
logger = logging.getLogger(__name__)
MAX_UPLOAD_BYTES = 25 * 1024 * 1024
IMAGE_MIME_BY_EXT = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
}


def detect_extension(contents: bytes) -> str:
    if contents.startswith(b"%PDF-"):
        return ".pdf"
    if contents.startswith(b"\xff\xd8\xff"):
        return ".jpg"
    if contents.startswith(b"\x89PNG\r\n\x1a\n"):
        return ".png"
    if len(contents) >= 12 and contents[:4] == b"RIFF" and contents[8:12] == b"WEBP":
        return ".webp"
    if contents.startswith(b"PK\x03\x04"):
        try:
            with ZipFile(BytesIO(contents)) as archive:
                if "word/document.xml" in archive.namelist():
                    return ".docx"
        except BadZipFile:
            pass
    return ""


async def extract_image_text(contents: bytes, mime_type: str, user: User) -> str:
    if not settings.gemini_api_key:
        raise HTTPException(503, "Image document scanning requires GEMINI_API_KEY in .env.")
    if len(contents) > 12 * 1024 * 1024:
        raise HTTPException(413, "Image documents must be 12 MB or smaller.")
    encoded = base64.b64encode(contents).decode("ascii")
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{settings.gemini_model}:generateContent"
    prompt = (
        "Transcribe all readable text, headings, equations, and key diagram labels from this study image "
        "faithfully and cleanly so a student can chat with it, summarize it, or generate flashcards. "
        f"{language_instruction(user.preferred_language)} Return plain text only."
    )
    try:
        client = get_gemini_client()
        response = await client.post(
            url,
            headers={"x-goog-api-key": settings.gemini_api_key},
            json={
                "contents": [
                    {
                        "parts": [
                            {"text": prompt},
                            {"inline_data": {"mime_type": mime_type, "data": encoded}},
                        ]
                    }
                ]
            },
        )
        response.raise_for_status()
        payload = response.json()
        candidates = payload.get("candidates") or []
        parts = candidates[0].get("content", {}).get("parts", []) if candidates else []
        text = "".join(
            part.get("text", "")
            for part in parts
            if isinstance(part, dict) and not part.get("thought", False)
        ).strip()
        if not text:
            raise HTTPException(422, "No readable text was found in this image.")
        return text
    except HTTPException:
        raise
    except httpx.HTTPStatusError as exc:
        logger.warning("Gemini image OCR returned HTTP %s", exc.response.status_code)
        raise HTTPException(502, "Could not read text from this image. Please try again.") from None
    except (httpx.HTTPError, KeyError, IndexError, ValueError) as exc:
        logger.warning("Gemini image OCR failed (%s)", type(exc).__name__)
        raise HTTPException(502, "Image scanning is temporarily unavailable. Please try again.") from None


async def save_document(filename: str, contents: bytes, db: Session, user: User):
    filename = Path(filename).name.strip() or "document"
    if len(contents) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, "Files must be 25 MB or smaller.")
    if not contents:
        raise HTTPException(400, "The selected file is empty.")
    extension = Path(filename).suffix.lower()
    supported = {".pdf", ".docx", *IMAGE_MIME_BY_EXT.keys()}
    if extension not in supported:
        detected = detect_extension(contents)
        if detected:
            extension = detected
            filename = f"{Path(filename).stem}{extension}" if Path(filename).suffix else f"{filename}{extension}"
        elif extension == ".doc":
            raise HTTPException(415, "Legacy .doc files are not supported. Save the file as .docx or .pdf and try again.")
        else:
            raise HTTPException(415, "Only PDF, Word .docx, and JPG/PNG/WebP images are supported.")
    if extension in IMAGE_MIME_BY_EXT:
        text = await extract_image_text(contents, IMAGE_MIME_BY_EXT[extension], user)
    else:
        try:
            if extension == ".pdf":
                reader = PdfReader(BytesIO(contents), strict=False)
                if reader.is_encrypted:
                    raise HTTPException(422, "Password-protected PDFs are not supported.")
                pages = [page.extract_text() or "" for page in reader.pages]
            else:
                with ZipFile(BytesIO(contents)) as archive:
                    info = archive.getinfo("word/document.xml")
                    if info.file_size > MAX_UPLOAD_BYTES:
                        raise HTTPException(413, "The document text is too large.")
                    root = ElementTree.fromstring(archive.read(info))
                ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
                pages = ["".join(node.text or "" for node in paragraph.findall(".//w:t", ns))
                         for paragraph in root.findall(".//w:p", ns)]
        except HTTPException:
            raise
        except (PdfReadError, ValueError, TypeError, BadZipFile, KeyError, ElementTree.ParseError):
            raise HTTPException(422, "This file could not be read as a valid document.") from None
        text = "\n\n".join(page.strip() for page in pages if page.strip()).strip()
        if not text:
            raise HTTPException(422, "No readable text was found. Scanned PDFs require OCR.")
    document = Document(owner_id=user.id, title=Path(filename).stem, filename=filename,
                        content=text, size=len(contents))
    db.add(document)
    db.commit()
    db.refresh(document)
    return row_values(document)


@router.post("/upload-file", status_code=201)
async def upload_file_body(
    request: Request,
    filename: str = Query(..., min_length=1, max_length=255),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    contents = bytearray()
    async for chunk in request.stream():
        contents.extend(chunk)
        if len(contents) > MAX_UPLOAD_BYTES:
            raise HTTPException(413, "Files must be 25 MB or smaller.")
    return await save_document(filename, bytes(contents), db, user)


@router.post("/upload", status_code=201)
async def upload_document(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    return await save_document(file.filename or "", await file.read(MAX_UPLOAD_BYTES + 1), db, user)
