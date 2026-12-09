"""v7.21 FINAL (Maruf, 5 Dec — "proof koro then ja ja problem ache fix
kore final koro, etai jeno final fix hoi").

Regression tests for the v7.20 SQA findings + live-proof findings:

- A: empty threads invisible in /messages — v7.19 hid threads with no
  messages, so a thread opened from a product page vanished from the
  inbox until the first message was sent. The list now shows every
  conversation (empty ones with last_message None); sending the first
  message updates the preview.
- B: transporter had NO messaging access at all (nav + route + API all
  farmer/buyer-only). A transporter can now message the buyer/farmer of
  a delivery assigned to them (order-anchored thread), and the buyer /
  farmer can message the transporter of their order. Any other scope
  is 403.
- C: order detail total — the detail page showed সর্বমোট ৳৩৮ (items
  only) while checkout agreed ৳১০৮ (items + delivery fee). The payable
  total (items + recorded fee) is asserted here at the API level; the
  UI renders it (see sqa-v721.test.tsx).
- D: farmer new-order notification carried no order number (live proof,
  5 Dec) — it now names the order; offer notifications name their
  offer / created order too.
"""
import re

from tests.conftest import approve_product, register
from app import models
from app.security import create_access_token, hash_password

LATIN = re.compile(r"[A-Za-z]")


def _uid(db, email):
    return db.query(models.User).filter_by(email=email).first().id


def _notifs(db, email):
    return (db.query(models.Notification)
            .filter_by(user_id=_uid(db, email))
            .order_by(models.Notification.id).all())


def _titles(db, email):
    return [n.title for n in _notifs(db, email)]


def _add_product(client, headers, quantity=100, price=38, name="টমেটো"):
    r = client.post("/api/v1/products", headers=headers,
                    json={"name": name, "quantity": quantity, "unit": "kg",
                          "price_per_unit": price, "district": "Gazipur"})
    assert r.status_code == 200, r.text
    pid = r.json()["id"]
    approve_product(pid)  # v7.31: API-created posts start pending; approve so buyers can use them
    return pid


def _place_order(client, buyer, pid, quantity=1):
    r = client.post("/api/v1/orders", headers=buyer,
                    json={"product_id": pid, "quantity": quantity,
                          "delivery_address": "House 12, Road 5, Mirpur-2, Dhaka",
                          "phone": "01710000002", "payment_method": "cod"})
    assert r.status_code == 200, r.text
    return r.json()["order_id"]


def _checkout(client, buyer, pid, quantity=1, zone="dhaka"):
    r = client.post("/api/v1/orders/checkout", headers=buyer,
                    json={"lines": [{"product_id": pid, "quantity": quantity}],
                          "delivery_address": "House 12, Road 5, Mirpur-2, Dhaka",
                          "delivery_zone": zone, "phone": "01710000002"})
    assert r.status_code == 200, r.text
    return r.json()


def _assigned_order(client, db):
    """Farmer + buyer + transporter + an accepted order assigned to the
    transporter. Returns (farmer, buyer, transporter, order_id)."""
    f = register(client, "f@x.t", "farmer")
    b = register(client, "b@x.t", "buyer")
    t = register(client, "t@x.t", "transporter")
    pid = _add_product(client, f)
    oid = _place_order(client, b, pid)
    assert client.patch(f"/api/v1/orders/{oid}/status", headers=f,
                        json={"status": "accepted"}).status_code == 200
    r = client.patch(f"/api/v1/orders/{oid}/assign", headers=f,
                     json={"transporter_id": _uid(db, "t@x.t")})
    assert r.status_code == 200, r.text
    return f, b, t, oid


# --- A: empty threads are listed -------------------------------------------

def test_empty_thread_listed_then_preview_updates(client, db):
    f = register(client, "f@x.t", "farmer")
    b = register(client, "b@x.t", "buyer")
    pid = _add_product(client, f)
    r = client.post("/api/v1/conversations", headers=b,
                    json={"other_user_id": _uid(db, "f@x.t"), "listing_id": pid})
    assert r.status_code == 200, r.text
    cid = r.json()["id"]
    # Listed immediately, with no preview — the thread is findable.
    mine = client.get("/api/v1/conversations", headers=b).json()
    assert [c["id"] for c in mine] == [cid]
    assert mine[0]["last_message"] is None
    # Navigating away and back changes nothing: it is still listed.
    mine = client.get("/api/v1/conversations", headers=b).json()
    assert [c["id"] for c in mine] == [cid]
    # The first message updates the preview.
    r = client.post(f"/api/v1/conversations/{cid}/messages", headers=b,
                    json={"body": "আসসালামু আলাইকুম, দাম জানতে চাই।"})
    assert r.status_code == 200, r.text
    mine = client.get("/api/v1/conversations", headers=b).json()
    assert mine[0]["last_message"]["body"].startswith("আসসালামু আলাইকুম")


