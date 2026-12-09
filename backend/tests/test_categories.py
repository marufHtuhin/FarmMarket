"""v7.29: admin-managed categories — list/create endpoints, the
category_id wiring on products, and the startup seeder/backfill."""
import os

import pytest

from tests.conftest import approve_product, register
from app import models
from app.security import create_access_token, hash_password


def _make_admin(db):
    # Admins cannot self-register (register rejects role=admin), so
    # tests mint one directly, like test_admin_stats.py.
    u = models.User(email="admin@x.t", name="Admin", role="admin",
                    district="Dhaka", password_hash=hash_password("Passw0rd!"))
    db.add(u)
    db.commit()
    db.refresh(u)
    return {"Authorization": "Bearer " + create_access_token(u.id)}


def _seed4(db):
    """The four built-in categories, as _seed_categories() makes them."""
    for name in ["সবজি", "ফল", "শস্য", "অন্যান্য"]:
        db.add(models.Category(name=name))
    db.commit()
    return {c.name: c.id for c in db.query(models.Category).all()}


def test_seed_categories_creates_four_and_is_idempotent(db, monkeypatch):
    from app.main import _seed_categories

    monkeypatch.delenv("PYTEST_CURRENT_TEST", raising=False)
    _seed_categories()
    names = sorted(c.name for c in db.query(models.Category).all())
    assert names == sorted(["সবজি", "ফল", "শস্য", "অন্যান্য"])
    _seed_categories()
    assert db.query(models.Category).count() == 4


def test_seed_categories_backfills_product_category_id(db, monkeypatch):
    from app.main import _seed_categories

    monkeypatch.delenv("PYTEST_CURRENT_TEST", raising=False)
    farmer = models.User(email="f@x.demo", name="F", role="farmer",
                         district="Gazipur", password_hash="x")
    db.add(farmer)
    db.commit()
    db.add(models.Product(farmer_id=farmer.id, name="টমেটো", quantity=10,
                          unit="kg", price_per_unit=30, district="Gazipur"))
    db.add(models.Product(farmer_id=farmer.id, name="আম", quantity=10,
                          unit="kg", price_per_unit=100, district="Gazipur"))
    db.commit()
    _seed_categories()
    cats = {c.name: c.id for c in db.query(models.Category).all()}
    rows = {p.name: p.category_id for p in db.query(models.Product).all()}
    assert rows["টমেটো"] == cats["সবজি"]
    assert rows["আম"] == cats["ফল"]


def test_list_categories_public(client, db):
    _seed4(db)
    r = client.get("/api/v1/categories")
    assert r.status_code == 200
    assert [c["name"] for c in r.json()] == ["সবজি", "ফল", "শস্য", "অন্যান্য"]


def test_admin_can_create_category(client, db):
    admin = _make_admin(db)
    r = client.post("/api/v1/categories", json={"name": "মসলা"}, headers=admin)
    assert r.status_code == 201, r.text
    assert r.json()["name"] == "মসলা"
    names = [c["name"] for c in client.get("/api/v1/categories").json()]
    assert "মসলা" in names


def test_create_category_rejects_duplicate(client, db):
    _seed4(db)
    admin = _make_admin(db)
    r = client.post("/api/v1/categories", json={"name": "সবজি"}, headers=admin)
    assert r.status_code == 409
    assert "আগেই আছে" in r.json()["detail"]


def test_create_category_rejects_non_admin(client, db):
    farmer = register(client, "farmer@x.demo", "farmer")
    r = client.post("/api/v1/categories", json={"name": "মসলা"}, headers=farmer)
    assert r.status_code == 403
    buyer = register(client, "buyer@x.demo", "buyer")
    r = client.post("/api/v1/categories", json={"name": "মসলা"}, headers=buyer)
    assert r.status_code == 403
    r = client.post("/api/v1/categories", json={"name": "মসলা"})
    assert r.status_code == 401


def test_product_create_with_category_id(client, db):
    ids = _seed4(db)
    farmer = register(client, "farmer@x.demo", "farmer")
    r = client.post("/api/v1/products", json={
        "name": "টমেটো", "quantity": 10, "unit": "kg",
        "price_per_unit": 30, "district": "Gazipur",
        "category_id": ids["সবজি"]}, headers=farmer)
    assert r.status_code == 200, r.text
    approve_product(r.json()["id"])  # v7.31: API-created posts start pending; approve so the public list shows them
    items = client.get("/api/v1/products").json()
    assert items[0]["category_id"] == ids["সবজি"]
    assert items[0]["category_name"] == "সবজি"


def test_product_create_rejects_unknown_category(client, db):
    farmer = register(client, "farmer@x.demo", "farmer")
    r = client.post("/api/v1/products", json={
        "name": "টমেটো", "quantity": 10, "unit": "kg",
        "price_per_unit": 30, "district": "Gazipur",
        "category_id": 9999}, headers=farmer)
    assert r.status_code == 404


def test_product_edit_keeps_category_when_omitted(client, db):
    ids = _seed4(db)
    farmer = register(client, "farmer@x.demo", "farmer")
    pid = client.post("/api/v1/products", json={
        "name": "টমেটো", "quantity": 10, "unit": "kg",
        "price_per_unit": 30, "district": "Gazipur",
        "category_id": ids["সবজি"]}, headers=farmer).json()["id"]
    approve_product(pid)  # v7.31: API-created posts start pending; approve so the public list shows them
    base = {"name": "টমেটো", "quantity": 20, "unit": "kg",
            "price_per_unit": 35, "district": "Gazipur"}
    r = client.put(f"/api/v1/products/{pid}", json=base, headers=farmer)
    assert r.status_code == 200, r.text
    items = client.get("/api/v1/products").json()
    assert items[0]["category_id"] == ids["সবজি"]


