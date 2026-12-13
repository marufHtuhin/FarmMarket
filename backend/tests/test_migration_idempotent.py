"""Idempotent migrations + scoped v7 Bangla rename (v7 fix, 2 Dec 2026).

Regression for the verifier's FIX-LIST blocker: a database created by
seed_demo.py (Base.metadata.create_all) already has every column the
migrations add, so the documented recovery — `alembic stamp
c9d8e7f6a5b4` then `alembic upgrade head` — crashed in e7f3a1b9c2d4
with CircularDependencyError and left the database stuck at
c9d8e7f6a5b4. Both e7f3a1b9c2d4 and 8f7e6d5c4b3a now skip columns /
indexes the live table already has (inspector-checked, backend
agnostic), so the recovery runs end to end.

Also covers the rename scoping: the v7 migration renamed ANY product
literally named "Rice" to "চাল", including a farmer's own listing.
Only rows carrying the old "Illustrative demo listing" marker are
renamed now; a custom "Rice" row keeps its name and description.

These tests shell out to the real `alembic` CLI (the exact commands
Maruf runs) against throwaway SQLite files — never the test-suite DB.
"""
import os
import subprocess
import sys
from pathlib import Path

import pytest
from sqlalchemy import create_engine, inspect, text

BACKEND_DIR = Path(__file__).resolve().parent.parent


def _alembic(db_path, *args):
    """Run the alembic CLI against a throwaway DB file. Returns the
    completed process (assert on returncode in the caller so the
    alembic output is visible on failure)."""
    env = dict(os.environ)
    env["DATABASE_URL"] = f"sqlite:///{db_path}"
    env.pop("FM_TEST_PID", None)
    return subprocess.run(
        [sys.executable, "-m", "alembic", *args],
        cwd=BACKEND_DIR, env=env,
        capture_output=True, text=True, timeout=180,
    )


def _seed_shaped_db(db_path):
    """A v5/v6-shaped seed DB: create_all (so every current column is
    already present) + English demo rows, and NO alembic_version table
    — exactly what seed_demo.py produced before v7."""
    from app.database import Base
    from app import models
    from app.security import hash_password

    engine = create_engine(f"sqlite:///{db_path}")
    Base.metadata.create_all(bind=engine)
    from sqlalchemy.orm import sessionmaker
    session = sessionmaker(bind=engine)()
    farmer = models.User(name="Rahim Uddin", email="farmer@farmmarket.demo",
                         password_hash=hash_password("Passw0rd!"),
                         role="farmer", district="Gazipur", phone="01710000001")
    buyer = models.User(name="Dhaka Fresh Mart", email="buyer@farmmarket.demo",
                        password_hash=hash_password("Passw0rd!"),
                        role="buyer", district="Dhaka", phone="01710000002")
    session.add_all([farmer, buyer])
    session.commit()
    # v6 seed row: English name + demo-marker description.
    session.add(models.Product(
        farmer_id=farmer.id, name="Rice", quantity=2000, unit="kg",
        price_per_unit=68, district="Gazipur",
        description="চাল — milled rice, well dried. Illustrative demo listing.",
        image_url=""))
    # A farmer's OWN listing that happens to share the name — must
    # survive the v7 migration untouched (name AND description).
    session.add(models.Product(
        farmer_id=farmer.id, name="Rice", quantity=50, unit="kg",
        price_per_unit=75, district="Gazipur",
        description="Amar nijer chaler listing — premium miniket.",
        image_url=""))
    session.add(models.Demand(
        buyer_id=buyer.id, product_name="Rice", required_quantity=100,
        unit="kg", target_price=70, district="Dhaka"))
    session.commit()
    session.close()
    engine.dispose()
    assert "alembic_version" not in inspect(create_engine(f"sqlite:///{db_path}")).get_table_names()


def _current_revision(db_path):
    proc = _alembic(db_path, "current")
    assert proc.returncode == 0, proc.stdout + proc.stderr
    return proc.stdout.strip()


def _products(db_path):
    engine = create_engine(f"sqlite:///{db_path}")
    with engine.connect() as conn:
        rows = conn.execute(
            text("SELECT name, description FROM products ORDER BY id")).fetchall()
        demands = [r[0] for r in conn.execute(
            text("SELECT product_name FROM demand_requests")).fetchall()]
    engine.dispose()
    return rows, demands


def test_seed_created_db_recovers_via_documented_path(tmp_path):
    """The exact recovery Maruf must run: stamp c9d8e7f6a5b4, then
    upgrade head. Before the fix this died in e7f3a1b9c2d4 with
    CircularDependencyError and stayed at c9d8e7f6a5b4; now it must
    reach head b9d2f4a1c8e6 (v7.31 moderation_note)."""
    db_path = tmp_path / "seed_v6.db"
    _seed_shaped_db(db_path)
    stamp = _alembic(db_path, "stamp", "c9d8e7f6a5b4")
    assert stamp.returncode == 0, stamp.stdout + stamp.stderr
    assert "c9d8e7f6a5b4" in _current_revision(db_path)
    upgrade = _alembic(db_path, "upgrade", "head")
    assert upgrade.returncode == 0, upgrade.stdout + upgrade.stderr
    assert "CircularDependencyError" not in upgrade.stdout + upgrade.stderr
    assert "f6a7b8c9d0e1" in _current_revision(db_path)  # v7.43 head
    # Re-running the upgrade is a no-op, not a second crash.
    again = _alembic(db_path, "upgrade", "head")
    assert again.returncode == 0, again.stdout + again.stderr
    assert "f6a7b8c9d0e1" in _current_revision(db_path)  # v7.43 head


