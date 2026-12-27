"""Initial ScholarChat schema with seeded rubrics."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "20261226_001"
down_revision = None
branch_labels = None
depends_on = None

def upgrade():
    op.create_table("documents", sa.Column("id", sa.String(36), primary_key=True), sa.Column("title", sa.Text(), nullable=False), sa.Column("filename", sa.Text(), nullable=False), sa.Column("content", sa.Text(), nullable=False), sa.Column("size", sa.Integer(), nullable=False, server_default="0"), sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False))
    op.create_table("chat_messages", sa.Column("id", sa.String(36), primary_key=True), sa.Column("document_id", sa.String(36), sa.ForeignKey("documents.id", ondelete="CASCADE"), nullable=False), sa.Column("role", sa.String(16), nullable=False), sa.Column("content", sa.Text(), nullable=False), sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False))
    op.create_index("ix_chat_messages_document_id", "chat_messages", ["document_id"])
    op.create_table("rubrics", sa.Column("id", sa.String(36), primary_key=True), sa.Column("name", sa.Text(), nullable=False), sa.Column("type", sa.String(16), nullable=False, server_default="custom"), sa.Column("criteria", sa.JSON(), nullable=False), sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False))
    op.create_table("essay_evaluations", sa.Column("id", sa.String(36), primary_key=True), sa.Column("rubric_id", sa.String(36), sa.ForeignKey("rubrics.id", ondelete="SET NULL")), sa.Column("rubric_name", sa.Text(), nullable=False), sa.Column("essay_title", sa.Text(), nullable=False), sa.Column("essay_text", sa.Text(), nullable=False), sa.Column("word_count", sa.Integer(), nullable=False, server_default="0"), sa.Column("overall_score", sa.Numeric(), nullable=False, server_default="0"), sa.Column("scores", sa.JSON(), nullable=False), sa.Column("strengths", sa.JSON(), nullable=False), sa.Column("improvements", sa.JSON(), nullable=False), sa.Column("feedback", sa.Text(), nullable=False, server_default=""), sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False))
    op.create_table("tasks", sa.Column("id", sa.String(36), primary_key=True), sa.Column("title", sa.Text(), nullable=False), sa.Column("course", sa.Text(), nullable=False, server_default=""), sa.Column("due_date", sa.Date()), sa.Column("priority", sa.String(16), nullable=False, server_default="medium"), sa.Column("done", sa.Boolean(), nullable=False, server_default=sa.false()), sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False))
    op.create_index("ix_tasks_due_date", "tasks", ["due_date"])
    op.create_table("schedule_events", sa.Column("id", sa.String(36), primary_key=True), sa.Column("title", sa.Text(), nullable=False), sa.Column("day", sa.String(16), nullable=False), sa.Column("start_time", sa.Time(), nullable=False), sa.Column("end_time", sa.Time(), nullable=False), sa.Column("location", sa.Text(), nullable=False, server_default=""), sa.Column("color", sa.Text(), nullable=False, server_default="emerald"), sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False))
    op.create_table("notes", sa.Column("id", sa.String(36), primary_key=True), sa.Column("title", sa.Text(), nullable=False), sa.Column("content", sa.Text(), nullable=False, server_default=""), sa.Column("subject", sa.Text(), nullable=False, server_default=""), sa.Column("pinned", sa.Boolean(), nullable=False, server_default=sa.false()), sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False), sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False))
    op.create_index("ix_notes_updated_at", "notes", ["updated_at"])
    op.create_table("gpa_courses", sa.Column("id", sa.String(36), primary_key=True), sa.Column("name", sa.Text(), nullable=False), sa.Column("credits", sa.Numeric(), nullable=False, server_default="3"), sa.Column("letter_grade", sa.Text(), nullable=False, server_default="A"), sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False))
    rubrics = sa.table("rubrics", sa.column("id", sa.String), sa.column("name", sa.Text), sa.column("type", sa.String), sa.column("criteria", sa.JSON))
    op.bulk_insert(rubrics, [
        {"id": "preset-ielts", "name": "IELTS Writing Task 2", "type": "preset", "criteria": [{"name": "Task Response", "maxScore": 9}, {"name": "Coherence & Cohesion", "maxScore": 9}, {"name": "Lexical Resource", "maxScore": 9}, {"name": "Grammar Range & Accuracy", "maxScore": 9}]},
        {"id": "preset-toefl", "name": "TOEFL Independent Essay", "type": "preset", "criteria": [{"name": "Topic Development", "maxScore": 5}, {"name": "Language Use", "maxScore": 5}, {"name": "Organization & Coherence", "maxScore": 5}, {"name": "Grammar & Mechanics", "maxScore": 5}]},
    ])

def downgrade():
    for table in ("gpa_courses", "notes", "schedule_events", "tasks", "essay_evaluations", "rubrics", "chat_messages", "documents"):
        op.drop_table(table)
