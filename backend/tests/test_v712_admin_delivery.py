"""v7.12 (Maruf, 4 Dec): admin delivery-status updates + farmer/admin
cannot order.

- An admin may advance delivery status by hand (interim manual step
  until courier APIs arrive): the same state machine as the
  transporter, but for ANY order — including courier-assigned ones,
  which have no transporter and used to stall at "assigned".
- POST /orders and POST /orders/checkout already require role=buyer,
  so a farmer or admin gets 403. These tests pin that down.
- A farmer ACCEPTING a buyer's offer still creates an order (the
  farmer is the seller there, not the buyer) — that path must keep
  working.
"""
from tests.conftest import approve_product, register
from app import models
from app.security import create_access_token, hash_password


def _make_admin(db):
    """Admins cannot self-register (public signup is farmer/buyer/
    transporter only), so tests seed one directly in the DB."""
    u = models.User(email="admin@x.t", name="Admin", role="admin",
                    district="Dhaka", password_hash=hash_password("Passw0rd!"))
    db.add(u)
    db.commit()
    db.refresh(u)
    return {"Authorization": "Bearer " + create_access_token(u.id)}


def _add_product(client, headers, quantity=100, price=30):
    r = client.post("/api/v1/products", headers=headers,
                    json={"name": "Tomato", "quantity": quantity, "unit": "kg",
                          "price_per_unit": price, "district": "Gazipur"})
    assert r.status_code == 200, r.text
    pid = r.json()["id"]
    approve_product(pid)  # v7.31: API-created posts start pending; approve so buyers can use them
    return pid


def _accepted_order(client, farmer, buyer):
    pid = _add_product(client, farmer)
    oid = client.post("/api/v1/orders", headers=buyer,
                      json={"product_id": pid, "quantity": 10,
                            "delivery_address": "House 12, Road 5, Mirpur-2, Dhaka"}).json()["order_id"]
    assert client.patch(f"/api/v1/orders/{oid}/status", headers=farmer,
                        json={"status": "accepted"}).status_code == 200
    return oid


def _make_partner(client, admin, name="Steadfast Courier", slug="steadfast"):
    r = client.post("/api/v1/admin/delivery-partners", headers=admin,
                    json={"name": name, "slug": slug, "website": "https://example.test/track",
                          "base_fee": 70, "is_active": True})
    assert r.status_code == 200, r.text
    return r.json()["id"]


def test_admin_advances_courier_assigned_order(client, db):
    f = register(client, "f@x.t", "farmer")
    b = register(client, "b@x.t", "buyer")
    a = _make_admin(db)
    pid = _make_partner(client, a)
    oid = _accepted_order(client, f, b)
    # Courier assignment: no transporter, tracking id recorded.
    r = client.patch(f"/api/v1/orders/{oid}/assign", headers=a,
                     json={"partner_id": pid, "tracking_id": "TRK-1"})
    assert r.status_code == 200 and r.json()["delivery_status"] == "assigned", r.text
    # The admin walks the same state machine as a transporter would.
    for status in ("picked_up", "in_transit"):
        r = client.patch(f"/api/v1/deliveries/{oid}", headers=a,
                         json={"delivery_status": status})
        assert r.status_code == 200 and r.json()["delivery_status"] == status, r.text
    r = client.patch(f"/api/v1/deliveries/{oid}", headers=a,
                     json={"delivery_status": "delivered"})
    assert r.status_code == 200 and r.json()["status"] == "completed", r.text


def test_admin_advances_transporter_assigned_order(client, db):
    f = register(client, "f@x.t", "farmer")
    b = register(client, "b@x.t", "buyer")
    t = register(client, "t@x.t", "transporter")
    a = _make_admin(db)
    tid = db.query(models.User).filter_by(email="t@x.t").first().id
    oid = _accepted_order(client, f, b)
    assert client.patch(f"/api/v1/orders/{oid}/assign", headers=f,
                        json={"transporter_id": tid}).status_code == 200
    # The assigned transporter still updates it the old way.
    assert client.patch(f"/api/v1/deliveries/{oid}", headers=t,
                        json={"delivery_status": "picked_up"}).status_code == 200
    # And the admin may take it the rest of the way.
    assert client.patch(f"/api/v1/deliveries/{oid}", headers=a,
                        json={"delivery_status": "in_transit"}).status_code == 200
    r = client.patch(f"/api/v1/deliveries/{oid}", headers=a,
                     json={"delivery_status": "delivered"})
    assert r.status_code == 200 and r.json()["status"] == "completed", r.text


