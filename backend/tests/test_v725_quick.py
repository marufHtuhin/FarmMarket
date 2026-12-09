"""v7.25 — QUICK FIX before the mentor demo: nav full-bleed, transporter
notifications, duplicate threads, Bangla digits, data-sources text.

- B: the transporter delivery-assigned template must be Bangla (the live
  English row is a pre-v7.16 row — the template has been Bangla since
  v7.16 — but no test ever pinned it, so this test does).
- D: one thread per (farmer, buyer, PRODUCT): opening a thread from the
  product page, matches, offers or order detail for the same product
  must reuse the existing thread. The startup heal removes only empty
  duplicates, never a thread with messages.
- F: notification quantities use Bangla digits (1.0 -> "১", 1.5 -> "১.৫").
"""
import pytest

from app import models
from tests.conftest import approve_product, register

ADDRESS = "House 12, Road 5, Mirpur-2, Dhaka"
BUYER_PHONE = "01710000002"

ENGLISH_TITLES = {"New order", "Order updated", "Delivery assigned",
                  "Delivery completed", "New offer", "Offer accepted",
                  "New message"}


def _admin(client, db):
    register(client, "a25@x.t", "buyer")
    u = db.query(models.User).filter_by(email="a25@x.t").first()
    u.role = "admin"
    db.commit()
    r = client.post("/api/v1/auth/login", json={
        "email": "a25@x.t", "password": "Passw0rd!"})
    assert r.status_code == 200, r.text
    return {"Authorization": "Bearer " + r.json()["access_token"]}


def _setup(client, db):
    farmer = register(client, "f25@x.t", "farmer", district="Gazipur")
    buyer = register(client, "b25@x.t", "buyer")
    transporter = register(client, "t25@x.t", "transporter")
    admin = _admin(client, db)
    tomato = client.post("/api/v1/products", headers=farmer, json={
        "name": "Tomato", "quantity": 500, "unit": "kg",
        "price_per_unit": 38, "district": "Gazipur"}).json()["id"]
    approve_product(tomato)  # v7.31: API-created posts start pending; approve so buyers can use them
    potato = client.post("/api/v1/products", headers=farmer, json={
        "name": "Potato", "quantity": 1200, "unit": "kg",
        "price_per_unit": 32, "district": "Gazipur"}).json()["id"]
    approve_product(potato)  # v7.31: API-created posts start pending; approve so buyers can use them
    return {"farmer": farmer, "buyer": buyer, "transporter": transporter,
            "admin": admin, "tomato": tomato, "potato": potato}


def _notes(db, user_id):
    return (db.query(models.Notification).filter_by(user_id=user_id)
            .order_by(models.Notification.id).all())


def _checkout(client, buyer, lines, phone=BUYER_PHONE):
    return client.post("/api/v1/orders/checkout", headers=buyer, json={
        "lines": lines, "delivery_address": ADDRESS,
        "delivery_zone": "dhaka", "phone": phone})


def _accept_order(client, ctx, order_id):
    r = client.patch(f"/api/v1/orders/{order_id}/status",
                     headers=ctx["farmer"], json={"status": "accepted"})
    assert r.status_code == 200, r.text


def test_transporter_assignment_notification_is_bangla(client, db):
    """B: assigning a delivery notifies the transporter in Bangla, and no
    notification created by the whole order flow carries an English
    template title (the live English row is a pre-v7.16 row)."""
    ctx = _setup(client, db)
    r = _checkout(client, ctx["buyer"], [
        {"product_id": ctx["tomato"], "quantity": 1}])
    assert r.status_code == 200, r.text
    oid = r.json()["order_ids"][0]
    _accept_order(client, ctx, oid)
    r = client.patch(f"/api/v1/orders/{oid}/assign",
                     headers=ctx["farmer"], json={"transporter_id": 3})
    assert r.status_code == 200, r.text
    notes = _notes(db, 3)  # transporter is the 3rd registered user
    assert notes, "no transporter notification created"
    latest = notes[-1]
    assert latest.title == "ডেলিভারি নিয়োগ হয়েছে", latest.title
    assert f"অর্ডার #{oid}" in latest.message, latest.message
    assert "এর ডেলিভারি আপনাকে দেওয়া হয়েছে।" in latest.message, latest.message
    # Advance the delivery to delivered: those templates are Bangla too.
    for step in ("picked_up", "in_transit", "delivered"):
        r = client.patch(f"/api/v1/deliveries/{oid}", headers=ctx["transporter"],
                         json={"delivery_status": step})
        assert r.status_code == 200, r.text
    for n in db.query(models.Notification).all():
        assert n.title not in ENGLISH_TITLES, n.title


