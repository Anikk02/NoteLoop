"""Add local JWT accounts and per-user ownership."""
from alembic import op
import sqlalchemy as sa

revision = "20261227_002"
down_revision = "20261226_001"
branch_labels = None
depends_on = None

def upgrade():
    op.create_table("users", sa.Column("id", sa.String(36), primary_key=True), sa.Column("email", sa.String(320), nullable=False), sa.Column("password_hash", sa.Text(), nullable=False), sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False))
    op.create_index("ix_users_email", "users", ["email"], unique=True)
    for table in ("documents", "rubrics", "essay_evaluations", "tasks", "schedule_events", "notes", "gpa_courses"):
        op.add_column(table, sa.Column("owner_id", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=True))
        op.create_index(f"ix_{table}_owner_id", table, ["owner_id"])

def downgrade():
    for table in ("gpa_courses", "notes", "schedule_events", "tasks", "essay_evaluations", "rubrics", "documents"):
        op.drop_index(f"ix_{table}_owner_id", table_name=table)
        op.drop_column(table, "owner_id")
    op.drop_index("ix_users_email", table_name="users")
    op.drop_table("users")
