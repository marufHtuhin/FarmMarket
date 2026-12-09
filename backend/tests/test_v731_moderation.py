"""v7.31: seller verification gate + post moderation.

- Unverified farmers cannot post (403, Bangla message).
- A verified farmer's new post starts "pending" and is invisible to
  buyers/guests (list, detail, matches, offers) until an admin approves.
- Admin approves / rejects with feedback / hides / restricts / deletes
  from /api/v1/admin/products; reject + restrict need a written reason.
- Editing a rejected/restricted post re-submits it as pending.
- Seed-shaped products (model default) stay "available".
"""
import pytest

from tests.conftest import register
from app import models
from app.security import create_access_token, hash_password

PAYLOAD = {"name": "টমেটো", "quantity": 10, "unit": "kg",
           "price_per_unit": 30, "district": "Gazipur"}


def _make_admin(db):
    u = models.User(email="admin@x.t", name="Admin", role="admin",
                    district="Dhaka", password_hash=hash_password("Passw0rd!"))
    db.add(u)
    db.commit()
    db.refresh(u)
    return {"Authorization": "Bearer " + create_access_token(u.id)}


def _make_farmer(client, db, email="farmer@x.t"):
    # v7.31: this file probes the gate itself, so its farmers start
    # UNVERIFIED (register()'s default verifies them); tests that need
    # a verified farmer call _verify() explicitly, as below.
    h = register(client, email, "farmer", verify=False)
    u = db.query(models.User).filter_by(email=email).first()
    return h, u


def _verify(client, admin_h, uid):
    r = client.patch(f"/api/v1/admin/users/{uid}/verify",
                     json={"is_verified": True}, headers=admin_h)
    assert r.status_code == 200, r.text


def _post(client, farmer_h, **over):
    body = dict(PAYLOAD)
    body.update(over)
    return client.post("/api/v1/products", json=body, headers=farmer_h)


def _live_post(client, db, admin_h, farmer_h):
    """A verified farmer's post, approved by the admin. Returns its id."""
    r = _post(client, farmer_h)
    assert r.status_code == 200, r.text
    pid = r.json()["id"]
    r = client.patch(f"/api/v1/admin/products/{pid}/moderation",
                     json={"status": "available"}, headers=admin_h)
    assert r.status_code == 200, r.text
    return pid


def test_sold_out_product_detail_stays_public(client, db):
    """v7.31 fix: "sold" is a public stock state, not a moderation
    state — a sold-out post's detail page must still load for guests
    (the earlier gate 404'd any non-available status, which broke the
    sold-out flow and its tests)."""
    farmer_h, farmer = _make_farmer(client, db)
    p = models.Product(farmer_id=farmer.id, name="টমেটো", quantity=0,
                       unit="kg", price_per_unit=30, district="Gazipur",
                       status="sold")
    db.add(p)
    db.commit()
    db.refresh(p)
    r = client.get(f"/api/v1/products/{p.id}")
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "sold"


def test_session_user_carries_is_verified(client, db):
    """v7.31: the auth payloads (register / login / me) must include the
    admin-set seller badge — the frontend's unverified banner reads it
    from the session user, and it was missing from all three."""
    admin_h = _make_admin(db)
    r = client.post("/api/v1/auth/register", json={
        "name": "New Farmer", "email": "nf@x.t", "password": "Passw0rd!",
        "role": "farmer", "district": "Gazipur"})
    assert r.status_code == 200, r.text
    assert r.json()["user"]["is_verified"] is False
    farmer = db.query(models.User).filter_by(email="nf@x.t").first()
    _verify(client, admin_h, farmer.id)
    r = client.post("/api/v1/auth/login", json={"email": "nf@x.t", "password": "Passw0rd!"})
    assert r.status_code == 200, r.text
    assert r.json()["user"]["is_verified"] is True
    h = {"Authorization": "Bearer " + r.json()["access_token"]}
    r = client.get("/api/v1/auth/me", headers=h)
    assert r.status_code == 200, r.text
    assert r.json()["is_verified"] is True


def test_unverified_farmer_cannot_post(client, db):
    farmer_h, _ = _make_farmer(client, db)
    r = _post(client, farmer_h)
    assert r.status_code == 403
    assert "যাচাই" in r.json()["detail"]
    assert db.query(models.Product).count() == 0


