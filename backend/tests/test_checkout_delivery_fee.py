"""Cart checkout (v7): server-side delivery fee + guest track lookup.

- POST /api/v1/orders/checkout creates one order per line, computes the
  delivery fee server-side (Dhaka 70 / outside 120 to 5 kg, +5 per extra
  kg), stores it on the FIRST order only, and returns subtotal + fee +
  total. A client-sent fee is never accepted (there is no fee field).
- The fee is identical for a 1-line and a 2-line checkout of the same
  weight: one fee per checkout, not per order line.
- Phone is required at checkout, normalized to 01XXXXXXXXX, and stored
  on every order of the checkout.
- GET /api/v1/orders/track finds an order by id + phone with no login;
  a wrong id OR a wrong phone returns the same generic 404.
- The v7 migration adds the columns and backfills Bangla names: verified
  by running `alembic upgrade head` against a DB seeded with the OLD
  (English) rows and checking the renamed rows.
"""
import subprocess
import sys

import pytest
from sqlalchemy import create_engine, inspect, text

from app import models
from tests.conftest import approve_product, register

ADDRESS = "House 12, Road 5, Mirpur-2, Dhaka"
PHONE = "01710000002"


def _setup(client):
    farmer = register(client, "f-co@x.t", "farmer")
    buyer = register(client, "b-co@x.t", "buyer")
    tomato = client.post("/api/v1/products", headers=farmer, json={
        "name": "Tomato", "quantity": 100, "unit": "kg",
        "price_per_unit": 30, "district": "Gazipur"}).json()["id"]
    approve_product(tomato)  # v7.31: API-created posts start pending; approve so buyers can use them
    rice = client.post("/api/v1/products", headers=farmer, json={
        "name": "Rice", "quantity": 100, "unit": "kg",
        "price_per_unit": 60, "district": "Gazipur"}).json()["id"]
    approve_product(rice)  # v7.31: API-created posts start pending; approve so buyers can use them
    return farmer, buyer, tomato, rice


def _checkout(client, buyer, lines, zone="dhaka", phone=PHONE, address=ADDRESS):
    return client.post("/api/v1/orders/checkout", headers=buyer, json={
        "lines": lines, "delivery_address": address,
        "delivery_zone": zone, "phone": phone})


def test_checkout_fee_math(client):
    _, buyer, tomato, rice = _setup(client)
    r = _checkout(client, buyer, [
        {"product_id": tomato, "quantity": 2},
        {"product_id": rice, "quantity": 3},
    ])
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["subtotal"] == 240
    assert body["delivery_fee"] == 70
    assert body["total"] == 310
    assert body["delivery_zone"] == "dhaka"
    assert body["weight_kg"] == 5
    assert len(body["order_ids"]) == 2

    first = client.get(f"/api/v1/orders/{body['order_ids'][0]}", headers=buyer).json()
    second = client.get(f"/api/v1/orders/{body['order_ids'][1]}", headers=buyer).json()
    assert first["delivery_fee"] == 70
    assert second["delivery_fee"] is None
    assert first["checkout_id"] == second["checkout_id"] == body["checkout_id"]
    assert first["phone"] == PHONE and second["phone"] == PHONE
    assert first["delivery_zone"] == "dhaka"


def test_checkout_dhaka_over_5kg_and_outside(client):
    _, buyer, tomato, rice = _setup(client)
    # 7 kg inside Dhaka: 70 + 2*5 = 80.
    r = _checkout(client, buyer, [{"product_id": tomato, "quantity": 7}])
    assert r.status_code == 200, r.text
    assert r.json()["delivery_fee"] == 80
    assert r.json()["total"] == 7 * 30 + 80
    # 7 kg outside Dhaka: 120 + 2*5 = 130.
    r = _checkout(client, buyer, [{"product_id": rice, "quantity": 7}], zone="outside")
    assert r.status_code == 200, r.text
    assert r.json()["delivery_fee"] == 130
    # Exactly 5 kg outside: base fee only.
    r = _checkout(client, buyer, [{"product_id": rice, "quantity": 5}], zone="outside")
    assert r.status_code == 200, r.text
    assert r.json()["delivery_fee"] == 120


def test_checkout_rejects_bad_zone_phone_address(client):
    _, buyer, tomato, _rice = _setup(client)
    line = [{"product_id": tomato, "quantity": 1}]
    assert _checkout(client, buyer, line, zone="sylhet").status_code == 422
    assert _checkout(client, buyer, line, phone="123").status_code == 422
    assert _checkout(client, buyer, line, phone="").status_code == 422
    assert _checkout(client, buyer, line, address="x").status_code == 422
    # No order was created by any of the rejected attempts.
    assert client.get("/api/v1/orders/my", headers=buyer).json() == []


