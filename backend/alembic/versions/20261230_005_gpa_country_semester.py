"""Add country and semester to GPA course entries."""
from alembic import op
import sqlalchemy as sa
import uuid

revision = "20261230_005"
down_revision = "20261229_004"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("users", sa.Column("full_name", sa.String(length=160), server_default="", nullable=False))
    op.add_column("users", sa.Column("course_of_study", sa.String(length=160), server_default="", nullable=False))
    op.add_column("users", sa.Column("country", sa.String(length=2), server_default="US", nullable=False))
    op.add_column("users", sa.Column("occupation", sa.String(length=80), server_default="Student", nullable=False))
    op.add_column("gpa_courses", sa.Column("country", sa.String(length=2), server_default="US", nullable=False))
    op.add_column("gpa_courses", sa.Column("semester", sa.String(length=80), server_default="Unassigned", nullable=False))
    op.create_table("study_programs", sa.Column("id", sa.String(length=36), primary_key=True), sa.Column("owner_id", sa.String(length=36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False), sa.Column("name", sa.String(length=160), nullable=False), sa.Column("country", sa.String(length=2), server_default="US", nullable=False), sa.Column("degree", sa.String(length=80), server_default="", nullable=False), sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False))
    op.create_index("ix_study_programs_owner_id", "study_programs", ["owner_id"])
    op.add_column("gpa_courses", sa.Column("program_id", sa.String(length=36), sa.ForeignKey("study_programs.id", ondelete="CASCADE"), nullable=True))
    op.create_index("ix_gpa_courses_program_id", "gpa_courses", ["program_id"])
    bind = op.get_bind()
    for account in bind.execute(sa.text("SELECT id, course_of_study, country FROM users")).mappings():
        if account["course_of_study"].strip():
            program_id = str(uuid.uuid4())
            bind.execute(sa.text("INSERT INTO study_programs (id, owner_id, name, country, degree) VALUES (:id, :owner, :name, :country, '')"), {"id": program_id, "owner": account["id"], "name": account["course_of_study"].strip(), "country": account["country"]})
            bind.execute(sa.text("UPDATE gpa_courses SET program_id=:program_id, country=:country WHERE owner_id=:owner"), {"program_id": program_id, "country": account["country"], "owner": account["id"]})


def downgrade():
    op.drop_column("gpa_courses", "semester")
    op.drop_index("ix_gpa_courses_program_id", table_name="gpa_courses")
    op.drop_column("gpa_courses", "program_id")
    op.drop_column("gpa_courses", "country")
    op.drop_index("ix_study_programs_owner_id", table_name="study_programs")
    op.drop_table("study_programs")
    for column in ("occupation", "country", "course_of_study", "full_name"):
        op.drop_column("users", column)
