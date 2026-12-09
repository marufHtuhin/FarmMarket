"""v7.19 SQA pins: displaced-transporter notification on re-assignment
(new defect 2) and the full fresh-event notification sweep (D10/ND-3):
every notification a fresh event creates must be Bangla.

Each test runs against the throwaway SQLite DB from conftest.
"""
from conftest import approve_product, register
from app import models
from app.services.rate_limit import reset_message_limiter


def _user_id(db, email):
    return db.query(models.User).filter_by(email=email).first().id


def _make_admin(db):
    from app.security import create_access_token, hash_password
    u = models.User(email="admin@x.t", name="Admin", role="admin",
                    district="Dhaka", password_hash=hash_password("Passw0rd!"))
    db.add(u)
    db.commit()
    db.refresh(u)
    return {"Authorization": "Bearer " + create_access_token(u.id)}


def _accepted_order(client, farmer_headers, buyer_headers):
    r = client.post("/api/v1/products", headers=farmer_headers,
                    json={"name": "Tomato", "quantity": 100, "unit": "kg",
                          "price_per_unit": 30, "district": "Gazipur"})
    assert r.status_code == 200, r.text
    pid = r.json()["id"]
    approve_product(pid)  # v7.31: API-created posts start pending; approve so the buyer can order it
    r = client.post("/api/v1/orders", headers=buyer_headers,
                    json={"product_id": pid, "quantity": 10,
                          "delivery_address": "House 12, Road 5, Mirpur-2, Dhaka"})
    assert r.status_code == 200, r.text
    oid = r.json()["order_id"]
    assert client.patch(f"/api/v1/orders/{oid}/status", headers=farmer_headers,
                        json={"status": "accepted"}).status_code == 200
    return oid


def _make_partner(client, admin):
    r = client.post("/api/v1/admin/delivery-partners", headers=admin,
                    json={"name": "Steadfast Courier", "slug": "steadfast",
                          "website": "https://steadfast.com.bd", "coverage": "সারাদেশ",
                          "cod_supported": True, "is_active": True})
    assert r.status_code == 200, r.text
    return r.json()


def _notes(db, user_id):
    return db.query(models.Notification).filter_by(user_id=user_id).all()


def test_reassign_transporter_to_courier_notifies_displaced_transporter(client, db):
    # Live order #5: transporter-assigned, then re-assigned to Steadfast —
    # the transporter kept a stale "assigned to you" notification while
    # the delivery vanished from their list. The displaced transporter
    # must now hear that the delivery moved on.
    admin = _make_admin(db)
    f = register(client, "f@x.t", "farmer")
    b = register(client, "b@x.t", "buyer")
    t = register(client, "t@x.t", "transporter")
    tid = _user_id(db, "t@x.t")
    p = _make_partner(client, admin)
    oid = _accepted_order(client, f, b)
    assert client.patch(f"/api/v1/orders/{oid}/assign", headers=f,
                        json={"transporter_id": tid}).status_code == 200
    assert len(_notes(db, tid)) == 1
    assert _notes(db, tid)[0].title == "ডেলিভারি নিয়োগ হয়েছে"
    # Re-assign to the courier while still "assigned" (allowed).
    assert client.patch(f"/api/v1/orders/{oid}/assign", headers=f,
                        json={"partner_id": p["id"], "tracking_id": "SF1"}).status_code == 200
    detail = client.get(f"/api/v1/orders/{oid}", headers=f).json()
    assert detail["transporter"] is None
    assert detail["delivery_partner"]["slug"] == "steadfast"
    notes = _notes(db, tid)
    assert len(notes) == 2
    assert notes[1].title == "ডেলিভারি পুনঃনিয়োগ হয়েছে"
    assert "কুরিয়ার" in notes[1].message


def test_reassign_transporter_to_transporter_notifies_displaced(client, db):
    f = register(client, "f@x.t", "farmer")
    b = register(client, "b@x.t", "buyer")
    t1 = register(client, "t1@x.t", "transporter")
    t2 = register(client, "t2@x.t", "transporter")
    t1id = _user_id(db, "t1@x.t")
    t2id = _user_id(db, "t2@x.t")
    oid = _accepted_order(client, f, b)
    assert client.patch(f"/api/v1/orders/{oid}/assign", headers=f,
                        json={"transporter_id": t1id}).status_code == 200
    assert client.patch(f"/api/v1/orders/{oid}/assign", headers=f,
                        json={"transporter_id": t2id}).status_code == 200
    assert len(_notes(db, t1id)) == 2
    assert _notes(db, t1id)[1].title == "ডেলিভারি পুনঃনিয়োগ হয়েছে"
    assert "ট্রান্সপোর্টার" in _notes(db, t1id)[1].message
    assert len(_notes(db, t2id)) == 1
    assert _notes(db, t2id)[0].title == "ডেলিভারি নিয়োগ হয়েছে"


