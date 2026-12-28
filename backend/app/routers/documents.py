from io import BytesIO
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pypdf import PdfReader
from pypdf.errors import PdfReadError
from sqlalchemy.orm import Session

from ..dependencies import get_db
from ..models import Document, User
from ..security import get_current_user
from .data import row_values

router = APIRouter(prefix="/api/documents", tags=["documents"])
MAX_UPLOAD_BYTES = 25 * 1024 * 1024


@router.post("/upload", status_code=201)
async def upload_document(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    filename = Path(file.filename or "").name
    if not filename.lower().endswith(".pdf"):
        raise HTTPException(415, "Only PDF files are supported.")

    contents = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(contents) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, "PDF files must be 25 MB or smaller.")
    if not contents:
        raise HTTPException(400, "The selected PDF is empty.")

    try:
        reader = PdfReader(BytesIO(contents), strict=False)
        if reader.is_encrypted:
            raise HTTPException(422, "Password-protected PDFs are not supported.")
        pages = [page.extract_text() or "" for page in reader.pages]
    except HTTPException:
        raise
    except (PdfReadError, ValueError, TypeError):
        raise HTTPException(422, "This file could not be read as a valid PDF.") from None

    text = "\n\n".join(page.strip() for page in pages if page.strip()).strip()
    if not text:
        raise HTTPException(422, "No readable text was found. Scanned PDFs need OCR before they can be used for chat.")

    document = Document(
        owner_id=user.id,
        title=Path(filename).stem,
        filename=filename,
        content=text,
        size=len(contents),
    )
    db.add(document)
    db.commit()
    db.refresh(document)
    return row_values(document)