# --- B: transporter messaging ----------------------------------------------

def test_transporter_messages_buyer_and_farmer_of_assigned_order(client, db):
    f, b, t, oid = _assigned_order(client, db)
    tid, bid, fid = _uid(db, "t@x.t"), _uid(db, "b@x.t"), _uid(db, "f@x.t")
    # Transporter -> buyer.
    r = client.post("/api/v1/conversations", headers=t,
                    json={"other_user_id": bid, "order_id": oid})
    assert r.status_code == 200, r.text
    cid_buyer = r.json()["id"]
    assert r.json()["transporter_id"] == tid
    assert r.json()["order_id"] == oid
    # Same thread again (create-or-find) — no duplicate.
    r = client.post("/api/v1/conversations", headers=t,
                    json={"other_user_id": bid, "order_id": oid})
    assert r.json()["id"] == cid_buyer
    # Transporter -> farmer.
    r = client.post("/api/v1/conversations", headers=t,
                    json={"other_user_id": fid, "order_id": oid})
    assert r.status_code == 200, r.text
    cid_farmer = r.json()["id"]
    assert cid_farmer != cid_buyer
    # Send in both; the other side sees them, with a Bangla notification.
    for cid, headers, peer in ((cid_buyer, b, "b@x.t"), (cid_farmer, f, "f@x.t")):
        r = client.post(f"/api/v1/conversations/{cid}/messages", headers=t,
                        json={"body": "আসসালামু আলাইকুম, কাল সকালে পৌঁছে দেব।"})
        assert r.status_code == 200, r.text
        mine = client.get("/api/v1/conversations", headers=headers).json()
        assert [c["id"] for c in mine] == [cid]
        assert mine[0]["last_message"]["body"].startswith("আসসালামু আলাইকুম")
        assert "নতুন মেসেজ" in _titles(db, peer)
    # The transporter sees both threads in their own inbox.
    mine = client.get("/api/v1/conversations", headers=t).json()
    assert {c["id"] for c in mine} == {cid_buyer, cid_farmer}
    # The buyer can also open the transporter thread (other direction).
    r = client.post("/api/v1/conversations", headers=b,
                    json={"other_user_id": tid, "order_id": oid})
    assert r.status_code == 200, r.text
    assert r.json()["id"] == cid_buyer


def test_transporter_messaging_scope_is_enforced(client, db):
    f, b, t, oid = _assigned_order(client, db)
    other_buyer = register(client, "o@x.t", "buyer")
    other_transporter = register(client, "u@x.t", "transporter")
    tid, bid = _uid(db, "t@x.t"), _uid(db, "b@x.t")
    # No order_id at all.
    r = client.post("/api/v1/conversations", headers=t,
                    json={"other_user_id": bid})
    assert r.status_code == 400, r.text
    # The order belongs to someone else's transporter.
    r = client.post("/api/v1/conversations", headers=other_transporter,
                    json={"other_user_id": bid, "order_id": oid})
    assert r.status_code == 403, r.text
    # The peer is not the buyer/farmer of this order.
    r = client.post("/api/v1/conversations", headers=t,
                    json={"other_user_id": _uid(db, "o@x.t"), "order_id": oid})
    assert r.status_code == 403, r.text
    # A buyer cannot message a transporter that is not theirs.
    r = client.post("/api/v1/conversations", headers=b,
                    json={"other_user_id": _uid(db, "u@x.t"), "order_id": oid})
    assert r.status_code == 403, r.text
    # A transporter cannot open a farmer↔buyer thread they are not in.
    r = client.post("/api/v1/conversations", headers=b,
                    json={"other_user_id": _uid(db, "f@x.t")})
    cid = r.json()["id"]
    assert client.get(f"/api/v1/conversations/{cid}", headers=t).status_code == 403
    assert client.post(f"/api/v1/conversations/{cid}/messages", headers=t,
                       json={"body": "hi"}).status_code == 403
    # A transporter thread with a listing/offer scope is rejected.
    r = client.post("/api/v1/conversations", headers=t,
                    json={"other_user_id": bid, "order_id": oid, "listing_id": 1})
    assert r.status_code == 400, r.text


# --- C: payable total includes the recorded delivery fee --------------------

