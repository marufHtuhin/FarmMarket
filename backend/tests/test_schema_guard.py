"""Startup schema guard (app.main.validate_live_schema).

Regression for the v4 cart outage (2 Dec 2026): a database created by
seed_demo.py (create_all) can never receive migration e7f3a1b9c2d4 via
a plain `alembic upgrade head` — the first migration dies with "table
... already exists" — so orders.payment_method stayed missing, the app
booted fine, and EVERY order create / order list / buyer dashboard
failed with a generic 500 while the cart itself kept working. The
guard refuses to start in that state, naming the missing column and
the recovery, instead of serving a shop where checkout always fails.

The recovery itself (stamp c9d8e7f6a5b4, then upgrade head) works
because the migrations are idempotent — see
test_migration_idempotent.py, which runs that exact path on a
seed-created database.
"""
import pytest
from sqlalchemy import create_engine, text

from app.database import Base
from app.main import find_missing_model_columns, validate_live_schema


def _current_schema_engine():
    engine = create_engine("sqlite://")
    Base.metadata.create_all(bind=engine)
    return engine


def test_guard_passes_on_current_schema():
    assert validate_live_schema(_current_schema_engine()) is None
    assert find_missing_model_columns(_current_schema_engine()) == []


def test_guard_names_missing_payment_method_column():
    """An orders table from before e7f3a1b9c2d4 must fail startup loudly."""
    engine = _current_schema_engine()
    with engine.begin() as conn:
        conn.execute(text("ALTER TABLE orders DROP COLUMN payment_method"))
    missing = find_missing_model_columns(engine)
    assert missing == ["orders.payment_method"]
    with pytest.raises(RuntimeError) as excinfo:
        validate_live_schema(engine)
    assert "orders.payment_method" in str(excinfo.value)
    assert "alembic stamp" in str(excinfo.value)
    assert "alembic upgrade head" in str(excinfo.value)


def test_guard_skips_tables_that_do_not_exist_yet():
    """A fresh/empty database is not a stale schema — it gets its tables
    from create_all()/migrations, so the guard must stay quiet."""
    engine = create_engine("sqlite://")
    assert find_missing_model_columns(engine) == []
    assert validate_live_schema(engine) is None


def test_guard_reports_each_missing_column():
    engine = _current_schema_engine()
    with engine.begin() as conn:
        conn.execute(text("ALTER TABLE orders DROP COLUMN payment_method"))
        conn.execute(text("ALTER TABLE orders DROP COLUMN delivery_fee"))
    assert find_missing_model_columns(engine) == [
        "orders.delivery_fee",
        "orders.payment_method",
    ]
