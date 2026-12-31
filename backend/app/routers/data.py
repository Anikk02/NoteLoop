from datetime import date, datetime, time
from typing import Any
from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, load_only
from ..dependencies import get_db
from ..models import TABLES, ChatMessage, Document, GpaCourse, StudyProgram, User
from ..security import get_current_user

router = APIRouter(prefix="/api", tags=["study data"])

def encode(value: Any):
    if isinstance(value, (datetime, date, time)): return value.isoformat()
    if isinstance(value, dict): return {key: encode(item) for key, item in value.items()}
    if isinstance(value, list): return [encode(item) for item in value]
    return value

def row_values(row, columns: list[str] | None = None):
    names = columns if columns is not None else [column.name for column in row.__table__.columns]
    return {name: encode(getattr(row, name)) for name in names}

def coerce_value(model, key: str, value: Any):
    if not isinstance(value, str): return value
    column = getattr(model, key).property.columns[0]
    target = getattr(column.type, "python_type", None)
    if target is date: return date.fromisoformat(value)
    if target is time: return time.fromisoformat(value)
    if target is datetime: return datetime.fromisoformat(value)
    return value

@router.get("/{table}")
def list_rows(table: str, request: Request, order_by: str | None = None, fields: str | None = None, limit: int = Query(500, ge=1, le=2000), include_count: bool = False, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    model = TABLES.get(table)
    if not model: raise HTTPException(404, "Unknown table")
    if model is StudyProgram and not db.scalar(select(StudyProgram.id).where(StudyProgram.owner_id == user.id)) and user.course_of_study.strip():
        db.add(StudyProgram(owner_id=user.id, name=user.course_of_study.strip(), country=user.country))
        db.commit()
    conditions = []
    if table == "rubrics": conditions.append(or_(model.owner_id == user.id, model.owner_id.is_(None)))
    elif hasattr(model, "owner_id"): conditions.append(model.owner_id == user.id)
    controls = {"order_by", "fields", "limit", "include_count"}
    has_id_filter = False
    for key, value in request.query_params.items():
        column = getattr(model, key, None)
        if key not in controls and column is not None:
            conditions.append(column == value)
            if key == "id":
                has_id_filter = True

    table_columns = [column.name for column in model.__table__.columns]
    selected_columns: list[str] | None = None
    if fields:
        requested = [name.strip() for name in fields.split(",") if name.strip() in table_columns]
        if requested:
            selected_columns = requested
    elif table == "documents" and not has_id_filter:
        # Omit large extracted PDF text when listing documents unless explicitly requested.
        selected_columns = [name for name in table_columns if name != "content"]

    query = select(model)
    if table == "chat_messages":
        query = query.join(Document, ChatMessage.document_id == Document.id).where(Document.owner_id == user.id)
    for condition in conditions:
        query = query.where(condition)

    total = None
    if include_count:
        count_query = select(func.count(model.id))
        if table == "chat_messages":
            count_query = count_query.select_from(ChatMessage).join(Document, ChatMessage.document_id == Document.id).where(Document.owner_id == user.id)
        for condition in conditions:
            count_query = count_query.where(condition)
        total = db.scalar(count_query)

    if selected_columns is not None:
        query = query.options(load_only(*(getattr(model, name) for name in selected_columns)))
    if order_by:
        parts = order_by.split(":", 1); column = getattr(model, parts[0], None)
        if column is not None: query = query.order_by(column.desc() if len(parts) > 1 and parts[1] == "desc" else column.asc())
    rows = [row_values(row, selected_columns) for row in db.scalars(query.limit(limit)).all()]
    return {"rows": rows, "count": total} if include_count else rows

@router.post("/{table}")
def create_rows(table: str, payload: Any = Body(...), db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    model = TABLES.get(table)
    if not model: raise HTTPException(404, "Unknown table")
    batch = payload if isinstance(payload, list) else [payload]
    allowed = {column.name for column in model.__table__.columns} - {"id", "created_at", "updated_at", "owner_id"}
    created = []
    for item in batch:
        if not isinstance(item, dict): raise HTTPException(422, "Rows must be JSON objects")
        data = {key: coerce_value(model, key, value) for key, value in item.items() if key in allowed}
        if model is GpaCourse and not data.get("program_id"):
            raise HTTPException(422, "Choose or create a study program before adding a subject")
        if model is GpaCourse and data.get("program_id") and not db.scalar(select(StudyProgram.id).where(StudyProgram.id == data["program_id"], StudyProgram.owner_id == user.id)):
            raise HTTPException(404, "Study program not found")
        if hasattr(model, "owner_id"): data["owner_id"] = user.id
        row = model(**data); db.add(row); created.append(row)
    db.commit()
    for row in created: db.refresh(row)
    return [row_values(row) for row in created]

@router.patch("/{table}")
def update_row(table: str, payload: dict = Body(...), id: str | None = None, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    model = TABLES.get(table)
    if not model: raise HTTPException(404, "Unknown table")
    if not id: raise HTTPException(422, "id filter required")
    row = db.scalar(select(model).where(model.id == id, model.owner_id == user.id)) if hasattr(model, "owner_id") else None
    if not row: return []
    allowed = {column.name for column in model.__table__.columns} - {"id", "created_at", "owner_id"}
    for key, value in payload.items():
        if key in allowed: setattr(row, key, coerce_value(model, key, value))
    if model is GpaCourse and row.program_id and not db.scalar(select(StudyProgram.id).where(StudyProgram.id == row.program_id, StudyProgram.owner_id == user.id)):
        raise HTTPException(404, "Study program not found")
    db.commit(); db.refresh(row)
    return [row_values(row)]

@router.delete("/{table}", status_code=204)
def delete_row(table: str, id: str | None = None, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    model = TABLES.get(table)
    if not model: raise HTTPException(404, "Unknown table")
    if not id: raise HTTPException(422, "id filter required")
    row = db.scalar(select(model).where(model.id == id, model.owner_id == user.id)) if hasattr(model, "owner_id") else None
    if row: db.delete(row); db.commit()
