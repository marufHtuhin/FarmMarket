"""add payment_method to orders (cart checkout)

Revision ID: e7f3a1b9c2d4
Revises: c9d8e7f6a5b4
Create Date: 2026-12-02

Cart checkout (and the single-item order modal) record one of three
payment methods — "cod" | "bkash" | "nagad" — on the order. No gateway
is called; the value is display/record only and total_amount is
unchanged. Nullable so pre-existing orders stay valid.

Additive only: one nullable column. SQLite goes through batch mode
(copy-and-move), plain ALTER on MySQL.

Idempotent (v7 fix, 2 Dec 2026): a database created by seed_demo.py
(Base.metadata.create_all) ALREADY has this column, because create_all
builds the current models. The documented recovery stamps alembic to
c9d8e7f6a5b4 and then runs `alembic upgrade head` — without this guard
the batch re-add crashed with CircularDependencyError
('payment_method', 'proof_note', 'offer_id', 'created_at') and left
the database stuck at c9d8e7f6a5b4. So the column is only added when
the live table lacks it (checked with the inspector, backend-agnostic:
on MySQL the same re-add would fail as a duplicate column). The
downgrade mirrors it and only drops a column that exists.
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'e7f3a1b9c2d4'
down_revision: Union[str, Sequence[str], None] = 'c9d8e7f6a5b4'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _has_column(bind, table: str, column: str) -> bool:
    """Whether the live table already has the column (any backend)."""
    return column in {c["name"] for c in sa.inspect(bind).get_columns(table)}


def upgrade() -> None:
    """Upgrade schema."""
    if _has_column(op.get_bind(), "orders", "payment_method"):
        # Seed-created (create_all) database: the column is already
        # there. Re-adding it crashes the batch copy on SQLite and
        # errors as a duplicate column on MySQL — skip it.
        return
    # v7.40: batch recreate DROPs the table on MySQL/TiDB, refused
    # while other tables reference orders (error 3730) — plain ALTER
    # there, batch only on SQLite.
    if op.get_bind().dialect.name == 'sqlite':
        with op.batch_alter_table("orders", recreate="always") as batch_op:
            batch_op.add_column(sa.Column('payment_method', sa.String(length=20), nullable=True))
    else:
        op.add_column('orders', sa.Column('payment_method', sa.String(length=20), nullable=True))


def downgrade() -> None:
    """Downgrade schema."""
    if not _has_column(op.get_bind(), "orders", "payment_method"):
        return
    if op.get_bind().dialect.name == 'sqlite':
        with op.batch_alter_table("orders", recreate="always") as batch_op:
            batch_op.drop_column('payment_method')
    else:
        op.drop_column('orders', 'payment_method')
