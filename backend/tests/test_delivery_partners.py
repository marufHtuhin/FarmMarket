"""Third-party courier partners (Phase 1, manual): public list, admin CRUD,
and order assignment to a partner instead of a registered transporter.

Each test runs against the throwaway SQLite DB from conftest.
"""
from conftest import approve_product, register
from app import models
from app.security import create_access_token, hash_password


def _make_admin(db):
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


def _pending_order(client, buyer_headers, pid, quantity=10):
    r = client.post("/api/v1/orders", headers=buyer_headers,
                    json={"product_id": pid, "quantity": quantity, "delivery_address": "House 12, Road 5, Mirpur-2, Dhaka"})
    assert r.status_code == 200, r.text
    return r.json()["order_id"]


def _accepted_order(client, farmer_headers, buyer_headers):
    pid = _add_product(client, farmer_headers)
    oid = _pending_order(client, buyer_headers, pid)
    assert client.patch(f"/api/v1/orders/{oid}/status", headers=farmer_headers,
                        json={"status": "accepted"}).status_code == 200
    return oid


def _make_partner(client, admin, name="Steadfast Courier", slug="steadfast",
                  base_fee=None):
    body = {"name": name, "slug": slug, "website": "https://steadfast.com.bd",
            "coverage": "সারাদেশ", "cod_supported": True, "is_active": True}
    if base_fee is not None:
        body["base_fee"] = base_fee
    r = client.post("/api/v1/admin/delivery-partners", headers=admin, json=body)
    assert r.status_code == 200, r.text
    return r.json()


# ---------------- public list ----------------
def test_public_list_returns_active_only(client, db):
    admin = _make_admin(db)
    _make_partner(client, admin, "Steadfast Courier", "steadfast")
    _make_partner(client, admin, "Pathao Courier", "pathao")
    # Deactivate Pathao: the public list must hide it.
    rows = client.get("/api/v1/admin/delivery-partners", headers=admin).json()
    pathao = next(p for p in rows if p["slug"] == "pathao")
    assert client.patch(f"/api/v1/admin/delivery-partners/{pathao['id']}",
                        headers=admin, json={"is_active": False}).status_code == 200
    pub = client.get("/api/v1/delivery-partners").json()
    assert [p["slug"] for p in pub] == ["steadfast"]
    assert pub[0]["website"] == "https://steadfast.com.bd"
    assert pub[0]["coverage"] == "সারাদেশ"


def test_public_list_empty_when_none(client):
    assert client.get("/api/v1/delivery-partners").json() == []


# ---------------- admin CRUD ----------------
def test_admin_crud_partner(client, db):
    admin = _make_admin(db)
    # Non-admin cannot manage partners.
    f = register(client, "f@x.t", "farmer")
    assert client.post("/api/v1/admin/delivery-partners", headers=f,
                       json={"name": "X", "slug": "x"}).status_code == 403
    assert client.get("/api/v1/admin/delivery-partners", headers=f).status_code == 403

    p = _make_partner(client, admin, "RedX", "redx", base_fee=60)
    assert p["base_fee"] == 60 and p["is_active"] is True
    # Duplicate slug -> 409.
    assert client.post("/api/v1/admin/delivery-partners", headers=admin,
                       json={"name": "RedX 2", "slug": "redx"}).status_code == 409
    # Partial update: only the given fields change.
    r = client.patch(f"/api/v1/admin/delivery-partners/{p['id']}", headers=admin,
                     json={"base_fee": 80, "cod_fee": 15})
    assert r.status_code == 200, r.text
    assert r.json()["base_fee"] == 80 and r.json()["cod_fee"] == 15
    assert r.json()["name"] == "RedX"
    # Slug clash on update -> 409.
    _make_partner(client, admin, "Paperfly", "paperfly")
    assert client.patch(f"/api/v1/admin/delivery-partners/{p['id']}", headers=admin,
                        json={"slug": "paperfly"}).status_code == 409
    # Delete works when no order references the partner.
    assert client.delete(f"/api/v1/admin/delivery-partners/{p['id']}",
                         headers=admin).status_code == 200
    assert client.get("/api/v1/admin/delivery-partners", headers=admin).json() == [
        x for x in client.get("/api/v1/admin/delivery-partners", headers=admin).json()
        if x["slug"] != "redx"]
    assert client.delete("/api/v1/admin/delivery-partners/9999",
                         headers=admin).status_code == 404


def test_delete_partner_with_orders_blocked(client, db):
    admin = _make_admin(db)
    f = register(client, "f@x.t", "farmer")
    b = register(client, "b@x.t", "buyer")
    p = _make_partner(client, admin, "Steadfast Courier", "steadfast")
    oid = _accepted_order(client, f, b)
    assert client.patch(f"/api/v1/orders/{oid}/assign", headers=f,
                        json={"partner_id": p["id"]}).status_code == 200
    assert client.delete(f"/api/v1/admin/delivery-partners/{p['id']}",
                         headers=admin).status_code == 400


