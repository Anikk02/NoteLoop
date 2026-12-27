"""Add reminder preferences to planner tasks and timetable events."""
from alembic import op
import sqlalchemy as sa

revision = "20261228_003"
down_revision = "20261227_002"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("tasks", sa.Column("reminder_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("schedule_events", sa.Column("reminder_minutes_before", sa.Integer(), nullable=True))


def downgrade():
    op.drop_column("schedule_events", "reminder_minutes_before")
    op.drop_column("tasks", "reminder_at")
