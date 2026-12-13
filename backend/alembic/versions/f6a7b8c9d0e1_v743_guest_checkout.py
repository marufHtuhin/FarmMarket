"""guest checkout: orders.buyer_id nullable + guest_name (v7.43)

Revision ID: f6a7b8c9d0e1
Revises: e5f6a7b8c9d0
Create Date: 2026-12-13

Guest orders have no account: buyer_id becomes NULL and guest_name +
phone identify the buyer (/track uses order id + phone). Inspector-
guarded + plain ALTER on MySQL/TiDB, batch only on SQLite (v7.40
pattern); idempotent, no data touched.
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'f6a7b8c9d0e1'
down_revision: Union[str, Sequence[str], None] = 'e5f6a7b8c9d0'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _columns(bind, table: str) -> dict:
    return {c["name"]: c for c in sa.inspect(bind).get_columns(table)}


def upgrade() -> None:
    bind = op.get_bind()
    cols = _columns(bind, "orders")
    if "guest_name" not in cols:
        if bind.dialect.name == 'sqlite':
            with op.batch_alter_table("orders", recreate="always") as batch_op:
                batch_op.add_column(sa.Column('guest_name', sa.String(120), nullable=True))
        else:
            op.add_column("orders", sa.Column('guest_name', sa.String(120), nullable=True))
    cols = _columns(bind, "orders")
    if not cols["buyer_id"]["nullable"]:
        if bind.dialect.name == 'sqlite':
            with op.batch_alter_table("orders", recreate="always") as batch_op:
                batch_op.alter_column('buyer_id', existing_type=sa.Integer(), nullable=True)
        else:
            op.alter_column("orders", 'buyer_id', existing_type=sa.Integer(), nullable=True)


def downgrade() -> None:
    bind = op.get_bind()
    cols = _columns(bind, "orders")
    if "guest_name" in cols:
        if bind.dialect.name == 'sqlite':
            with op.batch_alter_table("orders", recreate="always") as batch_op:
                batch_op.drop_column('guest_name')
        else:
            op.drop_column("orders", 'guest_name')