def _make_category(client, admin, name="মসলা"):
    r = client.post("/api/v1/categories", json={"name": name}, headers=admin)
    assert r.status_code == 201, r.text
    return r.json()["id"]


def test_admin_can_rename_category(client, db):
    admin = _make_admin(db)
    cid = _make_category(client, admin)
    r = client.put(f"/api/v1/categories/{cid}", json={"name": "মশলা"}, headers=admin)
    assert r.status_code == 200, r.text
    assert r.json()["name"] == "মশলা"
    names = [c["name"] for c in client.get("/api/v1/categories").json()]
    assert "মশলা" in names and "মসলা" not in names


def test_rename_to_existing_name_rejected(client, db):
    _seed4(db)
    admin = _make_admin(db)
    cid = _make_category(client, admin)
    r = client.put(f"/api/v1/categories/{cid}", json={"name": "সবজি"}, headers=admin)
    assert r.status_code == 409
    assert "আগেই আছে" in r.json()["detail"]


def test_rename_builtin_category_blocked(client, db):
    ids = _seed4(db)
    admin = _make_admin(db)
    r = client.put(f"/api/v1/categories/{ids['সবজি']}", json={"name": "তরকারি"}, headers=admin)
    assert r.status_code == 409


def test_admin_can_delete_empty_category(client, db):
    admin = _make_admin(db)
    cid = _make_category(client, admin)
    r = client.delete(f"/api/v1/categories/{cid}", headers=admin)
    assert r.status_code == 200, r.text
    names = [c["name"] for c in client.get("/api/v1/categories").json()]
    assert "মসলা" not in names


def test_delete_blocked_when_products_exist(client, db):
    admin = _make_admin(db)
    cid = _make_category(client, admin)
    farmer = register(client, "farmer@x.demo", "farmer")
    for i in range(2):
        r = client.post("/api/v1/products", json={
            "name": f"হলুদ-{i}", "quantity": 5, "unit": "kg",
            "price_per_unit": 200, "district": "Gazipur",
            "category_id": cid}, headers=farmer)
        assert r.status_code == 200, r.text
        approve_product(r.json()["id"])  # v7.31: the delete-block counts live posts, so approve first
    r = client.delete(f"/api/v1/categories/{cid}", headers=admin)
    assert r.status_code == 409
    assert "২টি পণ্য আছে" in r.json()["detail"]
    names = [c["name"] for c in client.get("/api/v1/categories").json()]
    assert "মসলা" in names


def test_delete_allowed_when_only_removed_products_remain(client, db):
    # v7.29: product delete is a soft delete (status "removed"). A
    # category whose products are all removed is effectively empty —
    # the removed rows must not keep it undeletable forever.
    admin = _make_admin(db)
    cid = _make_category(client, admin)
    farmer = register(client, "farmer@x.demo", "farmer")
    r = client.post("/api/v1/products", json={
        "name": "হলুদ", "quantity": 5, "unit": "kg",
        "price_per_unit": 200, "district": "Gazipur",
        "category_id": cid}, headers=farmer)
    assert r.status_code == 200, r.text
    pid = r.json()["id"]
    assert client.delete(f"/api/v1/products/{pid}", headers=farmer).status_code == 200
    cats = client.get("/api/v1/categories").json()
    assert next(c for c in cats if c["id"] == cid)["product_count"] == 0
    r = client.delete(f"/api/v1/categories/{cid}", headers=admin)
    assert r.status_code == 200, r.text


def test_delete_builtin_category_blocked(client, db):
    ids = _seed4(db)
    admin = _make_admin(db)
    r = client.delete(f"/api/v1/categories/{ids['ফল']}", headers=admin)
    assert r.status_code == 409


def test_non_admin_edit_delete_rejected(client, db):
    admin = _make_admin(db)
    cid = _make_category(client, admin)
    farmer = register(client, "farmer@x.demo", "farmer")
    r = client.put(f"/api/v1/categories/{cid}", json={"name": "মশলা"}, headers=farmer)
    assert r.status_code == 403
    r = client.delete(f"/api/v1/categories/{cid}", headers=farmer)
    assert r.status_code == 403
    r = client.put(f"/api/v1/categories/{cid}", json={"name": "মশলা"})
    assert r.status_code == 401
    r = client.delete(f"/api/v1/categories/{cid}")
    assert r.status_code == 401


def test_list_shows_product_count(client, db):
    ids = _seed4(db)
    admin = _make_admin(db)
    cid = _make_category(client, admin)
    farmer = register(client, "farmer@x.demo", "farmer")
    pid = client.post("/api/v1/products", json={
        "name": "হলুদ", "quantity": 5, "unit": "kg",
        "price_per_unit": 200, "district": "Gazipur",
        "category_id": cid}, headers=farmer).json()["id"]
    approve_product(pid)  # v7.31: the product count counts live posts, so approve first
    cats = {c["name"]: c for c in client.get("/api/v1/categories").json()}
    assert cats["মসলা"]["product_count"] == 1
    assert cats["সবজি"]["product_count"] == 0
