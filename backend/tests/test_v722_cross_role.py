"""v7.22 — THE ROOT-CAUSE PASS: cross-role product identity.

The v7.21 SQA found the same order showing a different product in
different views (buyer saw আলু where the farmer saw টমেটো; the
transporter saw order #10's পেঁয়াজ under order #9; the homepage আলু
card disagreed with the marketplace). Every order serializer resolves
the product from the order's own product_id — these tests pin that
single source of truth at the API level: the SAME order must agree
across buyer / farmer / transporter / admin / track / deliveries, the
track lookup must work for any signed-in party to the order, the
farmer's new-order notification must name the order number, same-name
listings from different farmers must stay distinct, and the startup
heal must repair an order whose product_id diverged from its accepted
offer's product.
"""
import os

import pytest

from app import models
from tests.conftest import approve_product, register

ADDRESS = "House 12, Road 5, Mirpur-2, Dhaka"
BUYER_PHONE = "01710000002"
FARMER_PHONE = "01710000001"
TRANSPORTER_PHONE = "01710000011"


def _admin(client, db):
    """Admins cannot self-register — promote a registered buyer in the DB,
    then log in again so the token carries the admin role."""
    register(client, "a22@x.t", "buyer")
    u = db.query(models.User).filter_by(email="a22@x.t").first()
    u.role = "admin"
    db.commit()
    r = client.post("/api/v1/auth/login", json={
        "email": "a22@x.t", "password": "Passw0rd!"})
    assert r.status_code == 200, r.text
    return {"Authorization": "Bearer " + r.json()["access_token"]}


def _setup(client, db):
    farmer = register(client, "f22@x.t", "farmer", district="Gazipur")
    farmer2 = register(client, "f22b@x.t", "farmer", district="Bogura")
    buyer = register(client, "b22@x.t", "buyer")
    transporter = register(client, "t22@x.t", "transporter")
    admin = _admin(client, db)
    tomato = client.post("/api/v1/products", headers=farmer, json={
        "name": "Tomato", "quantity": 500, "unit": "kg",
        "price_per_unit": 38, "district": "Gazipur"}).json()["id"]
    approve_product(tomato)  # v7.31: API-created posts start pending; approve so buyers can use them
    potato_f1 = client.post("/api/v1/products", headers=farmer, json={
        "name": "Potato", "quantity": 1200, "unit": "kg",
        "price_per_unit": 32, "district": "Gazipur"}).json()["id"]
    approve_product(potato_f1)  # v7.31: API-created posts start pending; approve so buyers can use them
    potato_f2 = client.post("/api/v1/products", headers=farmer2, json={
        "name": "Potato", "quantity": 800, "unit": "kg",
        "price_per_unit": 40, "district": "Bogura"}).json()["id"]
    approve_product(potato_f2)  # v7.31: API-created posts start pending; approve so buyers can use them
    return {
        "farmer": farmer, "farmer2": farmer2, "buyer": buyer,
        "transporter": transporter, "admin": admin,
        "tomato": tomato, "potato_f1": potato_f1, "potato_f2": potato_f2,
    }


def _checkout(client, buyer, lines, phone=BUYER_PHONE):
    return client.post("/api/v1/orders/checkout", headers=buyer, json={
        "lines": lines, "delivery_address": ADDRESS,
        "delivery_zone": "dhaka", "phone": phone})


def _accept_offer_order(client, ctx):
    """Buyer offers on the tomato listing; the farmer accepts — an order
    is created from the offer. Returns the order id."""
    offer = client.post("/api/v1/offers", headers=ctx["buyer"], json={
        "product_id": ctx["tomato"], "quantity": 100,
        "offered_price": 40, "message": "v7.22 test"}).json()
    r = client.patch(f"/api/v1/offers/{offer['id']}",
                     headers=ctx["farmer"], json={"status": "accepted"})
    assert r.status_code == 200, r.text
    return r.json()["order_id"]


def _accept_order(client, ctx, order_id):
    r = client.patch(f"/api/v1/orders/{order_id}/status",
                     headers=ctx["farmer"], json={"status": "accepted"})
    assert r.status_code == 200, r.text


