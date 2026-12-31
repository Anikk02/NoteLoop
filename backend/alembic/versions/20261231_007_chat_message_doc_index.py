"""Index chat_messages.document_id for faster chat history queries."""

from alembic import op

revision = "20261231_007"
down_revision = "20261231_006"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_index("ix_chat_messages_document_id", "chat_messages", ["document_id"], unique=False, if_not_exists=True)


def downgrade() -> None:
    op.drop_index("ix_chat_messages_document_id", table_name="chat_messages", if_exists=True)