# ---------------- assign to a partner ----------------
def test_assign_partner_sets_fields_and_fee_prefill(client, db):
    admin = _make_admin(db)
    f = register(client, "f@x.t", "farmer")
    b = register(client, "b@x.t", "buyer")
    p = _make_partner(client, admin, "Steadfast Courier", "steadfast", base_fee=60)
    oid = _accepted_order(client, f, b)
    r = client.patch(f"/api/v1/orders/{oid}/assign", headers=f,
                     json={"partner_id": p["id"], "tracking_id": "SF123456"})
    assert r.status_code == 200, r.text
    assert r.json()["delivery_partner_id"] == p["id"]
    assert r.json()["delivery_status"] == "assigned"
    # Fee prefilled from the partner's base fee; tracking stored.
    assert r.json()["delivery_fee"] == 60
    assert r.json()["tracking_id"] == "SF123456"
    detail = client.get(f"/api/v1/orders/{oid}", headers=f).json()
    assert detail["delivery_partner"] == {
        "id": p["id"], "name": "Steadfast Courier",
        "slug": "steadfast", "website": "https://steadfast.com.bd"}
    assert detail["tracking_id"] == "SF123456"
    assert detail["delivery_fee"] == 60
    mine = client.get("/api/v1/orders/my", headers=f).json()
    assert mine[0]["delivery_partner"]["slug"] == "steadfast"
    assert mine[0]["tracking_id"] == "SF123456"


def test_assign_partner_explicit_fee_overrides_and_null_stays_null(client, db):
    admin = _make_admin(db)
    f = register(client, "f@x.t", "farmer")
    b = register(client, "b@x.t", "buyer")
    # Partner with a base fee: explicit fee wins.
    p = _make_partner(client, admin, "Steadfast Courier", "steadfast", base_fee=60)
    oid = _accepted_order(client, f, b)
    r = client.patch(f"/api/v1/orders/{oid}/assign", headers=f,
                     json={"partner_id": p["id"], "delivery_fee": 95})
    assert r.json()["delivery_fee"] == 95
    # Partner with NO base fee and no explicit fee: fee stays NULL (never
    # invented); total_amount is untouched.
    p2 = _make_partner(client, admin, "Pathao Courier", "pathao")
    oid2 = _accepted_order(client, f, b)
    r = client.patch(f"/api/v1/orders/{oid2}/assign", headers=f,
                     json={"partner_id": p2["id"]})
    assert r.json()["delivery_fee"] is None
    detail = client.get(f"/api/v1/orders/{oid2}", headers=f).json()
    assert detail["delivery_fee"] is None
    assert detail["total_amount"] > 0


def test_assign_partner_guards(client, db):
    admin = _make_admin(db)
    f = register(client, "f@x.t", "farmer")
    b = register(client, "b@x.t", "buyer")
    p = _make_partner(client, admin, "Steadfast Courier", "steadfast")
    oid = _accepted_order(client, f, b)
    # Both transporter and partner -> 422; neither -> 422.
    t = register(client, "t@x.t", "transporter")
    tid = db.query(models.User).filter_by(email="t@x.t").first().id
    assert client.patch(f"/api/v1/orders/{oid}/assign", headers=f,
                        json={"transporter_id": tid, "partner_id": p["id"]}).status_code == 422
    assert client.patch(f"/api/v1/orders/{oid}/assign", headers=f,
                        json={}).status_code == 422
    # Unknown partner -> 404; inactive partner -> 400.
    assert client.patch(f"/api/v1/orders/{oid}/assign", headers=f,
                        json={"partner_id": 9999}).status_code == 404
    assert client.patch(f"/api/v1/admin/delivery-partners/{p['id']}",
                        headers=admin, json={"is_active": False}).status_code == 200
    assert client.patch(f"/api/v1/orders/{oid}/assign", headers=f,
                        json={"partner_id": p["id"]}).status_code == 400
    # Pending order cannot be assigned to a partner either.
    pid = _add_product(client, f)
    pending = _pending_order(client, b, pid)
    assert client.patch(f"/api/v1/orders/{pending}/assign", headers=f,
                        json={"partner_id": p["id"]}).status_code == 400


def test_assign_transporter_clears_partner_and_vice_versa(client, db):
    admin = _make_admin(db)
    f = register(client, "f@x.t", "farmer")
    b = register(client, "b@x.t", "buyer")
    t = register(client, "t@x.t", "transporter")
    tid = db.query(models.User).filter_by(email="t@x.t").first().id
    p = _make_partner(client, admin, "Steadfast Courier", "steadfast", base_fee=60)
    oid = _accepted_order(client, f, b)
    # Partner first, then transporter: partner fields cleared.
    assert client.patch(f"/api/v1/orders/{oid}/assign", headers=f,
                        json={"partner_id": p["id"], "tracking_id": "SF1"}).status_code == 200
    r = client.patch(f"/api/v1/orders/{oid}/assign", headers=f,
                     json={"transporter_id": tid})
    assert r.status_code == 200 and r.json()["transporter_id"] == tid
    detail = client.get(f"/api/v1/orders/{oid}", headers=f).json()
    assert detail["delivery_partner"] is None
    assert detail["tracking_id"] is None and detail["delivery_fee"] is None
    # Transporter first, then partner: transporter cleared.
    assert client.patch(f"/api/v1/orders/{oid}/assign", headers=f,
                        json={"partner_id": p["id"], "tracking_id": "SF2"}).status_code == 200
    detail = client.get(f"/api/v1/orders/{oid}", headers=f).json()
    assert detail["transporter"] is None
    assert detail["delivery_partner"]["slug"] == "steadfast"
    assert detail["tracking_id"] == "SF2"


def test_assign_transporter_still_works(client, db):
    f = register(client, "f@x.t", "farmer")
    b = register(client, "b@x.t", "buyer")
    t = register(client, "t@x.t", "transporter")
    tid = db.query(models.User).filter_by(email="t@x.t").first().id
    oid = _accepted_order(client, f, b)
    r = client.patch(f"/api/v1/orders/{oid}/assign", headers=f,
                     json={"transporter_id": tid})
    assert r.status_code == 200, r.text
    assert r.json()["transporter_id"] == tid
    assert r.json()["delivery_status"] == "assigned"
