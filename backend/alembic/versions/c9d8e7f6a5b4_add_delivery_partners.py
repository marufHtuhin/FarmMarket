"""add delivery_partners + order courier fields (Phase 1, manual)

Revision ID: c9d8e7f6a5b4
Revises: 84706b726003
Create Date: 2026-12-01

Farmers cannot deliver themselves, so orders can now be handed to a
third-party courier company (Steadfast, Pathao, RedX, Paperfly) as an
alternative to a registered transporter. Phase 1 is MANUAL: the partner
and a tracking ID are recorded on the order; no live courier API is
called and no credentials are stored.

Additive only: a new table plus three nullable columns on orders.
SQLite cannot ALTER constraints on an existing table, so the orders
changes go through batch mode (copy-and-move on SQLite, plain ALTER
on MySQL).
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'c9d8e7f6a5b4'
down_revision: Union[str, Sequence[str], None] = '84706b726003'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table('delivery_partners',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('name', sa.String(length=100), nullable=False),
    sa.Column('slug', sa.String(length=80), nullable=False),
    sa.Column('website', sa.String(length=200), nullable=True),
    sa.Column('coverage', sa.String(length=200), nullable=False),
    sa.Column('base_fee', sa.Float(), nullable=True),
    sa.Column('per_kg_fee', sa.Float(), nullable=True),
    sa.Column('cod_fee', sa.Float(), nullable=True),
    sa.Column('cod_supported', sa.Boolean(), nullable=False),
    sa.Column('is_active', sa.Boolean(), nullable=False),
    sa.Column('created_at', sa.DateTime(), nullable=False),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('slug')
    )
    op.create_index(op.f('ix_delivery_partners_id'), 'delivery_partners', ['id'], unique=False)
    op.create_index(op.f('ix_delivery_partners_slug'), 'delivery_partners', ['slug'], unique=False)
    with op.batch_alter_table("orders", recreate="always") as batch_op:
        batch_op.add_column(sa.Column('delivery_partner_id', sa.Integer(), nullable=True))
        batch_op.create_index('ix_orders_delivery_partner_id', ['delivery_partner_id'], unique=False)
        batch_op.create_foreign_key('fk_orders_delivery_partner_id', 'delivery_partners', ['delivery_partner_id'], ['id'])
        batch_op.add_column(sa.Column('tracking_id', sa.String(length=100), nullable=True))
        batch_op.add_column(sa.Column('delivery_fee', sa.Float(), nullable=True))


def downgrade() -> None:
    """Downgrade schema."""
    with op.batch_alter_table("orders", recreate="always") as batch_op:
        batch_op.drop_index('ix_orders_delivery_partner_id')
        batch_op.drop_column('delivery_partner_id')
        batch_op.drop_column('tracking_id')
        batch_op.drop_column('delivery_fee')
    op.drop_index(op.f('ix_delivery_partners_slug'), table_name='delivery_partners')
    op.drop_index(op.f('ix_delivery_partners_id'), table_name='delivery_partners')
    op.drop_table('delivery_partners')