def test_fresh_event_notifications_all_bangla(client, db):
    # D10/ND-3: every notification a fresh event creates must be Bangla.
    # Old stored rows stay English (data) — this pins the code paths.
    reset_message_limiter()
    admin = _make_admin(db)
    f = register(client, "f@x.t", "farmer")
    b = register(client, "b@x.t", "buyer")
    t = register(client, "t@x.t", "transporter")
    fid = _user_id(db, "f@x.t")
    bid = _user_id(db, "b@x.t")
    tid = _user_id(db, "t@x.t")
    p = _make_partner(client, admin)

    # 1. Buyer places an order -> farmer notified.
    r = client.post("/api/v1/products", headers=f,
                    json={"name": "Tomato", "quantity": 100, "unit": "kg",
                          "price_per_unit": 30, "district": "Gazipur"})
    pid = r.json()["id"]
    approve_product(pid)  # v7.31: API-created posts start pending; approve so the buyer can order it
    r = client.post("/api/v1/orders", headers=b,
                    json={"product_id": pid, "quantity": 10,
                          "delivery_address": "House 12, Road 5, Mirpur-2, Dhaka"})
    oid = r.json()["order_id"]
    assert _notes(db, fid)[-1].title == "নতুন অর্ডার"

    # 2. Farmer accepts -> buyer notified (Bangla status word).
    assert client.patch(f"/api/v1/orders/{oid}/status", headers=f,
                        json={"status": "accepted"}).status_code == 200
    assert _notes(db, bid)[-1].title == "অর্ডার আপডেট"
    assert "গৃহীত হয়েছে" in _notes(db, bid)[-1].message

    # 3. Farmer assigns transporter -> transporter notified.
    assert client.patch(f"/api/v1/orders/{oid}/assign", headers=f,
                        json={"transporter_id": tid}).status_code == 200
    assert _notes(db, tid)[-1].title == "ডেলিভারি নিয়োগ হয়েছে"

    # 4. Transporter advances to picked_up, in_transit, delivered ->
    #    buyer + farmer notified in Bangla on delivery.
    for st in ("picked_up", "in_transit", "delivered"):
        assert client.patch(f"/api/v1/deliveries/{oid}", headers=t,
                            json={"delivery_status": st}).status_code == 200, st
    assert _notes(db, bid)[-1].title == "ডেলিভারি সম্পন্ন হয়েছে"
    assert _notes(db, fid)[-1].title == "ডেলিভারি সম্পন্ন হয়েছে"

    # 5. Buyer makes an offer -> farmer notified; farmer accepts ->
    #    buyer notified.
    r = client.post("/api/v1/offers", headers=b,
                    json={"product_id": pid, "quantity": 5, "offered_price": 25,
                          "message": "test offer"})
    assert r.status_code == 200, r.text
    offer_id = r.json()["id"]
    assert _notes(db, fid)[-1].title == "নতুন অফার"
    assert client.patch(f"/api/v1/offers/{offer_id}", headers=f,
                        json={"status": "accepted"}).status_code == 200
    assert _notes(db, bid)[-1].title == "অফার গৃহীত হয়েছে"

    # 6. Buyer messages the farmer -> farmer notified in Bangla.
    r = client.post("/api/v1/conversations", headers=b,
                    json={"other_user_id": fid, "listing_id": pid})
    cid = r.json()["id"]
    assert client.post(f"/api/v1/conversations/{cid}/messages", headers=b,
                       json={"body": "hello"}).status_code == 200
    assert _notes(db, fid)[-1].title == "নতুন মেসেজ"

    # No notification created by any of these events may carry an
    # English template title.
    english_titles = {"New order", "Order updated", "Delivery assigned",
                      "Delivery completed", "New offer", "Offer accepted",
                      "New message"}
    for n in db.query(models.Notification).all():
        assert n.title not in english_titles, n.title
