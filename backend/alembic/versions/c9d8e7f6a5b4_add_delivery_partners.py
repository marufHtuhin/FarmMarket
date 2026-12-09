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

Idempotent + MySQL/TiDB-safe (v7.40, 9 Dec 2026): the first Render
deploy against TiDB died here — batch_alter_table(recreate="always")
tried DROP TABLE orders, which MySQL refuses while batches.fk_2
references it (error 3730). MySQL DDL is non-transactional, so
delivery_partners was already created and every retry then died on
"table already exists" (1050) with alembic_version stuck at
84706b726003. So: every create is inspector-guarded, and on MySQL the
orders changes are plain ALTERs (never a table recreate); batch mode
is used only on SQLite, which cannot ALTER constraints in place.
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'c9d8e7f6a5b4'
down_revision: Union[str, Sequence[str], None] = '84706b726003'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _has_table(bind, table: str) -> bool:
    return sa.inspect(bind).has_table(table)


def _has_column(bind, table: str, column: str) -> bool:
    return column in {c["name"] for c in sa.inspect(bind).get_columns(table)}


def _has_index(bind, table: str, index: str) -> bool:
    return index in {i["name"] for i in sa.inspect(bind).get_indexes(table)}


def _has_fk(bind, table: str, name: str) -> bool:
    return name in {fk["name"] for fk in sa.inspect(bind).get_foreign_keys(table)}


def upgrade() -> None:
    """Upgrade schema."""
    bind = op.get_bind()
    if not _has_table(bind, 'delivery_partners'):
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
    if not _has_index(bind, 'delivery_partners', 'ix_delivery_partners_id'):
        op.create_index(op.f('ix_delivery_partners_id'), 'delivery_partners', ['id'], unique=False)
    if not _has_index(bind, 'delivery_partners', 'ix_delivery_partners_slug'):
        op.create_index(op.f('ix_delivery_partners_slug'), 'delivery_partners', ['slug'], unique=False)

    missing = [c for c in ('delivery_partner_id', 'tracking_id', 'delivery_fee')
               if not _has_column(bind, 'orders', c)]
    need_index = not _has_index(bind, 'orders', 'ix_orders_delivery_partner_id')
    need_fk = not _has_fk(bind, 'orders', 'fk_orders_delivery_partner_id')
    if bind.dialect.name == 'sqlite':
        if missing or need_index or need_fk:
            with op.batch_alter_table("orders", recreate="always") as batch_op:
                if 'delivery_partner_id' in missing:
                    batch_op.add_column(sa.Column('delivery_partner_id', sa.Integer(), nullable=True))
                if need_index:
                    batch_op.create_index('ix_orders_delivery_partner_id', ['delivery_partner_id'], unique=False)
                if need_fk:
                    batch_op.create_foreign_key('fk_orders_delivery_partner_id', 'delivery_partners', ['delivery_partner_id'], ['id'])
                if 'tracking_id' in missing:
                    batch_op.add_column(sa.Column('tracking_id', sa.String(length=100), nullable=True))
                if 'delivery_fee' in missing:
                    batch_op.add_column(sa.Column('delivery_fee', sa.Float(), nullable=True))
    else:
        # MySQL/TiDB: plain ALTERs only — batch recreate would DROP
        # TABLE orders, refused while other tables reference it.
        if 'delivery_partner_id' in missing:
            op.add_column('orders', sa.Column('delivery_partner_id', sa.Integer(), nullable=True))
        if need_index:
            op.create_index('ix_orders_delivery_partner_id', 'orders', ['delivery_partner_id'], unique=False)
        if need_fk:
            op.create_foreign_key('fk_orders_delivery_partner_id', 'orders', 'delivery_partners', ['delivery_partner_id'], ['id'])
        if 'tracking_id' in missing:
            op.add_column('orders', sa.Column('tracking_id', sa.String(length=100), nullable=True))
        if 'delivery_fee' in missing:
            op.add_column('orders', sa.Column('delivery_fee', sa.Float(), nullable=True))


def downgrade() -> None:
    """Downgrade schema."""
    bind = op.get_bind()
    present = [c for c in ('delivery_fee', 'tracking_id', 'delivery_partner_id')
               if _has_column(bind, 'orders', c)]
    has_index = _has_index(bind, 'orders', 'ix_orders_delivery_partner_id')
    has_fk = _has_fk(bind, 'orders', 'fk_orders_delivery_partner_id')
    if bind.dialect.name == 'sqlite':
        if present or has_index:
            with op.batch_alter_table("orders", recreate="always") as batch_op:
                if has_index:
                    batch_op.drop_index('ix_orders_delivery_partner_id')
                for col in present:
                    batch_op.drop_column(col)
    else:
        if has_fk:
            op.drop_constraint('fk_orders_delivery_partner_id', 'orders', type_='foreignkey')
        if has_index:
            op.drop_index('ix_orders_delivery_partner_id', table_name='orders')
        for col in present:
            op.drop_column('orders', col)
    if _has_table(bind, 'delivery_partners'):
        if _has_index(bind, 'delivery_partners', 'ix_delivery_partners_slug'):
            op.drop_index(op.f('ix_delivery_partners_slug'), table_name='delivery_partners')
        if _has_index(bind, 'delivery_partners', 'ix_delivery_partners_id'):
            op.drop_index(op.f('ix_delivery_partners_id'), table_name='delivery_partners')
        op.drop_table('delivery_partners')