def test_verified_farmer_post_starts_pending_and_invisible(client, db):
    admin_h = _make_admin(db)
    farmer_h, farmer = _make_farmer(client, db)
    _verify(client, admin_h, farmer.id)
    r = _post(client, farmer_h)
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "pending"
    pid = r.json()["id"]
    # Invisible to buyers: not in the public list, detail 404s for guests.
    assert all(p["id"] != pid for p in client.get("/api/v1/products").json())
    assert client.get(f"/api/v1/products/{pid}").status_code == 404
    # Visible to its owner, with the pending state, via /mine.
    mine = client.get("/api/v1/products/mine", headers=farmer_h).json()
    assert [p for p in mine if p["id"] == pid][0]["status"] == "pending"


def test_admin_approves_pending_post_goes_live(client, db):
    admin_h = _make_admin(db)
    farmer_h, farmer = _make_farmer(client, db)
    _verify(client, admin_h, farmer.id)
    pid = _post(client, farmer_h).json()["id"]
    # The approval queue lists it as pending.
    queue = client.get("/api/v1/admin/products?status=pending", headers=admin_h).json()
    assert [p for p in queue["items"] if p["id"] == pid]
    r = client.patch(f"/api/v1/admin/products/{pid}/moderation",
                     json={"status": "available"}, headers=admin_h)
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "available"
    assert r.json()["moderation_note"] is None
    # Now buyers see it: list + detail.
    assert any(p["id"] == pid for p in client.get("/api/v1/products").json())
    assert client.get(f"/api/v1/products/{pid}").status_code == 200


def test_admin_rejects_with_feedback_and_edit_resubmits(client, db):
    admin_h = _make_admin(db)
    farmer_h, farmer = _make_farmer(client, db)
    _verify(client, admin_h, farmer.id)
    pid = _post(client, farmer_h).json()["id"]
    # Reject without a reason is refused — the farmer must know why.
    r = client.patch(f"/api/v1/admin/products/{pid}/moderation",
                     json={"status": "rejected"}, headers=admin_h)
    assert r.status_code == 400
    r = client.patch(f"/api/v1/admin/products/{pid}/moderation",
                     json={"status": "rejected", "note": "ছবিতে দাম ভুল লেখা আছে"},
                     headers=admin_h)
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "rejected"
    assert r.json()["moderation_note"] == "ছবিতে দাম ভুল লেখা আছে"
    # Still invisible to buyers, but the farmer sees the feedback.
    assert client.get(f"/api/v1/products/{pid}").status_code == 404
    mine = client.get("/api/v1/products/mine", headers=farmer_h).json()
    mine_row = [p for p in mine if p["id"] == pid][0]
    assert mine_row["status"] == "rejected"
    assert mine_row["moderation_note"] == "ছবিতে দাম ভুল লেখা আছে"
    # The farmer fixes the post — saving re-submits it as pending.
    r = client.put(f"/api/v1/products/{pid}", json=dict(PAYLOAD, price_per_unit=28),
                   headers=farmer_h)
    assert r.status_code == 200, r.text
    assert r.json()["resubmitted"] is True
    assert db.query(models.Product).filter_by(id=pid).first().status == "pending"


def test_hide_restrict_and_lift(client, db):
    admin_h = _make_admin(db)
    farmer_h, farmer = _make_farmer(client, db)
    _verify(client, admin_h, farmer.id)
    pid = _live_post(client, db, admin_h, farmer_h)
    # Hide: invisible to buyers, visible to the farmer as hidden.
    r = client.patch(f"/api/v1/admin/products/{pid}/moderation",
                     json={"status": "hidden", "note": "মৌসুম শেষ, আপাতত লুকানো"},
                     headers=admin_h)
    assert r.status_code == 200, r.text
    assert client.get(f"/api/v1/products/{pid}").status_code == 404
    assert all(p["id"] != pid for p in client.get("/api/v1/products").json())
    mine = client.get("/api/v1/products/mine", headers=farmer_h).json()
    assert [p for p in mine if p["id"] == pid][0]["status"] == "hidden"
    # Lift the hide: back to available, note cleared.
    r = client.patch(f"/api/v1/admin/products/{pid}/moderation",
                     json={"status": "available"}, headers=admin_h)
    assert r.json()["status"] == "available"
    assert r.json()["moderation_note"] is None
    assert client.get(f"/api/v1/products/{pid}").status_code == 200
    # Restrict needs a reason, is invisible to buyers, and a farmer
    # edit re-submits it as pending (it can never come back by editing).
    r = client.patch(f"/api/v1/admin/products/{pid}/moderation",
                     json={"status": "restricted"}, headers=admin_h)
    assert r.status_code == 400
    r = client.patch(f"/api/v1/admin/products/{pid}/moderation",
                     json={"status": "restricted", "note": "দাম নিয়ে অভিযোগ আছে"},
                     headers=admin_h)
    assert r.status_code == 200, r.text
    assert client.get(f"/api/v1/products/{pid}").status_code == 404
    r = client.put(f"/api/v1/products/{pid}", json=dict(PAYLOAD, price_per_unit=29),
                   headers=farmer_h)
    assert r.json()["resubmitted"] is True
    assert db.query(models.Product).filter_by(id=pid).first().status == "pending"


