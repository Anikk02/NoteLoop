from io import BytesIO
from pathlib import Path
from xml.etree import ElementTree
from zipfile import BadZipFile, ZipFile

from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, UploadFile
from pypdf import PdfReader
from pypdf.errors import PdfReadError
from sqlalchemy.orm import Session

from ..dependencies import get_db
from ..models import Document, User
from ..security import get_current_user
from .data import row_values

router = APIRouter(prefix="/api/documents", tags=["documents"])
MAX_UPLOAD_BYTES = 25 * 1024 * 1024


def detect_extension(contents: bytes) -> str:
    if contents.startswith(b"%PDF-"):
        return ".pdf"
    if contents.startswith(b"PK\x03\x04"):
        try:
            with ZipFile(BytesIO(contents)) as archive:
                if "word/document.xml" in archive.namelist():
                    return ".docx"
        except BadZipFile:
            pass
    return ""


def save_document(filename: str, contents: bytes, db: Session, user: User):
    filename = Path(filename).name.strip() or "document"
    if len(contents) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, "Files must be 25 MB or smaller.")
    if not contents:
        raise HTTPException(400, "The selected file is empty.")
    extension = Path(filename).suffix.lower()
    if extension not in {".pdf", ".docx"}:
        detected = detect_extension(contents)
        if detected:
            extension = detected
            filename = f"{Path(filename).stem}{extension}" if Path(filename).suffix else f"{filename}{extension}"
        elif extension == ".doc":
            raise HTTPException(415, "Legacy .doc files are not supported. Save the file as .docx or .pdf and try again.")
        else:
            raise HTTPException(415, "Only PDF and Word .docx files are supported.")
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
    return save_document(filename, bytes(contents), db, user)


@router.post("/upload", status_code=201)
async def upload_document(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    return save_document(file.filename or "", await file.read(MAX_UPLOAD_BYTES + 1), db, user)
