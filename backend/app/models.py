import uuid
from datetime import date, datetime, time
from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Integer, JSON, Numeric, String, Text, Time, func
from sqlalchemy.orm import Mapped, mapped_column
from .db import Base

def uuid_pk():
    return mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))

class User(Base):
    __tablename__ = "users"
    id: Mapped[str] = uuid_pk()
    email: Mapped[str] = mapped_column(String(320), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(Text)
    full_name: Mapped[str] = mapped_column(String(160), default="", server_default="")
    course_of_study: Mapped[str] = mapped_column(String(160), default="", server_default="")
    country: Mapped[str] = mapped_column(String(2), default="US", server_default="US")
    occupation: Mapped[str] = mapped_column(String(80), default="Student", server_default="Student")
    preferred_language: Mapped[str] = mapped_column(String(5), default="en", server_default="en")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

class Document(Base):
    __tablename__ = "documents"
    id: Mapped[str] = uuid_pk(); owner_id: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True)
    title: Mapped[str] = mapped_column(Text); filename: Mapped[str] = mapped_column(Text); content: Mapped[str] = mapped_column(Text); size: Mapped[int] = mapped_column(Integer, default=0); created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

class ChatMessage(Base):
    __tablename__ = "chat_messages"
    id: Mapped[str] = uuid_pk(); document_id: Mapped[str] = mapped_column(ForeignKey("documents.id", ondelete="CASCADE"), index=True); role: Mapped[str] = mapped_column(String(16)); content: Mapped[str] = mapped_column(Text); created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

class Rubric(Base):
    __tablename__ = "rubrics"
    id: Mapped[str] = uuid_pk(); owner_id: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True)
    name: Mapped[str] = mapped_column(Text); type: Mapped[str] = mapped_column(String(16), default="custom"); criteria: Mapped[list] = mapped_column(JSON, default=list); created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

class EssayEvaluation(Base):
    __tablename__ = "essay_evaluations"
    id: Mapped[str] = uuid_pk(); owner_id: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True)
    rubric_id: Mapped[str | None] = mapped_column(ForeignKey("rubrics.id", ondelete="SET NULL"), nullable=True); kind: Mapped[str] = mapped_column(String(16), default="essay", server_default="essay"); rubric_name: Mapped[str] = mapped_column(Text); essay_title: Mapped[str] = mapped_column(Text); essay_text: Mapped[str] = mapped_column(Text); word_count: Mapped[int] = mapped_column(Integer, default=0); overall_score: Mapped[float] = mapped_column(Numeric, default=0); scores: Mapped[list] = mapped_column(JSON, default=list); strengths: Mapped[list] = mapped_column(JSON, default=list); improvements: Mapped[list] = mapped_column(JSON, default=list); feedback: Mapped[str] = mapped_column(Text, default=""); created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

class Task(Base):
    __tablename__ = "tasks"
    id: Mapped[str] = uuid_pk(); owner_id: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True)
    title: Mapped[str] = mapped_column(Text); course: Mapped[str] = mapped_column(Text, default=""); due_date: Mapped[date | None] = mapped_column(Date, nullable=True); reminder_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True); priority: Mapped[str] = mapped_column(String(16), default="medium"); done: Mapped[bool] = mapped_column(Boolean, default=False); created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

class ScheduleEvent(Base):
    __tablename__ = "schedule_events"
    id: Mapped[str] = uuid_pk(); owner_id: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True)
    title: Mapped[str] = mapped_column(Text); day: Mapped[str] = mapped_column(String(16)); start_time: Mapped[time] = mapped_column(Time); end_time: Mapped[time] = mapped_column(Time); location: Mapped[str] = mapped_column(Text, default=""); color: Mapped[str] = mapped_column(Text, default="emerald"); reminder_minutes_before: Mapped[int | None] = mapped_column(Integer, nullable=True); created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

class Note(Base):
    __tablename__ = "notes"
    id: Mapped[str] = uuid_pk(); owner_id: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True)
    title: Mapped[str] = mapped_column(Text); content: Mapped[str] = mapped_column(Text, default=""); subject: Mapped[str] = mapped_column(Text, default=""); pinned: Mapped[bool] = mapped_column(Boolean, default=False); created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now()); updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

class GpaCourse(Base):
    __tablename__ = "gpa_courses"
    id: Mapped[str] = uuid_pk(); owner_id: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True)
    country: Mapped[str] = mapped_column(String(2), default="US", server_default="US")
    semester: Mapped[str] = mapped_column(String(80), default="Unassigned", server_default="Unassigned")
    program_id: Mapped[str | None] = mapped_column(ForeignKey("study_programs.id", ondelete="CASCADE"), nullable=True, index=True)
    name: Mapped[str] = mapped_column(Text); credits: Mapped[float] = mapped_column(Numeric, default=3); letter_grade: Mapped[str] = mapped_column(Text, default="A"); created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

class StudyProgram(Base):
    __tablename__ = "study_programs"
    id: Mapped[str] = uuid_pk(); owner_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(160)); country: Mapped[str] = mapped_column(String(2), default="US", server_default="US")
    degree: Mapped[str] = mapped_column(String(80), default="", server_default=""); created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

class Flashcard(Base):
    __tablename__ = "flashcards"
    id: Mapped[str] = uuid_pk(); owner_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    source_type: Mapped[str] = mapped_column(String(16)); source_id: Mapped[str] = mapped_column(String(36), index=True)
    front: Mapped[str] = mapped_column(Text); back: Mapped[str] = mapped_column(Text)
    due_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)
    interval_days: Mapped[int] = mapped_column(Integer, default=0); repetitions: Mapped[int] = mapped_column(Integer, default=0)
    ease_factor: Mapped[float] = mapped_column(Numeric, default=2.5); last_reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

class FocusSession(Base):
    __tablename__ = "focus_sessions"
    id: Mapped[str] = uuid_pk(); owner_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    task_id: Mapped[str | None] = mapped_column(ForeignKey("tasks.id", ondelete="SET NULL"), nullable=True, index=True)
    duration_seconds: Mapped[int] = mapped_column(Integer); session_type: Mapped[str] = mapped_column(String(16), default="focus")
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True)); completed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

TABLES = {m.__tablename__: m for m in (Document, ChatMessage, Rubric, EssayEvaluation, Task, ScheduleEvent, Note, GpaCourse, StudyProgram, Flashcard, FocusSession)}