def test_checkout_is_atomic_on_insufficient_stock(client):
    _, buyer, tomato, rice = _setup(client)
    # Second line exceeds stock: the whole checkout fails, the first
    # line's stock is NOT decremented and no order exists.
    r = _checkout(client, buyer, [
        {"product_id": tomato, "quantity": 2},
        {"product_id": rice, "quantity": 1000},
    ])
    assert r.status_code == 409, r.text
    assert client.get("/api/v1/orders/my", headers=buyer).json() == []
    detail = client.get(f"/api/v1/products/{tomato}", headers=buyer).json()
    assert detail["quantity"] == 100


def test_delivery_fee_quote_endpoint(client):
    r = client.get("/api/v1/delivery-fee", params={"zone": "dhaka", "weight_kg": 7})
    assert r.status_code == 200
    assert r.json()["delivery_fee"] == 80
    assert client.get("/api/v1/delivery-fee", params={"zone": "nowhere"}).status_code == 422


def test_track_order_by_id_and_phone(client):
    _, buyer, tomato, _rice = _setup(client)
    r = _checkout(client, buyer, [{"product_id": tomato, "quantity": 2}])
    oid = r.json()["order_ids"][0]
    # No login needed: id + the checkout phone finds it.
    found = client.get("/api/v1/orders/track", params={"order_id": oid, "phone": PHONE})
    assert found.status_code == 200, found.text
    assert found.json()["id"] == oid
    assert found.json()["delivery_fee"] == 70
    assert "phone" not in found.json()
    # +880 form of the same number also matches.
    assert client.get("/api/v1/orders/track",
                      params={"order_id": oid, "phone": "+8801710000002"}).status_code == 200


def test_track_order_wrong_phone_or_id_is_generic_404(client):
    _, buyer, tomato, _rice = _setup(client)
    oid = _checkout(client, buyer, [{"product_id": tomato, "quantity": 1}]).json()["order_ids"][0]
    wrong_phone = client.get("/api/v1/orders/track", params={"order_id": oid, "phone": "01710000003"})
    wrong_id = client.get("/api/v1/orders/track", params={"order_id": oid + 999, "phone": PHONE})
    assert wrong_phone.status_code == 404
    assert wrong_id.status_code == 404
    # Identical bodies: the endpoint never reveals which half was wrong.
    assert wrong_phone.json() == wrong_id.json()


def test_track_order_owner_bypasses_phone_match(client):
    """Defect 1 (SQA, 5 Dec): a signed-in buyer tracking their OWN order
    got 404 — the UI prefills the phone from their profile, but the
    order carries the number typed at checkout, and the two often
    differ. The owner skips the phone match; guests and other buyers
    still need the checkout phone (no enumeration of other people's
    orders)."""
    _, buyer, tomato, _rice = _setup(client)
    checkout_phone = "01710000009"
    oid = _checkout(client, buyer, [{"product_id": tomato, "quantity": 1}],
                    phone=checkout_phone).json()["order_ids"][0]
    # Owner with a different (profile) phone finds their own order.
    found = client.get("/api/v1/orders/track", headers=buyer,
                       params={"order_id": oid, "phone": "01710000002"})
    assert found.status_code == 200, found.text
    assert found.json()["id"] == oid
    # Guest with that same different phone does not.
    assert client.get("/api/v1/orders/track",
                      params={"order_id": oid, "phone": "01710000002"}).status_code == 404
    # Another buyer with a token does not either.
    other = register(client, "b2-co@x.t", "buyer")
    assert client.get("/api/v1/orders/track", headers=other,
                      params={"order_id": oid, "phone": "01710000002"}).status_code == 404
    # Guest with the checkout phone still finds it (unchanged behaviour).
    assert client.get("/api/v1/orders/track",
                      params={"order_id": oid, "phone": checkout_phone}).status_code == 200


def test_track_order_rate_limited(client):
    # Public + unauthenticated: a known phone must not be sweepable
    # across sequential order ids. 30/min/IP is the cap (review fix).
    _, buyer, tomato, _rice = _setup(client)
    oid = _checkout(client, buyer, [{"product_id": tomato, "quantity": 1}]).json()["order_ids"][0]
    for _ in range(30):
        assert client.get("/api/v1/orders/track", params={"order_id": oid, "phone": "01710000003"}).status_code == 404
    assert client.get("/api/v1/orders/track", params={"order_id": oid, "phone": "01710000003"}).status_code == 429


