"""v7.20 FINAL (Maruf, 5 Dec — "sob fix koro, final kore daw").

Regression tests for the two live failures the v7.19 SQA proved on
Maruf's tunnel, plus the reassign-consistency check:

- A (CRITICAL): every "message the farmer/buyer" button was dead —
  clicking navigated to /messages/{id} which showed "কথোপকথন পাওয়া
  যায়নি". Root cause: ThreadView resolved the thread from the inbox
  list, but list_mine hides empty threads (v7.19 ND-4), so a thread
  created by a MessageButton click could never be opened (chicken-and-
  egg: no message can be sent until the thread opens, the thread never
  opens until it has a message). The thread view now loads its own
  conversation via GET /conversations/{id}.
- B (D10): placing an order notified ONLY the farmer, so the buyer saw
  no notification for their own order (live order #10: newest buyer
  notification stayed 4 Dec). Placement now notifies the buyer too
  ("অর্ডার সফল হয়েছে"), in the same transaction as the order.
- E: reassigning a transporter-assigned delivery to a courier must
  notify the displaced transporter and drop the order from their list.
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


def _make_admin(db):
    u = models.User(email="admin@x.t", name="Admin", role="admin",
                    district="Dhaka", password_hash=hash_password("Passw0rd!"))
    db.add(u)
    db.commit()
    db.refresh(u)
    return {"Authorization": "Bearer " + create_access_token(u.id)}


def _add_product(client, headers, quantity=100, price=30, name="Tomato"):
    r = client.post("/api/v1/products", headers=headers,
                    json={"name": name, "quantity": quantity, "unit": "kg",
                          "price_per_unit": price, "district": "Gazipur"})
    assert r.status_code == 200, r.text
    pid = r.json()["id"]
    approve_product(pid)  # v7.31: API-created posts start pending; approve so buyers can use them
    return pid


def _place_order(client, buyer, pid, quantity=2):
    r = client.post("/api/v1/orders", headers=buyer,
                    json={"product_id": pid, "quantity": quantity,
                          "delivery_address": "House 12, Road 5, Mirpur-2, Dhaka",
                          "phone": "01710000002", "payment_method": "cod"})
    assert r.status_code == 200, r.text
    return r.json()["order_id"]


# --- A: empty thread opens via GET /conversations/{id} ----------------------

def test_empty_thread_opens_and_first_message_sends(client, db):
    f = register(client, "f@x.t", "farmer")
    b = register(client, "b@x.t", "buyer")
    pid = _add_product(client, f)
    # MessageButton flow: create-or-find the thread for a listing.
    r = client.post("/api/v1/conversations", headers=b,
                    json={"other_user_id": _uid(db, "f@x.t"), "listing_id": pid})
    assert r.status_code == 200, r.text
    cid = r.json()["id"]
    # v7.21 (SQA, 5 Dec — empty threads invisible in the list): v7.19 hid
    # empty threads, so a thread opened from a product page vanished from
    # the inbox until the first message was sent. The list now shows every
    # conversation, empty ones included (last_message None, rendered with
    # an explicit "no messages yet" line) — the thread is findable.
    mine = client.get("/api/v1/conversations", headers=b).json()
    assert [c["id"] for c in mine] == [cid]
    assert mine[0]["last_message"] is None
    # …and the thread itself opens (v7.20: used to 404 here in the UI
    # because ThreadView resolved the thread from the filtered list).
    r = client.get(f"/api/v1/conversations/{cid}", headers=b)
    assert r.status_code == 200, r.text
    assert r.json()["id"] == cid and r.json()["last_message"] is None
    # …and the first message can be sent in it.
    r = client.post(f"/api/v1/conversations/{cid}/messages", headers=b,
                    json={"body": "আসসালামু আলাইকুম, দাম জানতে চাই।"})
    assert r.status_code == 200, r.text
    # Now it appears in both inboxes, with a preview, and the farmer can
    # open it too.
    mine = client.get("/api/v1/conversations", headers=b).json()
    assert [c["id"] for c in mine] == [cid]
    assert mine[0]["last_message"]["body"].startswith("আসসালামু আলাইকুম")
    assert client.get(f"/api/v1/conversations/{cid}", headers=f).status_code == 200
    assert [c["id"] for c in client.get("/api/v1/conversations", headers=f).json()] == [cid]
    # The message notified the farmer, in Bangla.
    assert "নতুন মেসেজ" in _titles(db, "f@x.t")


def test_get_conversation_forbidden_and_missing(client, db):
    f = register(client, "f@x.t", "farmer")
    b = register(client, "b@x.t", "buyer")
    other = register(client, "o@x.t", "buyer")
    r = client.post("/api/v1/conversations", headers=b,
                    json={"other_user_id": _uid(db, "f@x.t")})
    cid = r.json()["id"]
    assert client.get(f"/api/v1/conversations/{cid}", headers=other).status_code == 403
    assert client.get("/api/v1/conversations/999999", headers=b).status_code == 404


# --- B: order placement notifies the buyer too ------------------------------

def test_order_placement_notifies_buyer_and_farmer(client, db):
    f = register(client, "f@x.t", "farmer")
    b = register(client, "b@x.t", "buyer")
    pid = _add_product(client, f)
    oid = _place_order(client, b, pid)
    farmer_titles = _titles(db, "f@x.t")
    buyer_titles = _titles(db, "b@x.t")
    assert "নতুন অর্ডার" in farmer_titles
    # v7.20: the buyer used to get NOTHING on placement (live order #10).
    assert "অর্ডার সফল হয়েছে" in buyer_titles
    buyer_msg = [n.message for n in _notifs(db, "b@x.t")
                 if n.title == "অর্ডার সফল হয়েছে"][0]
    assert f"অর্ডার #{oid}" in buyer_msg
    # No Latin template words in any fresh notification title.
    for t in farmer_titles + buyer_titles:
        assert not LATIN.search(t), t


def test_checkout_notifies_buyer_per_line(client, db):
    f = register(client, "f@x.t", "farmer")
    b = register(client, "b@x.t", "buyer")
    p1 = _add_product(client, f, name="Tomato")
    p2 = _add_product(client, f, name="Potato")
    r = client.post("/api/v1/orders/checkout", headers=b,
                    json={"lines": [{"product_id": p1, "quantity": 1},
                                    {"product_id": p2, "quantity": 2}],
                          "delivery_address": "House 12, Road 5, Mirpur-2, Dhaka",
                          "phone": "01710000002", "delivery_zone": "dhaka"})
    assert r.status_code == 200, r.text
    assert len(r.json()["order_ids"]) == 2
    assert _titles(db, "b@x.t").count("অর্ডার সফল হয়েছে") == 2
    assert _titles(db, "f@x.t").count("নতুন অর্ডার") == 2


# --- B/E: full fresh-event sweep + reassign consistency ---------------------

def test_fresh_event_notifications_all_bangla(client, db):
    f = register(client, "f@x.t", "farmer")
    b = register(client, "b@x.t", "buyer")
    t = register(client, "t@x.t", "transporter")
    a = _make_admin(db)
    pid = _add_product(client, f)
    oid = _place_order(client, b, pid)
    # Accept -> buyer hears it, in Bangla.
    assert client.patch(f"/api/v1/orders/{oid}/status", headers=f,
                        json={"status": "accepted"}).status_code == 200
    assert "অর্ডার আপডেট" in _titles(db, "b@x.t")
    # Assign transporter -> transporter hears it.
    r = client.patch(f"/api/v1/orders/{oid}/assign", headers=f,
                     json={"transporter_id": _uid(db, "t@x.t")})
    assert r.status_code == 200, r.text
    assert "ডেলিভারি নিয়োগ হয়েছে" in _titles(db, "t@x.t")
    assert client.get("/api/v1/deliveries", headers=t).json() != []
    # Reassign to a courier -> the displaced transporter is told, and the
    # order leaves their list (v7.19 defect 2, live order #5).
    pr = client.post("/api/v1/admin/delivery-partners", headers=a,
                     json={"name": "Steadfast Courier", "slug": "steadfast",
                           "website": "https://example.test/track",
                           "base_fee": 70, "is_active": True})
    assert pr.status_code == 200, pr.text
    r = client.patch(f"/api/v1/orders/{oid}/assign", headers=f,
                     json={"partner_id": pr.json()["id"], "tracking_id": "TRK-9"})
    assert r.status_code == 200, r.text
    assert "ডেলিভারি পুনঃনিয়োগ হয়েছে" in _titles(db, "t@x.t")
    assert client.get("/api/v1/deliveries", headers=t).json() == []
    # Walk the delivery to delivered -> buyer AND farmer hear it.
    for status in ("picked_up", "in_transit", "delivered"):
        r = client.patch(f"/api/v1/deliveries/{oid}", headers=a,
                         json={"delivery_status": status})
        assert r.status_code == 200, r.text
    assert _titles(db, "b@x.t").count("ডেলিভারি সম্পন্ন হয়েছে") == 1
    assert _titles(db, "f@x.t").count("ডেলিভারি সম্পন্ন হয়েছে") == 1
    # Offer -> farmer hears it; offer accepted -> buyer hears it.
    r = client.post("/api/v1/offers", headers=b,
                    json={"product_id": pid, "quantity": 1,
                          "offered_price": 25, "message": "নিয়মিত ক্রেতা"})
    assert r.status_code == 200, r.text
    assert "নতুন অফার" in _titles(db, "f@x.t")
    r = client.patch(f"/api/v1/offers/{r.json()['id']}", headers=f,
                     json={"status": "accepted"})
    assert r.status_code == 200, r.text
    assert "অফার গৃহীত হয়েছে" in _titles(db, "b@x.t")
    # Every fresh notification title is Bangla (no Latin template words).
    all_titles = []
    for email in ("b@x.t", "f@x.t", "t@x.t"):
        all_titles += _titles(db, email)
    assert all_titles, "no notifications were created at all"
    for title in all_titles:
        assert not LATIN.search(title), title
