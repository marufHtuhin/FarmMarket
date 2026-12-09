"""add moderation_note to products (seller verification + post moderation)

Revision ID: b9d2f4a1c8e6
Revises: a7c3e9f1b2d4
Create Date: 2026-12-08

v7.31 (Maruf, 8 Dec): seller verification gate + post moderation. When
the admin rejects or restricts a farmer's post, the reason/feedback is
stored here (products.moderation_note) and shown to the farmer on their
"আমার পণ্য" page. Approving a post clears it. The moderation statuses
themselves (pending / rejected / hidden / restricted) are values of the
existing products.status column — no schema change for those.

Additive only: one nullable TEXT column. Pre-existing rows stay valid
(NULL = no moderation note).

Idempotent (v7 fix, 2 Dec 2026): a database created by seed_demo.py
(Base.metadata.create_all) ALREADY has this column, because create_all
builds the current models. The documented recovery stamps alembic to
c9d8e7f6a5b4 and then runs `alembic upgrade head` — without this guard
the batch re-add crashes on SQLite and errors as a duplicate column on
MySQL. So the column is only added when the live table lacks it
(checked with the inspector, backend-agnostic). The downgrade mirrors
it and only drops a column that exists.
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'b9d2f4a1c8e6'
down_revision: Union[str, Sequence[str], None] = 'a7c3e9f1b2d4'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _has_column(bind, table: str, column: str) -> bool:
    """Whether the live table already has the column (any backend)."""
    return column in {c["name"] for c in sa.inspect(bind).get_columns(table)}


def upgrade() -> None:
    """Upgrade schema."""
    if _has_column(op.get_bind(), "products", "moderation_note"):
        # Seed-created (create_all) database: the column is already
        # there. Re-adding it crashes the batch copy on SQLite and
        # errors as a duplicate column on MySQL — skip it.
        return
    # v7.40: batch recreate DROPs the table on MySQL/TiDB, refused
    # while orders reference products — plain ALTER there, batch
    # only on SQLite.
    if op.get_bind().dialect.name == 'sqlite':
        with op.batch_alter_table("products", recreate="always") as batch_op:
            batch_op.add_column(sa.Column('moderation_note', sa.Text(), nullable=True))
    else:
        op.add_column('products', sa.Column('moderation_note', sa.Text(), nullable=True))


def downgrade() -> None:
    """Downgrade schema."""
    if not _has_column(op.get_bind(), "products", "moderation_note"):
        return
    if op.get_bind().dialect.name == 'sqlite':
        with op.batch_alter_table("products", recreate="always") as batch_op:
            batch_op.drop_column('moderation_note')
    else:
        op.drop_column('products', 'moderation_note')
