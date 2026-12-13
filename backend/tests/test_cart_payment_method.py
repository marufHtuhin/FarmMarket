"""Cart checkout: payment_method on orders (Cash on Delivery only).

- POST /api/v1/orders accepts "cod" only, stores it, and returns it in
  order detail AND order list responses.
- "bkash" / "nagad" (accepted in v4) and any other value are 422s
  (Literal validation in schemas.OrderIn). Rows created in v4 that
  already hold "bkash"/"nagad" are NOT rewritten — this only gates NEW
  orders; see test_order_create_rejects_non_cod_payment_method.
- Omitting it leaves payment_method NULL (pre-existing orders).
- The Alembic migration e7f3a1b9c2d4 adds the column: verified by running
  `alembic upgrade head` against a fresh SQLite file and inspecting the
  orders table (the app's own test DB is built from models, so it cannot
  exercise the migration itself).
"""
import os
import subprocess
import sys

import pytest
from sqlalchemy import create_engine, inspect

from tests.conftest import approve_product, register


def _setup(client):
    farmer = register(client, "f-pay@x.t", "farmer")
    buyer = register(client, "b-pay@x.t", "buyer")
    pid = client.post("/api/v1/products", headers=farmer, json={
        "name": "Tomato", "quantity": 100, "unit": "kg",
        "price_per_unit": 30, "district": "Gazipur"}).json()["id"]
    approve_product(pid)  # v7.31: API-created posts start pending; approve so buyers can use them
    return farmer, buyer, pid


def test_order_create_stores_payment_method_and_returns_it(client):
    _, buyer, pid = _setup(client)
    r = client.post("/api/v1/orders", headers=buyer, json={
        "product_id": pid, "quantity": 2, "payment_method": "cod",
        "delivery_address": "House 12, Road 5, Mirpur-2, Dhaka"})
    assert r.status_code == 200, r.text
    oid = r.json()["order_id"]

    detail = client.get(f"/api/v1/orders/{oid}", headers=buyer)
    assert detail.status_code == 200
    assert detail.json()["payment_method"] == "cod"

    mine = client.get("/api/v1/orders/my", headers=buyer)
    assert mine.status_code == 200
    row = [o for o in mine.json() if o["id"] == oid]
    assert len(row) == 1
    assert row[0]["payment_method"] == "cod"


@pytest.mark.parametrize("method", ["bkash", "nagad", "rocket"])
def test_order_create_rejects_non_cod_payment_method(client, method):
    """COD only for new orders — v4's bkash/nagad are rejected, not stored.
    Existing rows that already hold bkash/nagad are untouched (no
    migration rewrites them); only the create path is gated."""
    _, buyer, pid = _setup(client)
    r = client.post("/api/v1/orders", headers=buyer, json={
        "product_id": pid, "quantity": 1, "payment_method": method,
        "delivery_address": "House 12, Road 5, Mirpur-2, Dhaka"})
    assert r.status_code == 422, r.text
    assert client.get("/api/v1/orders/my", headers=buyer).json() == []


def test_order_create_without_payment_method_stays_null(client):
    _, buyer, pid = _setup(client)
    r = client.post("/api/v1/orders", headers=buyer, json={
        "product_id": pid, "quantity": 1,
        "delivery_address": "House 12, Road 5, Mirpur-2, Dhaka"})
    assert r.status_code == 200, r.text
    oid = r.json()["order_id"]
    detail = client.get(f"/api/v1/orders/{oid}", headers=buyer).json()
    assert detail["payment_method"] is None
    mine = [o for o in client.get("/api/v1/orders/my", headers=buyer).json() if o["id"] == oid]
    assert mine[0]["payment_method"] is None


def test_payment_method_migration_adds_column(tmp_path):
    """Run the real Alembic chain to head on a fresh SQLite file.

    Runs in a SUBPROCESS (like test_migration_applies_on_fresh_db): the
    in-process alembic command runs env.py's fileConfig(), which
    reconfigures logging and breaks caplog-based tests later in the
    suite (scheduler / weather / hardening all failed when this ran
    in-process)."""
    db_path = tmp_path / "mig_test.db"
    env = {**os.environ, "DATABASE_URL": f"sqlite:///{db_path}"}
    backend_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    r = subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", "head"],
        cwd=backend_dir, env=env, capture_output=True, text=True, timeout=180)
    assert r.returncode == 0, r.stderr

    cols = {c["name"]: c for c in inspect(create_engine(f"sqlite:///{db_path}")).get_columns("orders")}
    assert "payment_method" in cols
    assert cols["payment_method"]["nullable"] is True
    # Chain head is the new revision, not the old delivery-partners one.
    from sqlalchemy import text
    with create_engine(f"sqlite:///{db_path}").connect() as conn:
        version = conn.execute(text("SELECT version_num FROM alembic_version")).scalar_one()
    assert version == "f6a7b8c9d0e1"  # v7.43 head