def test_checkout_total_matches_order_detail_total(client, db):
    f = register(client, "f@x.t", "farmer")
    b = register(client, "b@x.t", "buyer")
    pid = _add_product(client, f, price=38)
    res = _checkout(client, b, pid, quantity=1, zone="dhaka")
    # 1 kg টমেটো ৳38 + Dhaka fee ৳70 = ৳108 agreed at checkout.
    assert res["subtotal"] == 38
    assert res["delivery_fee"] == 70
    assert res["total"] == 108
    oid = res["order_ids"][0]
    mine = client.get("/api/v1/orders/my", headers=b).json()
    row = next(o for o in mine if o["id"] == oid)
    assert row["total_amount"] == 38
    assert row["delivery_fee"] == 70
    # The payable total the detail page must show.
    assert row["total_amount"] + (row["delivery_fee"] or 0) == res["total"]
    detail = client.get(f"/api/v1/orders/{oid}", headers=b).json()
    assert detail["total_amount"] + (detail["delivery_fee"] or 0) == 108


# --- C (dashboard): buyer "total spent" must include the delivery fee ----

def test_buyer_total_spent_includes_delivery_fee(client, db):
    # v7.21 (live proof, 5 Dec): the buyer PAYS items + fee, so the
    # dashboard "মোট ব্যয়" must count both — the old sum(total_amount)
    # said ৳76 for two ৳38 orders when the buyer actually paid ৳76 +
    # fees. Farmer total_sales stays items-only (the fee goes to the
    # delivery side, not the farmer).
    f = register(client, "f@x.t", "farmer")
    b = register(client, "b@x.t", "buyer")
    pid = _add_product(client, f, price=38)
    res = _checkout(client, b, pid, quantity=1, zone="dhaka")
    assert res["total"] == 108
    dash = client.get("/api/v1/dashboard", headers=b).json()
    assert dash["total_spent"] == 108
    # The farmer's sales for the same order are items-only — but only
    # once the order is accepted (pending orders don't count as sales).
    oid = res["order_ids"][0]
    assert client.patch(f"/api/v1/orders/{oid}/status", headers=f,
                        json={"status": "accepted"}).status_code == 200
    dash_f = client.get("/api/v1/dashboard", headers=f).json()
    assert dash_f["total_sales"] == 38


# --- D: notification bodies name their order / offer ------------------------

def test_farmer_new_order_notification_names_the_order(client, db):
    f = register(client, "f@x.t", "farmer")
    b = register(client, "b@x.t", "buyer")
    pid = _add_product(client, f)
    oid = _place_order(client, b, pid)
    msgs = [n.message for n in _notifs(db, "f@x.t") if n.title == "নতুন অর্ডার"]
    assert len(msgs) == 1
    assert f"অর্ডার #{oid}" in msgs[0]
    # Checkout path: one farmer notification per line, each named.
    res = _checkout(client, b, pid, quantity=1)
    oid2 = res["order_ids"][0]
    msgs = [n.message for n in _notifs(db, "f@x.t") if n.title == "নতুন অর্ডার"]
    assert any(f"অর্ডার #{oid2}" in m for m in msgs)


def test_offer_notifications_name_offer_and_order(client, db):
    f = register(client, "f@x.t", "farmer")
    b = register(client, "b@x.t", "buyer")
    pid = _add_product(client, f)
    r = client.post("/api/v1/offers", headers=b,
                    json={"product_id": pid, "quantity": 1,
                          "offered_price": 25, "message": "নিয়মিত ক্রেতা"})
    assert r.status_code == 200, r.text
    offer_id = r.json()["id"]
    msgs = [n.message for n in _notifs(db, "f@x.t") if n.title == "নতুন অফার"]
    assert len(msgs) == 1
    assert f"অফার #{offer_id}" in msgs[0]
    r = client.patch(f"/api/v1/offers/{offer_id}", headers=f,
                     json={"status": "accepted"})
    assert r.status_code == 200, r.text
    order_id = r.json()["order_id"]
    msgs = [n.message for n in _notifs(db, "b@x.t")
            if n.title == "অফার গৃহীত হয়েছে"]
    assert len(msgs) == 1
    assert f"অফার #{offer_id}" in msgs[0]
    assert f"অর্ডার #{order_id}" in msgs[0]
    # Reject path names the offer too.
    r = client.post("/api/v1/offers", headers=b,
                    json={"product_id": pid, "quantity": 1,
                          "offered_price": 20, "message": "আরেকটা"})
    offer2 = r.json()["id"]
    r = client.patch(f"/api/v1/offers/{offer2}", headers=f,
                     json={"status": "rejected"})
    assert r.status_code == 200, r.text
    msgs = [n.message for n in _notifs(db, "b@x.t")
            if "প্রত্যাখ্যাত" in n.title]
    assert len(msgs) == 1
    assert f"অফার #{offer2}" in msgs[0]
