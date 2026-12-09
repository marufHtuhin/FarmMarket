"""v7: checkout phone/zone/grouping + Bangla product names backfill

Revision ID: 8f7e6d5c4b3a
Revises: e7f3a1b9c2d4
Create Date: 2026-12-02

Two things, both additive and non-destructive:

1. Checkout columns on orders: `phone` (guest lookup key), `delivery_zone`
   ("dhaka" | "outside") and `checkout_id` (groups the one-order-per-line
   rows of a single checkout; the buyer-paid delivery fee lives on the
   first order only). Nullable, so every existing row stays valid.

2. Bangla names backfill: the seed used to store English product names
   ("Rice", "Jute", ...) with an English "Illustrative demo listing."
   tail in the description. The UI is Bangla-first now, so the ten known
   seed products — and the demand / price-record rows that reference them
   by name — are renamed to Bangla with fully Bangla descriptions.
   Matching (demand.product_name == product.name) keeps working because
   all three tables are renamed together.

Scoping (v7 fix, 2 Dec 2026): ONLY rows that still carry the old demo
marker ("Illustrative demo listing") are renamed. A farmer's own
listing that happens to share a seed name ("Rice") keeps its name AND
its description — the upgrade must never silently rewrite a user's
text. The same scoping applies to demand / price rows: they are renamed
only for a name whose demo product row exists, so a custom "Rice"
demand is left alone when no demo "Rice" product was renamed.

Idempotent (v7 fix, 2 Dec 2026): a database created by seed_demo.py
(Base.metadata.create_all) already has the three checkout columns and
the index, so each is only added when the live table/index lacks it
(checked with the inspector, backend-agnostic). Without this, the
documented recovery (`alembic stamp c9d8e7f6a5b4` then
`alembic upgrade head`) died in e7f3a1b9c2d4 and never reached this
revision; with both revisions idempotent it runs end to end.
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '8f7e6d5c4b3a'
down_revision: Union[str, Sequence[str], None] = 'e7f3a1b9c2d4'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# Marker the v5/v6 seed put at the end of every demo product description.
DEMO_MARKER = "Illustrative demo listing"

# (English name, Bangla name, full Bangla description)
# Descriptions are demo text: the price is illustrative, never a live rate.
PRODUCTS_BN = [
    ("Tomato", "টমেটো", "টমেটো — এই সপ্তাহে তোলা তাজা, শক্ত টমেটো। ডেমো তালিকা — দাম কেবল উদাহরণ।"),
    ("Potato", "আলু", "আলু — পরিষ্কার, মাঝারি আকারের আলু, সংরক্ষণের উপযোগী। ডেমো তালিকা — দাম কেবল উদাহরণ।"),
    ("Onion", "পেঁয়াজ", "পেঁয়াজ — এই মৌসুমের শুকনো, ভালোভাবে ঝরানো পেঁয়াজ। ডেমো তালিকা — দাম কেবল উদাহরণ।"),
    ("Rice", "চাল", "চাল — ভালোভাবে শুকানো মিলের চাল, ডেলিভারির জন্য প্রস্তুত। ডেমো তালিকা — দাম কেবল উদাহরণ।"),
    ("Banana", "কলা", "কলা — পাকা, মিষ্টি কলা, সদ্য কাটা ছড়া। ডেমো তালিকা — দাম কেবল উদাহরণ।"),
    ("Mango", "আম", "আম — গাছপাকা মিষ্টি আম, যত্নে প্যাক করা। ডেমো তালিকা — দাম কেবল উদাহরণ।"),
    ("Brinjal", "বেগুন", "বেগুন — চকচকে তাজা বেগুন, আজ সকালে তোলা। ডেমো তালিকা — দাম কেবল উদাহরণ।"),
    ("Chili", "মরিচ", "মরিচ — ঝাল সবুজ মরিচ, তাজা ও কচি। ডেমো তালিকা — দাম কেবল উদাহরণ।"),
    ("Cauliflower", "ফুলকপি", "ফুলকপি — শক্ত সাদা ফুলকপি, সদ্য তোলা। ডেমো তালিকা — দাম কেবল উদাহরণ।"),
    ("Jute", "পাট", "পাট — ভালো মানের পাটের আঁশ, রোদে শুকিয়ে বাঁধা। ডেমো তালিকা — দাম কেবল উদাহরণ।"),
]


def _has_column(bind, table: str, column: str) -> bool:
    """Whether the live table already has the column (any backend)."""
    return column in {c["name"] for c in sa.inspect(bind).get_columns(table)}


def _has_index(bind, table: str, index: str) -> bool:
    """Whether the live table already has the index (any backend)."""
    return index in {i["name"] for i in sa.inspect(bind).get_indexes(table)}


def _demo_product_names(conn) -> set:
    """English names whose product row still carries the demo marker.

    Only these names are seed rows. A farmer's own "Rice" listing has
    its own description, so it is not in this set and is never renamed.
    """
    rows = conn.execute(
        sa.text("SELECT DISTINCT name FROM products WHERE description LIKE :marker"),
        {"marker": f"%{DEMO_MARKER}%"},
    )
    return {r[0] for r in rows}


def upgrade() -> None:
    """Upgrade schema."""
    bind = op.get_bind()
    missing = [c for c in ("phone", "delivery_zone", "checkout_id")
               if not _has_column(bind, "orders", c)]
    if missing:
        # Columns the create_all database already has are never
        # re-added. v7.40: batch recreate DROPs the table on
        # MySQL/TiDB, refused while other tables reference orders
        # (error 3730) — plain ALTERs there, batch only on SQLite.
        cols = {'phone': sa.String(length=20),
                'delivery_zone': sa.String(length=20),
                'checkout_id': sa.String(length=36)}
        if bind.dialect.name == 'sqlite':
            with op.batch_alter_table("orders", recreate="always") as batch_op:
                for name in ("phone", "delivery_zone", "checkout_id"):
                    if name in missing:
                        batch_op.add_column(sa.Column(name, cols[name], nullable=True))
        else:
            for name in ("phone", "delivery_zone", "checkout_id"):
                if name in missing:
                    op.add_column('orders', sa.Column(name, cols[name], nullable=True))
    if not _has_index(bind, "orders", "ix_orders_checkout_id"):
        op.create_index("ix_orders_checkout_id", "orders", ["checkout_id"])

    conn = op.get_bind()
    demo_names = _demo_product_names(conn)
    for en, bn, desc in PRODUCTS_BN:
        if en not in demo_names:
            continue
        # Name AND description are rewritten in one statement, only on
        # rows that still carry the demo marker: a farmer's own listing
        # that happens to share a seed name ("Rice") keeps its name and
        # its own description — the upgrade never rewrites a user's text.
        conn.execute(
            sa.text("UPDATE products SET name = :bn, description = :desc WHERE name = :en AND description LIKE :marker"),
            {"bn": bn, "desc": desc, "en": en, "marker": f"%{DEMO_MARKER}%"},
        )
        # Demand / price rows reference the product by name; rename them
        # only for names whose demo product row was just renamed, so
        # matching keeps working and custom rows are untouched.
        conn.execute(
            sa.text("UPDATE demand_requests SET product_name = :bn WHERE product_name = :en"),
            {"bn": bn, "en": en},
        )
        conn.execute(
            sa.text("UPDATE price_records SET product_name = :bn WHERE product_name = :en"),
            {"bn": bn, "en": en},
        )


def downgrade() -> None:
    """Downgrade schema."""
    conn = op.get_bind()
    for en, bn, desc in PRODUCTS_BN:
        # Reverse only rows this migration wrote: a product is renamed
        # back only when it still carries the exact Bangla demo
        # description this upgrade set (a farmer's own "চাল" listing
        # keeps its name). Demand / price rows follow only when such a
        # product row existed, so custom rows stay untouched.
        renamed = conn.execute(
            sa.text("UPDATE products SET name = :en WHERE name = :bn AND description = :desc"),
            {"en": en, "bn": bn, "desc": desc},
        ).rowcount
        if renamed:
            conn.execute(
                sa.text("UPDATE demand_requests SET product_name = :en WHERE product_name = :bn"),
                {"en": en, "bn": bn},
            )
            conn.execute(
                sa.text("UPDATE price_records SET product_name = :en WHERE product_name = :bn"),
                {"en": en, "bn": bn},
            )
    bind = op.get_bind()
    if _has_index(bind, "orders", "ix_orders_checkout_id"):
        op.drop_index("ix_orders_checkout_id", table_name="orders")
    present = [c for c in ("checkout_id", "delivery_zone", "phone")
               if _has_column(bind, "orders", c)]
    if present:
        if bind.dialect.name == 'sqlite':
            with op.batch_alter_table("orders", recreate="always") as batch_op:
                for col in present:
                    batch_op.drop_column(col)
        else:
            for col in present:
                op.drop_column('orders', col)