def test_admin_cannot_skip_delivery_steps(client, db):
    f = register(client, "f@x.t", "farmer")
    b = register(client, "b@x.t", "buyer")
    a = _make_admin(db)
    oid = _accepted_order(client, f, b)
    # Not assigned yet: no step is reachable.
    assert client.patch(f"/api/v1/deliveries/{oid}", headers=a,
                        json={"delivery_status": "picked_up"}).status_code == 400
    # Buyer may not update deliveries at all.
    assert client.patch(f"/api/v1/deliveries/{oid}", headers=b,
                        json={"delivery_status": "picked_up"}).status_code == 403


def test_farmer_and_admin_cannot_place_orders(client, db):
    f = register(client, "f@x.t", "farmer")
    b = register(client, "b@x.t", "buyer")
    a = _make_admin(db)
    pid = _add_product(client, f)
    body = {"product_id": pid, "quantity": 1, "delivery_address": "House 12, Road 5, Mirpur-2, Dhaka"}
    # Single order: buyer-only.
    assert client.post("/api/v1/orders", headers=f, json=body).status_code == 403
    assert client.post("/api/v1/orders", headers=a, json=body).status_code == 403
    assert client.post("/api/v1/orders", headers=b, json=body).status_code == 200
    # Cart checkout: buyer-only too.
    checkout = {"lines": [{"product_id": pid, "quantity": 1}],
                "delivery_address": "House 12, Road 5, Mirpur-2, Dhaka",
                "phone": "01712345678", "delivery_zone": "dhaka"}
    assert client.post("/api/v1/orders/checkout", headers=f, json=checkout).status_code == 403
    assert client.post("/api/v1/orders/checkout", headers=a, json=checkout).status_code == 403


def test_farmer_accepting_offer_still_creates_order(client, db):
    f = register(client, "f@x.t", "farmer")
    b = register(client, "b@x.t", "buyer")
    pid = _add_product(client, f)
    r = client.post("/api/v1/offers", headers=b,
                    json={"product_id": pid, "quantity": 5, "offered_price": 25})
    assert r.status_code == 200, r.text
    oid = r.json()["id"]
    r = client.patch(f"/api/v1/offers/{oid}", headers=f, json={"status": "accepted"})
    assert r.status_code == 200 and r.json()["order_id"], r.text


def test_delivery_completion_notifies_buyer_and_farmer_in_bangla(client, db):
    """D10 (SQA, 5 Dec): completing a delivery created NO notification at
    all — the live SQA completed order #9's delivery and no 5 Dec
    notification appeared for anyone. Delivering now notifies the buyer
    and the farmer, in Bangla. Advancing picked_up / in_transit creates
    no notification (only the completion does)."""
    f = register(client, "f@x.t", "farmer")
    b = register(client, "b@x.t", "buyer")
    t = register(client, "t@x.t", "transporter")
    tid = db.query(models.User).filter_by(email="t@x.t").first().id
    fid = db.query(models.User).filter_by(email="f@x.t").first().id
    bid = db.query(models.User).filter_by(email="b@x.t").first().id
    oid = _accepted_order(client, f, b)
    assert client.patch(f"/api/v1/orders/{oid}/assign", headers=f,
                        json={"transporter_id": tid}).status_code == 200
    assert client.patch(f"/api/v1/deliveries/{oid}", headers=t,
                        json={"delivery_status": "picked_up"}).status_code == 200
    assert client.patch(f"/api/v1/deliveries/{oid}", headers=t,
                        json={"delivery_status": "in_transit"}).status_code == 200
    for uid in (bid, fid):
        assert not [n for n in db.query(models.Notification).filter_by(user_id=uid).all()
                    if n.title == "ডেলিভারি সম্পন্ন হয়েছে"]
    r = client.patch(f"/api/v1/deliveries/{oid}", headers=t,
                     json={"delivery_status": "delivered"})
    assert r.status_code == 200 and r.json()["status"] == "completed", r.text
    for uid in (bid, fid):
        notes = db.query(models.Notification).filter_by(user_id=uid).all()
        done = [n for n in notes if n.title == "ডেলিভারি সম্পন্ন হয়েছে"]
        assert len(done) == 1, [n.title for n in notes]
        assert "ডেলিভারি সম্পন্ন হয়েছে" in done[0].message
        assert "delivered" not in done[0].message.lower()