def test_same_order_agrees_across_all_roles(client, db):
    """v7.21 defects 1+2: the same order must show the same product
    (name, farmer, district, price) to the buyer, the farmer, the
    assigned transporter, the admin, and /track — no view may resolve
    the product from anywhere but the order's own product."""
    ctx = _setup(client, db)
    offer_order = _accept_offer_order(client, ctx)
    r = _checkout(client, ctx["buyer"], [
        {"product_id": ctx["potato_f1"], "quantity": 2}])
    assert r.status_code == 200, r.text
    checkout_order = r.json()["order_ids"][0]
    _accept_order(client, ctx, checkout_order)
    # Assign the transporter to the checkout order (farmer assigns).
    r = client.patch(f"/api/v1/orders/{checkout_order}/assign",
                     headers=ctx["farmer"], json={"transporter_id": 4})
    assert r.status_code == 200, r.text

    def by_id(rows):
        return {o["id"]: o for o in rows}

    mine = {}
    for role in ("buyer", "farmer", "transporter", "admin"):
        r = client.get("/api/v1/orders/my", headers=ctx[role])
        assert r.status_code == 200, r.text
        mine[role] = by_id(r.json())
    # The offer order is টমেটো (100 kg @ 40) for buyer + farmer + admin;
    # the transporter is not a party to it, so it is absent there.
    assert mine["buyer"][offer_order]["product_name"] == "Tomato"
    assert mine["farmer"][offer_order]["product_name"] == "Tomato"
    assert mine["admin"][offer_order]["product_name"] == "Tomato"
    assert offer_order not in mine["transporter"]
    for role in ("buyer", "farmer", "admin"):
        row = mine[role][offer_order]
        assert row["quantity"] == 100 and row["unit_price"] == 40
    # The checkout order is আলু (2 kg @ 32) for every role including
    # the assigned transporter.
    for role in ("buyer", "farmer", "transporter", "admin"):
        row = mine[role][checkout_order]
        assert row["product_name"] == "Potato", role
        assert row["quantity"] == 2 and row["unit_price"] == 32, role
    # Detail endpoints agree with the lists.
    for oid, name in ((offer_order, "Tomato"), (checkout_order, "Potato")):
        for role in ("buyer", "farmer", "admin"):
            r = client.get(f"/api/v1/orders/{oid}", headers=ctx[role])
            assert r.status_code == 200, r.text
            assert r.json()["product_name"] == name, (oid, role)
    # The transporter's deliveries card agrees with the buyer detail.
    r = client.get(f"/api/v1/orders/{checkout_order}", headers=ctx["buyer"])
    assert r.status_code == 200, r.text
    detail = r.json()
    r = client.get("/api/v1/deliveries", headers=ctx["transporter"])
    assert r.status_code == 200, r.text
    d = {x["order_id"]: x for x in r.json()}
    assert d[checkout_order]["product_name"] == "Potato"
    assert d[checkout_order]["farmer_name"] == detail["farmer"]["name"]
    assert d[checkout_order]["buyer_name"] == detail["buyer"]["name"]
    assert d[checkout_order]["district"] == detail["farmer"]["district"]
    # /track agrees too.
    r = client.get("/api/v1/orders/track",
                   params={"order_id": checkout_order, "phone": BUYER_PHONE},
                   headers=ctx["buyer"])
    assert r.status_code == 200, r.text
    assert r.json()["product_name"] == "Potato"


def test_track_lookup_as_farmer_transporter_admin(client, db):
    """v7.21 defect 3: a signed-in party to the order (farmer, assigned
    transporter, admin) must succeed without the buyer's phone — the
    checkout phone belongs to the buyer, so their own (prefilled) phone
    used to 404. Guests still need id + the checkout phone."""
    ctx = _setup(client, db)
    r = _checkout(client, ctx["buyer"], [
        {"product_id": ctx["tomato"], "quantity": 1}])
    oid = r.json()["order_ids"][0]
    _accept_order(client, ctx, oid)
    client.patch(f"/api/v1/orders/{oid}/assign",
                 headers=ctx["farmer"], json={"transporter_id": 4})
    # Farmer with their OWN phone (not the buyer's) — was 404.
    r = client.get("/api/v1/orders/track",
                   params={"order_id": oid, "phone": FARMER_PHONE},
                   headers=ctx["farmer"])
    assert r.status_code == 200, r.text
    assert r.json()["product_name"] == "Tomato"
    # Assigned transporter with their OWN phone.
    r = client.get("/api/v1/orders/track",
                   params={"order_id": oid, "phone": TRANSPORTER_PHONE},
                   headers=ctx["transporter"])
    assert r.status_code == 200, r.text
    # Admin with NO phone at all.
    r = client.get("/api/v1/orders/track",
                   params={"order_id": oid}, headers=ctx["admin"])
    assert r.status_code == 200, r.text
    # A signed-in NON-party still needs the checkout phone.
    r = client.get("/api/v1/orders/track",
                   params={"order_id": oid, "phone": FARMER_PHONE},
                   headers=ctx["farmer2"])
    assert r.status_code == 404, r.text
    # Guests: checkout phone works, any other phone 404s, no phone 404s.
    r = client.get("/api/v1/orders/track",
                   params={"order_id": oid, "phone": BUYER_PHONE})
    assert r.status_code == 200, r.text
    r = client.get("/api/v1/orders/track",
                   params={"order_id": oid, "phone": FARMER_PHONE})
    assert r.status_code == 404, r.text
    r = client.get("/api/v1/orders/track", params={"order_id": oid})
    assert r.status_code == 404, r.text