def test_notification_quantities_use_bangla_digits(client, db):
    """F: stored notification quantities are Bangla digits — 1.0 reads
    "১ কেজি", 1.5 reads "১.৫ কেজি", never Latin "1.0"/"1.5"."""
    ctx = _setup(client, db)
    r = client.post("/api/v1/orders", headers=ctx["buyer"], json={
        "product_id": ctx["tomato"], "quantity": 1.0,
        "delivery_address": ADDRESS})
    assert r.status_code == 200, r.text
    farmer_notes = _notes(db, 1)
    assert farmer_notes[-1].message.startswith("অর্ডার #"), farmer_notes[-1].message
    assert "১ কেজি টমেটো" in farmer_notes[-1].message or "১ কেজি Tomato" in farmer_notes[-1].message, farmer_notes[-1].message
    assert "1.0" not in farmer_notes[-1].message, farmer_notes[-1].message
    buyer_notes = _notes(db, 2)
    assert "1.0" not in buyer_notes[-1].message, buyer_notes[-1].message
    # Checkout path with a fractional quantity.
    r = _checkout(client, ctx["buyer"], [
        {"product_id": ctx["tomato"], "quantity": 1.5}])
    assert r.status_code == 200, r.text
    assert "১.৫ কেজি" in _notes(db, 1)[-1].message, _notes(db, 1)[-1].message
    # Offer path.
    r = client.post("/api/v1/offers", headers=ctx["buyer"], json={
        "product_id": ctx["tomato"], "quantity": 2.5,
        "offered_price": 40, "message": "v7.25 test"})
    assert r.status_code == 200, r.text
    assert "২.৫ কেজি" in _notes(db, 1)[-1].message, _notes(db, 1)[-1].message
    assert "2.5" not in _notes(db, 1)[-1].message


def test_thread_dedupes_by_product_across_entry_points(client, db):
    """D: the same farmer+buyer+product reuses one thread whatever entry
    point opened it — product page, matches, offers, order detail.
    A different product is still a separate thread."""
    ctx = _setup(client, db)
    # Product page / matches: listing only.
    r = client.post("/api/v1/conversations", headers=ctx["buyer"], json={
        "other_user_id": 1, "listing_id": ctx["tomato"]})
    assert r.status_code == 200, r.text
    conv_a = r.json()["id"]
    # Offers page: same product + an offer id.
    offer = client.post("/api/v1/offers", headers=ctx["buyer"], json={
        "product_id": ctx["tomato"], "quantity": 10,
        "offered_price": 40, "message": "v7.25 test"}).json()
    r = client.post("/api/v1/conversations", headers=ctx["buyer"], json={
        "other_user_id": 1, "listing_id": ctx["tomato"],
        "offer_id": offer["id"]})
    assert r.status_code == 200, r.text
    assert r.json()["id"] == conv_a, r.json()
    # Order detail: same product, offer id from the order path.
    r = client.post("/api/v1/conversations", headers=ctx["buyer"], json={
        "other_user_id": 1, "listing_id": ctx["tomato"],
        "offer_id": offer["id"]})
    assert r.json()["id"] == conv_a
    # The farmer opening the same product reuses the thread too.
    r = client.post("/api/v1/conversations", headers=ctx["farmer"], json={
        "other_user_id": 2, "listing_id": ctx["tomato"]})
    assert r.json()["id"] == conv_a
    # A different product is a separate thread.
    r = client.post("/api/v1/conversations", headers=ctx["buyer"], json={
        "other_user_id": 1, "listing_id": ctx["potato"]})
    assert r.status_code == 200, r.text
    assert r.json()["id"] != conv_a
    # The inbox lists exactly one tomato thread.
    r = client.get("/api/v1/conversations", headers=ctx["buyer"])
    tomato_threads = [c for c in r.json() if c["listing_name"] == "Tomato"]
    assert len(tomato_threads) == 1, tomato_threads


