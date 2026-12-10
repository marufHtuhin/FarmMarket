"""repair deleted_at: chat_messages add, stray products drop (v7.42)

Revision ID: e5f6a7b8c9d0
Revises: d4e5f6a7b8c9
Create Date: 2026-12-10

v7.41 hotfix: d4e5f6a7b8c9's MySQL branch added deleted_at to
'products' instead of 'chat_messages' (copy-paste from b9d2), so the
live TiDB database reached d4e5f6a7b8c9 with a stray nullable
products.deleted_at and chat_messages.deleted_at missing —
validate_live_schema refused to start. This migration repairs that
exact state: add chat_messages.deleted_at if missing, drop the stray
products.deleted_at if present (the Product model has no such
column). Inspector-guarded + plain ALTER on MySQL/TiDB, batch only
on SQLite (v7.40 pattern); safe to re-run and a no-op on databases
that never hit the bug.
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'e5f6a7b8c9d0'
down_revision: Union[str, Sequence[str], None] = 'd4e5f6a7b8c9'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _has_column(bind, table: str, column: str) -> bool:
    return column in {c["name"] for c in sa.inspect(bind).get_columns(table)}


def _add_column(table: str) -> None:
    if op.get_bind().dialect.name == 'sqlite':
        with op.batch_alter_table(table, recreate="always") as batch_op:
            batch_op.add_column(sa.Column('deleted_at', sa.DateTime(), nullable=True))
    else:
        op.add_column(table, sa.Column('deleted_at', sa.DateTime(), nullable=True))


def _drop_column(table: str) -> None:
    if op.get_bind().dialect.name == 'sqlite':
        with op.batch_alter_table(table, recreate="always") as batch_op:
            batch_op.drop_column('deleted_at')
    else:
        op.drop_column(table, 'deleted_at')


def upgrade() -> None:
    """Upgrade schema."""
    bind = op.get_bind()
    if not _has_column(bind, "chat_messages", "deleted_at"):
        _add_column("chat_messages")
    if _has_column(bind, "products", "deleted_at"):
        _drop_column("products")


def downgrade() -> None:
    """Downgrade schema (guarded reverse of the repair)."""
    bind = op.get_bind()
    if not _has_column(bind, "products", "deleted_at"):
        _add_column("products")
    if _has_column(bind, "chat_messages", "deleted_at"):
        _drop_column("chat_messages")