def test_admin_delete_and_non_admin_cannot_moderate(client, db):
    admin_h = _make_admin(db)
    farmer_h, farmer = _make_farmer(client, db)
    _verify(client, admin_h, farmer.id)
    pid = _live_post(client, db, admin_h, farmer_h)
    # A farmer cannot moderate (not even their own post).
    r = client.patch(f"/api/v1/admin/products/{pid}/moderation",
                     json={"status": "hidden"}, headers=farmer_h)
    assert r.status_code == 403
    # Admin soft-deletes: gone from the public list and detail (even
    # for the owner), and gone from /mine too.
    r = client.patch(f"/api/v1/admin/products/{pid}/moderation",
                     json={"status": "removed"}, headers=admin_h)
    assert r.status_code == 200, r.text
    assert client.get(f"/api/v1/products/{pid}").status_code == 404
    assert client.get(f"/api/v1/products/{pid}", headers=farmer_h).status_code == 404
    mine = client.get("/api/v1/products/mine", headers=farmer_h).json()
    assert all(p["id"] != pid for p in mine)
    assert db.query(models.Product).filter_by(id=pid).first().status == "removed"


def test_pending_never_leaks_to_matches_or_offers(client, db):
    admin_h = _make_admin(db)
    farmer_h, farmer = _make_farmer(client, db)
    buyer_h = register(client, "buyer@x.t", "buyer")
    _verify(client, admin_h, farmer.id)
    pid = _post(client, farmer_h).json()["id"]
    # Matches only ever see available products.
    client.post("/api/v1/demands", json={"product_name": "টমেটো", "required_quantity": 5,
                                         "unit": "kg", "target_price": 35,
                                         "required_date": "2026-12-20"}, headers=buyer_h)
    matches = client.get("/api/v1/matches", headers=buyer_h).json()
    assert all(m["product_id"] != pid for m in matches)
    # An offer on a pending post is refused (404 "Product unavailable"
    # — a not-yet-live post looks non-existent to buyers).
    r = client.post("/api/v1/offers", json={"product_id": pid, "quantity": 2,
                                            "offered_price": 25, "message": "x"},
                    headers=buyer_h)
    assert r.status_code == 404


def test_seed_shaped_products_stay_available(client, db):
    """Seed-catalogue rows are inserted with the model default
    (status='available') — the gate is API-only, so the 28 catalogue
    products never flip to pending."""
    farmer = models.User(email="seed@x.t", name="Seed", role="farmer",
                         district="Gazipur", password_hash="x")
    db.add(farmer)
    db.commit()
    db.add(models.Product(farmer_id=farmer.id, name="আলু", quantity=50,
                          unit="kg", price_per_unit=30, district="Gazipur"))
    db.commit()
    rows = client.get("/api/v1/products").json()
    assert any(p["name"] == "আলু" for p in rows)


def test_mine_requires_farmer_and_excludes_others(client, db):
    admin_h = _make_admin(db)
    farmer_h, farmer = _make_farmer(client, db)
    _verify(client, admin_h, farmer.id)
    _post(client, farmer_h)
    # Guests and buyers cannot read /mine at all.
    assert client.get("/api/v1/products/mine").status_code in (401, 403)
    buyer_h = register(client, "b2@x.t", "buyer")
    assert client.get("/api/v1/products/mine", headers=buyer_h).status_code == 403
    # Another farmer's /mine does not leak this farmer's pending post.
    farmer2_h, _ = _make_farmer(client, db, email="farmer2@x.t")
    assert client.get("/api/v1/products/mine", headers=farmer2_h).json() == []