def test_v7_migration_adds_columns_and_backfills_bangla_names(tmp_path):
    """Run the real Alembic chain on a DB seeded with OLD rows: English
    product/demand/price-record names become Bangla, and the orders
    table gains phone/delivery_zone/checkout_id. Runs in a SUBPROCESS
    (in-process alembic reconfigures logging and breaks later tests)."""
    import os

    db_path = tmp_path / "v7.db"
    env = {**os.environ, "DATABASE_URL": f"sqlite:///{db_path}"}
    backend_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    r = subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", "e7f3a1b9c2d4"],
        cwd=backend_dir, env=env, capture_output=True, text=True, timeout=180)
    assert r.returncode == 0, r.stderr
    engine = create_engine(f"sqlite:///{db_path}")
    with engine.begin() as conn:
        conn.execute(text("INSERT INTO products (farmer_id, name, quantity, unit, price_per_unit, district, description, status, currency, image_url, created_at) "
                          "VALUES (1, 'Rice', 10, 'kg', 68, 'Cumilla', 'ধান/চাল — milled rice. Illustrative demo listing.', 'available', 'BDT', '', datetime('now'))"))
        conn.execute(text("INSERT INTO demand_requests (buyer_id, product_name, required_quantity, unit, target_price, district, status, notes, created_at) "
                          "VALUES (2, 'Rice', 5, 'kg', 70, 'Dhaka', 'open', '', datetime('now'))"))
        conn.execute(text("INSERT INTO price_records (product_name, district, market_name, price_per_unit, unit, source, recorded_at) "
                          "VALUES ('Rice', 'Cumilla', 'Cumilla demo market', 68, 'kg', 'demo', datetime('now'))"))
        # A farmer's OWN listing that happens to share a seed name, with
        # a custom description (no demo marker): the upgrade must leave
        # it entirely alone — name AND description (v7 fix: the rename
        # is scoped to demo-marker rows, like the description rewrite).
        conn.execute(text("INSERT INTO products (farmer_id, name, quantity, unit, price_per_unit, district, description, status, currency, image_url, created_at) "
                          "VALUES (1, 'Rice', 5, 'kg', 70, 'Cumilla', 'My own red rice, home grown.', 'available', 'BDT', '', datetime('now'))"))
    r = subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", "head"],
        cwd=backend_dir, env=env, capture_output=True, text=True, timeout=180)
    assert r.returncode == 0, r.stderr
    cols = {c["name"] for c in inspect(engine).get_columns("orders")}
    assert {"phone", "delivery_zone", "checkout_id"} <= cols
    with engine.connect() as conn:
        version = conn.execute(text("SELECT version_num FROM alembic_version")).scalar_one()
        assert version == "f6a7b8c9d0e1"  # v7.43 guest checkout head
        row = conn.execute(text("SELECT name, description FROM products WHERE name = 'চাল'")).fetchone()
        assert row is not None
        assert "Illustrative demo listing" not in row[1]
        # ONLY the demo-marker row is renamed — the farmer's own "Rice"
        # listing keeps its name and its own description.
        assert conn.execute(text("SELECT COUNT(*) FROM products WHERE name = 'চাল'")).scalar() == 1
        assert conn.execute(text("SELECT COUNT(*) FROM products WHERE name = 'Rice' AND description = 'My own red rice, home grown.'")).scalar() == 1
        assert conn.execute(text("SELECT COUNT(*) FROM demand_requests WHERE product_name = 'চাল'")).scalar() == 1
        assert conn.execute(text("SELECT COUNT(*) FROM price_records WHERE product_name = 'চাল'")).scalar() == 1


def test_checkout_notification_is_bangla(client, db):
    """D10 (SQA, 4 Dec): a fresh order's notification is generated in
    Bangla — the stored template, not the English one the live site
    showed ("New order — ... ordered 1.0 kg of Tomato.")."""
    farmer, buyer, tomato, _rice = _setup(client)
    r = _checkout(client, buyer, [{"product_id": tomato, "quantity": 2}])
    assert r.status_code == 200, r.text
    farmer_id = db.query(models.User).filter_by(email="f-co@x.t").first().id
    notes = db.query(models.Notification).filter_by(user_id=farmer_id).all()
    assert len(notes) == 1
    assert notes[0].title == "নতুন অর্ডার"
    assert "কেজি" in notes[0].message
    assert "অর্ডার করেছেন" in notes[0].message
    assert "ordered" not in notes[0].message