def test_farmer_new_order_notification_names_order_number(client, db):
    """v7.21 D: the farmer's new-order notification must name the order
    number in Bangla (the #11 notification predated v7.21, so this was
    unproven live). Same for the buyer's placement notification."""
    ctx = _setup(client, db)
    r = _checkout(client, ctx["buyer"], [
        {"product_id": ctx["tomato"], "quantity": 1}])
    oid = r.json()["order_ids"][0]
    r = client.get("/api/v1/notifications", headers=ctx["farmer"])
    assert r.status_code == 200, r.text
    bodies = [n["message"] for n in r.json()]
    assert any(f"অর্ডার #{oid}" in (b or "") for b in bodies), bodies
    r = client.get("/api/v1/notifications", headers=ctx["buyer"])
    bodies = [n["message"] for n in r.json()]
    assert any(f"অর্ডার #{oid}" in (b or "") for b in bodies), bodies


def test_offer_accept_notification_names_order_number(client, db):
    """The buyer is told the offer was accepted — with the order number
    the notification is about (v7.21 D covered offers too)."""
    ctx = _setup(client, db)
    oid = _accept_offer_order(client, ctx)
    r = client.get("/api/v1/notifications", headers=ctx["buyer"])
    assert r.status_code == 200, r.text
    bodies = [n["message"] for n in r.json()]
    assert any(f"অর্ডার #{oid}" in (b or "") for b in bodies), bodies


def test_same_name_listings_stay_distinct(client, db):
    """v7.21 defect 4: two farmers listing আলু at different prices are
    two listings, not one product disagreeing with itself — the
    products list must return both, each with its own farmer/price/
    district, so homepage and marketplace (same endpoint) agree."""
    ctx = _setup(client, db)
    r = client.get("/api/v1/products", headers=ctx["buyer"])
    assert r.status_code == 200, r.text
    potatoes = [p for p in r.json() if p["name"] == "Potato"]
    assert len(potatoes) == 2, potatoes
    by_price = {p["price_per_unit"]: p for p in potatoes}
    assert by_price[32.0]["farmer_name"] == "User f22"
    assert by_price[32.0]["district"] == "Gazipur"
    assert by_price[40.0]["farmer_name"] == "User f22b"
    assert by_price[40.0]["district"] == "Bogura"


def test_heal_repairs_order_product_from_offer(client, db, monkeypatch):
    """v7.22 root cause: if an order's product_id ever disagrees with
    its accepted offer's product, the startup heal repairs it from the
    offer — the live views then become correct from the stored data
    alone, with no re-seed and no migration."""
    from app.main import _heal_order_product_identity

    ctx = _setup(client, db)
    oid = _accept_offer_order(client, ctx)
    # Corrupt the row the way a diverged live row would look: the order
    # says আলু while its accepted offer says টমেটো.
    order = db.query(models.Order).filter_by(id=oid).first()
    assert order.product_id == ctx["tomato"]
    order.product_id = ctx["potato_f1"]
    db.commit()
    r = client.get(f"/api/v1/orders/{oid}", headers=ctx["buyer"])
    assert r.json()["product_name"] == "Potato"  # diverged, as observed live
    # The heal is skipped under pytest by design — run it as startup does.
    monkeypatch.delenv("PYTEST_CURRENT_TEST", raising=False)
    _heal_order_product_identity()
    db.expire_all()
    order = db.query(models.Order).filter_by(id=oid).first()
    assert order.product_id == ctx["tomato"]
    r = client.get(f"/api/v1/orders/{oid}", headers=ctx["buyer"])
    assert r.json()["product_name"] == "Tomato"
    r = client.get(f"/api/v1/orders/{oid}", headers=ctx["farmer"])
    assert r.json()["product_name"] == "Tomato"


def test_order_anchored_thread_subject_is_its_own_order_product(client, db):
    """v7.21 defect 2 (threads): an order-anchored transporter thread's
    subject is the thread's OWN order's product — it must never carry
    another order's product name (the "বিষয় পেঁয়াজ" on a মরিচ thread)."""
    ctx = _setup(client, db)
    r = _checkout(client, ctx["buyer"], [
        {"product_id": ctx["tomato"], "quantity": 1}])
    oid = r.json()["order_ids"][0]
    _accept_order(client, ctx, oid)
    client.patch(f"/api/v1/orders/{oid}/assign",
                 headers=ctx["farmer"], json={"transporter_id": 4})
    # The buyer opens the transporter thread from the order.
    r = client.post("/api/v1/conversations", headers=ctx["buyer"], json={
        "other_user_id": 4, "order_id": oid})
    assert r.status_code == 200, r.text
    conv = r.json()
    assert conv["order_id"] == oid
    assert conv["order_product_name"] == "Tomato", conv
    assert conv["listing_name"] is None
    # The same thread listed in the inbox carries the same subject.
    r = client.get("/api/v1/conversations", headers=ctx["transporter"])
    assert r.status_code == 200, r.text
    listed = [c for c in r.json() if c["id"] == conv["id"]]
    assert len(listed) == 1
    assert listed[0]["order_product_name"] == "Tomato"
    # A listing (farmer↔buyer) thread has no order subject.
    r = client.post("/api/v1/conversations", headers=ctx["buyer"], json={
        "other_user_id": 1, "listing_id": ctx["tomato"]})
    assert r.status_code == 200, r.text
    assert r.json()["order_product_name"] is None
