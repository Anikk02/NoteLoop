"""Add preferred_language to users and kind to essay_evaluations."""
from alembic import op
import sqlalchemy as sa

revision = "20261231_006"
down_revision = "20261230_005"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("users", sa.Column("preferred_language", sa.String(length=5), server_default="en", nullable=False))
    op.add_column("essay_evaluations", sa.Column("kind", sa.String(length=16), server_default="essay", nullable=False))


def downgrade():
    op.drop_column("essay_evaluations", "kind")
    op.drop_column("users", "preferred_language")
