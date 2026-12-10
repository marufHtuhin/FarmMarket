"""add deleted_at to chat_messages (message soft-delete)

Revision ID: d4e5f6a7b8c9
Revises: b9d2f4a1c8e6
Create Date: 2026-12-10

v7.41: sender soft-deletes own chat message; body cleared, placeholder
shown to both sides. Additive nullable DATETIME; NULL = not deleted.
Idempotent + TiDB-safe (v7.40 pattern): inspector guard, plain ALTER
on MySQL/TiDB, batch only on SQLite.
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'd4e5f6a7b8c9'
down_revision: Union[str, Sequence[str], None] = 'b9d2f4a1c8e6'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _has_column(bind, table: str, column: str) -> bool:
    """Whether the live table already has the column (any backend)."""
    return column in {c["name"] for c in sa.inspect(bind).get_columns(table)}


def upgrade() -> None:
    """Upgrade schema."""
    if _has_column(op.get_bind(), "chat_messages", "deleted_at"):
        # Seed-created (create_all) database: the column is already
        # there. Re-adding it crashes the batch copy on SQLite and
        # errors as a duplicate column on MySQL — skip it.
        return
    # v7.40: batch recreate DROPs the table on MySQL/TiDB, refused
    # while FKs reference the table — plain ALTER there, batch
    # only on SQLite.
    if op.get_bind().dialect.name == 'sqlite':
        with op.batch_alter_table("chat_messages", recreate="always") as batch_op:
            batch_op.add_column(sa.Column('deleted_at', sa.DateTime(), nullable=True))
    else:
        op.add_column('chat_messages', sa.Column('deleted_at', sa.DateTime(), nullable=True))


def downgrade() -> None:
    """Downgrade schema."""
    if not _has_column(op.get_bind(), "chat_messages", "deleted_at"):
        return
    if op.get_bind().dialect.name == 'sqlite':
        with op.batch_alter_table("chat_messages", recreate="always") as batch_op:
            batch_op.drop_column('deleted_at')
    else:
        op.drop_column('chat_messages', 'deleted_at')