def test_transporter_thread_dedupes_by_order(client, db):
    """D: an order-anchored transporter thread is reused on repeat opens."""
    ctx = _setup(client, db)
    r = _checkout(client, ctx["buyer"], [
        {"product_id": ctx["tomato"], "quantity": 1}])
    oid = r.json()["order_ids"][0]
    _accept_order(client, ctx, oid)
    client.patch(f"/api/v1/orders/{oid}/assign",
                 headers=ctx["farmer"], json={"transporter_id": 3})
    r = client.post("/api/v1/conversations", headers=ctx["buyer"], json={
        "other_user_id": 3, "order_id": oid})
    assert r.status_code == 200, r.text
    conv_a = r.json()["id"]
    r = client.post("/api/v1/conversations", headers=ctx["transporter"], json={
        "other_user_id": 2, "order_id": oid})
    assert r.json()["id"] == conv_a


def test_heal_removes_empty_duplicate_threads(client, db, monkeypatch):
    """D: the startup heal removes ONLY empty duplicates — same pair +
    product as another thread, zero messages — keeping the thread that
    has messages, and leaving a unique thread (other product) alone."""
    from app.main import _heal_duplicate_threads

    ctx = _setup(client, db)
    r = client.post("/api/v1/conversations", headers=ctx["buyer"], json={
        "other_user_id": 1, "listing_id": ctx["tomato"]})
    conv_a = r.json()["id"]
    r = client.post(f"/api/v1/conversations/{conv_a}/messages",
                    headers=ctx["buyer"], json={"body": "hello"})
    assert r.status_code == 200, r.text
    # Duplicates as the old tuple-keyed lookup created them: same pair +
    # product, one bare and one via an offer — inserted directly because
    # create_or_find now dedupes.
    offer = client.post("/api/v1/offers", headers=ctx["buyer"], json={
        "product_id": ctx["tomato"], "quantity": 10,
        "offered_price": 40, "message": "v7.25 test"}).json()
    dup_bare = models.ChatConversation(farmer_id=1, buyer_id=2,
                                       listing_id=ctx["tomato"])
    dup_offer = models.ChatConversation(farmer_id=1, buyer_id=2,
                                        listing_id=ctx["tomato"],
                                        offer_id=offer["id"])
    unique_potato = models.ChatConversation(farmer_id=1, buyer_id=2,
                                            listing_id=ctx["potato"])
    db.add_all([dup_bare, dup_offer, unique_potato])
    db.commit()
    # Capture ids now: the heal deletes rows in its own session, so the
    # test session's objects for deleted rows raise ObjectDeletedError
    # once expired — never touch them after the heal runs.
    dup_bare_id, dup_offer_id, unique_potato_id = (
        dup_bare.id, dup_offer.id, unique_potato.id)
    # The heal is skipped under pytest by design — run it as startup does.
    monkeypatch.delenv("PYTEST_CURRENT_TEST", raising=False)
    _heal_duplicate_threads()
    db.expire_all()
    remaining = (db.query(models.ChatConversation)
                 .filter_by(farmer_id=1, buyer_id=2).all())
    remaining_ids = {c.id for c in remaining}
    assert conv_a in remaining_ids  # the messaged thread survives
    assert unique_potato_id in remaining_ids  # unique product survives
    assert dup_bare_id not in remaining_ids
    assert dup_offer_id not in remaining_ids
    msgs = (db.query(models.ChatMessage)
            .filter_by(conversation_id=conv_a).all())
    assert len(msgs) == 1 and msgs[0].body == "hello"
    # The inbox shows exactly one tomato thread.
    r = client.get("/api/v1/conversations", headers=ctx["buyer"])
    assert len([c for c in r.json() if c["listing_name"] == "Tomato"]) == 1


def test_heal_keeps_earliest_when_all_empty(client, db, monkeypatch):
    """D: if none of a duplicate set has messages, the heal keeps the
    earliest thread and removes the rest — never all of them."""
    from app.main import _heal_duplicate_threads

    ctx = _setup(client, db)
    first = models.ChatConversation(farmer_id=1, buyer_id=2,
                                    listing_id=ctx["tomato"])
    second = models.ChatConversation(farmer_id=1, buyer_id=2,
                                     listing_id=ctx["tomato"])
    db.add_all([first, second])
    db.commit()
    first_id = first.id  # same ObjectDeletedError guard as above
    monkeypatch.delenv("PYTEST_CURRENT_TEST", raising=False)
    _heal_duplicate_threads()
    db.expire_all()
    remaining = (db.query(models.ChatConversation)
                 .filter_by(farmer_id=1, buyer_id=2).all())
    assert [c.id for c in remaining] == [first_id]