def test_v7_rename_scopes_to_demo_rows_only(tmp_path):
    """Demo "Rice" -> "চাল" with a Bangla description; the farmer's own
    "Rice" row keeps its name AND its description; the demand that
    referenced the demo product follows it to "চাল"."""
    db_path = tmp_path / "seed_v6.db"
    _seed_shaped_db(db_path)
    assert _alembic(db_path, "stamp", "e7f3a1b9c2d4").returncode == 0
    upgrade = _alembic(db_path, "upgrade", "head")
    assert upgrade.returncode == 0, upgrade.stdout + upgrade.stderr
    products, demands = _products(db_path)
    assert products[0][0] == "চাল"
    assert "Illustrative demo listing" not in products[0][1]
    assert "ডেমো তালিকা" in products[0][1]
    assert products[1] == ("Rice", "Amar nijer chaler listing — premium miniket.")
    assert demands == ["চাল"]


def test_fresh_migration_built_db_upgrades_cleanly(tmp_path):
    """No regression on the other shape: an empty DB built purely by
    migrations must still reach head with every column present."""
    db_path = tmp_path / "fresh.db"
    upgrade = _alembic(db_path, "upgrade", "head")
    assert upgrade.returncode == 0, upgrade.stdout + upgrade.stderr
    assert "f6a7b8c9d0e1" in _current_revision(db_path)  # v7.43 head
    cols = {c["name"] for c in inspect(create_engine(f"sqlite:///{db_path}")).get_columns("orders")}
    assert {"payment_method", "phone", "delivery_zone", "checkout_id"} <= cols


def test_resume_after_partial_ddl_failure(tmp_path):
    """v7.40 regression: Render/TiDB deploy died inside c9d8e7f6a5b4
    after delivery_partners was created (MySQL DDL is
    non-transactional), leaving alembic_version at 84706b726003 with
    the table pre-existing. Resuming `upgrade head` from exactly that
    state must pass, and re-running must be a no-op."""
    db_path = tmp_path / "resume.db"
    up = _alembic(db_path, "upgrade", "84706b726003")
    assert up.returncode == 0, up.stdout + up.stderr
    engine = create_engine(f"sqlite:///{db_path}")
    with engine.begin() as conn:
        conn.execute(text(
            "CREATE TABLE delivery_partners ("
            "id INTEGER NOT NULL, name VARCHAR(100) NOT NULL, "
            "slug VARCHAR(80) NOT NULL, website VARCHAR(200), "
            "coverage VARCHAR(200) NOT NULL, base_fee FLOAT, "
            "per_kg_fee FLOAT, cod_fee FLOAT, "
            "cod_supported BOOLEAN NOT NULL, is_active BOOLEAN NOT NULL, "
            "created_at DATETIME NOT NULL, PRIMARY KEY (id), UNIQUE (slug))"))
        conn.execute(text(
            "CREATE INDEX ix_delivery_partners_id ON delivery_partners (id)"))
        conn.execute(text(
            "CREATE INDEX ix_delivery_partners_slug ON delivery_partners (slug)"))
    engine.dispose()
    upgrade = _alembic(db_path, "upgrade", "head")
    assert upgrade.returncode == 0, upgrade.stdout + upgrade.stderr
    assert "f6a7b8c9d0e1" in _current_revision(db_path)  # v7.43 head
    again = _alembic(db_path, "upgrade", "head")
    assert again.returncode == 0, again.stdout + again.stderr
    cols = {c["name"] for c in inspect(
        create_engine(f"sqlite:///{db_path}")).get_columns("orders")}
    assert {"delivery_partner_id", "tracking_id", "delivery_fee",
            "payment_method", "phone", "delivery_zone",
            "checkout_id"} <= cols


def test_v742_repairs_wrong_table_deleted_at(tmp_path):
    """v7.42 regression: live TiDB reached d4e5f6a7b8c9 with stray
    products.deleted_at and chat_messages.deleted_at missing (d4e5
    MySQL branch added the column to the wrong table). Upgrade head
    must repair both; re-running is a no-op."""
    db_path = tmp_path / "repair.db"
    up = _alembic(db_path, "upgrade", "d4e5f6a7b8c9")
    assert up.returncode == 0, up.stdout + up.stderr
    engine = create_engine(f"sqlite:///{db_path}")
    with engine.begin() as conn:
        # Recreate the live broken state.
        conn.execute(text(
            "ALTER TABLE products ADD COLUMN deleted_at DATETIME"))
        conn.execute(text(
            "CREATE TABLE chat_messages_new AS SELECT id, conversation_id,"
            " sender_id, body, created_at, read_at FROM chat_messages"))
        conn.execute(text("DROP TABLE chat_messages"))
        conn.execute(text(
            "ALTER TABLE chat_messages_new RENAME TO chat_messages"))
    engine.dispose()
    upgrade = _alembic(db_path, "upgrade", "head")
    assert upgrade.returncode == 0, upgrade.stdout + upgrade.stderr
    assert "f6a7b8c9d0e1" in _current_revision(db_path)  # v7.43 head
    insp = inspect(create_engine(f"sqlite:///{db_path}"))
    assert "deleted_at" in {c["name"] for c in insp.get_columns("chat_messages")}
    assert "deleted_at" not in {c["name"] for c in insp.get_columns("products")}
    again = _alembic(db_path, "upgrade", "head")
    assert again.returncode == 0, again.stdout + again.stderr
