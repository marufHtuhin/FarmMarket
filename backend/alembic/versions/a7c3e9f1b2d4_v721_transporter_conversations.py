"""transporter conversations (v7.21 FINAL)

Revision ID: a7c3e9f1b2d4
Revises: 8f7e6d5c4b3a
Create Date: 2026-12-05

Transporters had no messaging access at all (v7.20 SQA finding #2):
the /messages route and nav were farmer/buyer-only and the
chat_conversations table could only hold a farmer and a buyer. A
transporter can now message the buyer or the farmer of a delivery
assigned to them, anchored to the order (order_id) so the scope is
provable from the row itself.

Additive only: two nullable columns (transporter_id, order_id) and
farmer_id/buyer_id become nullable — exactly two of
(farmer_id, buyer_id, transporter_id) are set on every row (the
router enforces the two-participant invariant). Existing
farmer↔buyer threads are untouched.

Idempotent (same pattern as e7f3a1b9c2d4): a database created by
seed_demo.py (Base.metadata.create_all) ALREADY has these columns,
because create_all builds the current models — so each change is
applied only when the live table still lacks it. SQLite goes through
batch mode (copy-and-move), plain ALTER on MySQL.
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'a7c3e9f1b2d4'
down_revision: Union[str, Sequence[str], None] = '8f7e6d5c4b3a'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _columns(bind, table: str) -> dict:
    """Live columns of a table by name (any backend)."""
    return {c["name"]: c for c in sa.inspect(bind).get_columns(table)}


def upgrade() -> None:
    """Upgrade schema."""
    bind = op.get_bind()
    cols = _columns(bind, "chat_conversations")
    new_cols = [c for c in ("transporter_id", "order_id") if c not in cols]
    nullable_fixes = [c for c in ("farmer_id", "buyer_id")
                      if c in cols and not cols[c]["nullable"]]
    if not new_cols and not nullable_fixes:
        # Seed-created (create_all) database: everything is already
        # there. Re-adding a column crashes the batch copy on SQLite
        # and errors as a duplicate column on MySQL — skip it.
        return
    if bind.dialect.name != 'sqlite':
        # v7.40: batch recreate DROPs the table on MySQL/TiDB, refused
        # while chat_messages reference chat_conversations (error
        # 3730) — plain ALTERs there. FKs guarded by inspector so a
        # partial-DDL retry does not re-create them.
        fk_names = {fk["name"] for fk in
                    sa.inspect(bind).get_foreign_keys("chat_conversations")}
        if "transporter_id" in new_cols:
            op.add_column("chat_conversations",
                          sa.Column("transporter_id", sa.Integer(), nullable=True))
        if "fk_chat_conversations_transporter_id" not in fk_names:
            op.create_foreign_key("fk_chat_conversations_transporter_id",
                                  "chat_conversations", "users",
                                  ["transporter_id"], ["id"])
        if "order_id" in new_cols:
            op.add_column("chat_conversations",
                          sa.Column("order_id", sa.Integer(), nullable=True))
        if "fk_chat_conversations_order_id" not in fk_names:
            op.create_foreign_key("fk_chat_conversations_order_id",
                                  "chat_conversations", "orders",
                                  ["order_id"], ["id"])
        for name in nullable_fixes:
            op.alter_column("chat_conversations", name,
                            existing_type=sa.Integer(), nullable=True)
        return
    # The two new foreign keys MUST be named: SQLite batch mode copies
    # the whole table when a column changes, and the copy re-adds every
    # constraint — an unnamed one raises "ValueError: Constraint must
    # have a name". (The table's ORIGINAL unnamed FKs copy fine; only
    # constraints created inside the batch op need names.)
    with op.batch_alter_table("chat_conversations", recreate="always") as batch_op:
        if "transporter_id" in new_cols:
            batch_op.add_column(sa.Column(
                "transporter_id", sa.Integer(),
                sa.ForeignKey("users.id",
                              name="fk_chat_conversations_transporter_id"),
                nullable=True))
        if "order_id" in new_cols:
            batch_op.add_column(sa.Column(
                "order_id", sa.Integer(),
                sa.ForeignKey("orders.id",
                              name="fk_chat_conversations_order_id"),
                nullable=True))
        for name in nullable_fixes:
            batch_op.alter_column(name, existing_type=sa.Integer(),
                                  nullable=True)


def downgrade() -> None:
    """Downgrade schema."""
    bind = op.get_bind()
    cols = _columns(bind, "chat_conversations")
    if "transporter_id" not in cols and "order_id" not in cols:
        return
    if bind.dialect.name != 'sqlite':
        fk_names = {fk["name"] for fk in
                    sa.inspect(bind).get_foreign_keys("chat_conversations")}
        for fk in ("fk_chat_conversations_transporter_id",
                   "fk_chat_conversations_order_id"):
            if fk in fk_names:
                op.drop_constraint(fk, "chat_conversations",
                                   type_="foreignkey")
        if "transporter_id" in cols:
            op.drop_column("chat_conversations", "transporter_id")
        if "order_id" in cols:
            op.drop_column("chat_conversations", "order_id")
        for name in ("farmer_id", "buyer_id"):
            if name in cols and cols[name]["nullable"]:
                op.alter_column("chat_conversations", name,
                                existing_type=sa.Integer(), nullable=False)
        return
    with op.batch_alter_table("chat_conversations", recreate="always") as batch_op:
        if "transporter_id" in cols:
            batch_op.drop_column("transporter_id")
        if "order_id" in cols:
            batch_op.drop_column("order_id")
        # Only safe to restore NOT NULL when no transporter thread
        # exists; otherwise the restore would fail on the NULL rows.
        for name in ("farmer_id", "buyer_id"):
            if name in cols and cols[name]["nullable"]:
                batch_op.alter_column(name, existing_type=sa.Integer(),
                                      nullable=False)
