"""v7.26 tests.

- BazarDor live feed: service normalisation + 1h cache + failure modes,
  and the GET /prices/bazardor endpoint (200 with source + products,
  503 when the upstream is down — never synthetic numbers as fallback).
- Order #5 delivery-status mismatch (9a): the startup heal now also
  covers a legacy completed order whose delivery is merely "assigned",
  and the delivery update enforces the same rule at write time.
- Startup seeding: the 18 new catalogue products reach an existing DB
  additively/idempotently, and the old demo sentence is stripped from
  stored seed descriptions.
"""
import httpx
import pytest

from app import models
from app.services import bazardor
from tests.conftest import register
from tests.test_v712_admin_delivery import _accepted_order, _make_admin


# ---------------------------------------------------------------- BazarDor

@pytest.fixture(autouse=True)
def _fresh_bazardor_cache():
    bazardor.clear_bazardor_cache()
    yield
    bazardor.clear_bazardor_cache()


UPSTREAM = [
    {"id": 1, "slug": "potato", "nameBn": "আলু", "category": "vegetables",
     "categoryNameBn": "সবজি", "unit": "kg", "today": 30, "yesterday": 28,
     "lastWeek": 32, "lastMonth": 35, "change": {"dir": "up", "pct": 7.1}},
    {"id": 2, "slug": "onion", "nameBn": "পেঁয়াজ", "category": "vegetables",
     "categoryNameBn": "সবজি", "unit": "kg", "today": 54, "yesterday": 54,
     "lastWeek": 50, "lastMonth": 48, "change": {"dir": "flat", "pct": 0}},
]


class _Resp:
    def __init__(self, payload, status=200):
        self._payload = payload
        self.status_code = status

    def json(self):
        return self._payload

    def raise_for_status(self):
        if self.status_code >= 400:
            raise httpx.HTTPStatusError("err", request=None, response=self)


def _fake_get(payload, calls, status=200):
    def _get(url, timeout=None, headers=None):
        calls.append(url)
        return _Resp(payload, status)
    return _get


def test_bazardor_normalises_upstream(monkeypatch):
    calls = []
    monkeypatch.setattr(bazardor.httpx, "get", _fake_get(UPSTREAM, calls))
    out = bazardor.get_prices()
    assert out is not None
    assert out["source"] == "openapi.programming-hero.com/api/bazardor"
    assert out["count"] == 2
    assert out["fetched_at"]
    potato = out["products"][0]
    assert potato["name_bn"] == "আলু" and potato["today"] == 30.0
    assert potato["change_dir"] == "up" and potato["change_pct"] == 7.1
    assert calls == [bazardor.BAZARDOR_URL]


def test_bazardor_caches_for_an_hour(monkeypatch):
    calls = []
    monkeypatch.setattr(bazardor.httpx, "get", _fake_get(UPSTREAM, calls))
    first = bazardor.get_prices()
    second = bazardor.get_prices()
    assert first == second
    assert len(calls) == 1


def test_bazardor_failures_return_none(monkeypatch):
    def _boom(url, timeout=None, headers=None):
        raise httpx.ConnectError("down", request=None)

    monkeypatch.setattr(bazardor.httpx, "get", _boom)
    assert bazardor.get_prices() is None
    # HTTP 500 from the upstream.
    monkeypatch.setattr(bazardor.httpx, "get", _fake_get({"error": "x"}, [], status=500))
    assert bazardor.get_prices() is None
    # Malformed payloads: not a list, empty list, missing fields.
    for bad in ({"not": "a list"}, [], [{"nameBn": "আলু"}]):
        monkeypatch.setattr(bazardor.httpx, "get", _fake_get(bad, []))
        assert bazardor.get_prices() is None, bad


def test_bazardor_endpoint_serves_live_feed(client, monkeypatch):
    import app.routers.prices as prices_router

    monkeypatch.setattr(prices_router.bazardor, "get_prices",
                        lambda: {"source": bazardor.SOURCE, "fetched_at": "2026-12-07T10:00:00+00:00",
                                 "products": [{"name_bn": "আলু", "today": 30}], "count": 1})
    r = client.get("/api/v1/prices/bazardor")
    assert r.status_code == 200, r.text
    assert r.json()["source"] == "openapi.programming-hero.com/api/bazardor"
    assert r.json()["products"][0]["name_bn"] == "আলু"


def test_bazardor_endpoint_503_when_upstream_down(client, monkeypatch):
    import app.routers.prices as prices_router

    monkeypatch.setattr(prices_router.bazardor, "get_prices", lambda: None)
    r = client.get("/api/v1/prices/bazardor")
    assert r.status_code == 503, r.text
    assert "live-price-unavailable" in r.text


# ------------------------------------------------- order #5 status (9a)

def _legacy_completed_assigned_order(client, db):
    """An accepted order, transporter-assigned, whose status was flipped
    to completed by the old code (pre-v7.23 G4 guard) — exactly the
    order #5 shape: farmer sees পথে আছে, admin/buyer see সম্পন্ন."""
    f = register(client, "f@x.t", "farmer")
    b = register(client, "b@x.t", "buyer")
    t = register(client, "t@x.t", "transporter")
    oid = _accepted_order(client, f, b)
    tid = db.query(models.User).filter_by(email="t@x.t").first().id
    r = client.patch(f"/api/v1/orders/{oid}/assign", headers=f,
                     json={"transporter_id": tid})
    assert r.status_code == 200 and r.json()["delivery_status"] == "assigned", r.text
    order = db.query(models.Order).filter_by(id=oid).first()
    order.status = "completed"
    db.commit()
    return oid, f, b, t


def test_heal_repairs_completed_assigned_order(client, db, monkeypatch):
    from app.main import _heal_completed_orders

    oid, f, b, t = _legacy_completed_assigned_order(client, db)
    assert client.get(f"/api/v1/orders/{oid}", headers=b).json()["status"] == "completed"
    # The heal is skipped under pytest by design — run it as startup does.
    monkeypatch.delenv("PYTEST_CURRENT_TEST", raising=False)
    _heal_completed_orders()
    db.expire_all()
    assert db.query(models.Order).filter_by(id=oid).first().status == "accepted"
    assert client.get(f"/api/v1/orders/{oid}", headers=b).json()["status"] == "accepted"


def test_heal_leaves_genuinely_delivered_orders_completed(client, db, monkeypatch):
    from app.main import _heal_completed_orders

    f = register(client, "f@x.t", "farmer")
    b = register(client, "b@x.t", "buyer")
    t = register(client, "t@x.t", "transporter")
    oid = _accepted_order(client, f, b)
    tid = db.query(models.User).filter_by(email="t@x.t").first().id
    assert client.patch(f"/api/v1/orders/{oid}/assign", headers=f,
                        json={"transporter_id": tid}).status_code == 200
    for status in ("picked_up", "in_transit", "delivered"):
        r = client.patch(f"/api/v1/deliveries/{oid}", headers=t,
                         json={"delivery_status": status})
        assert r.status_code == 200, r.text
    assert client.get(f"/api/v1/orders/{oid}", headers=b).json()["status"] == "completed"
    monkeypatch.delenv("PYTEST_CURRENT_TEST", raising=False)
    _heal_completed_orders()
    db.expire_all()
    assert db.query(models.Order).filter_by(id=oid).first().status == "completed"


def test_delivery_update_flips_legacy_completed_back_to_accepted(client, db):
    oid, f, b, t = _legacy_completed_assigned_order(client, db)
    # The moment the delivery actually moves, the order is not complete.
    r = client.patch(f"/api/v1/deliveries/{oid}", headers=t,
                     json={"delivery_status": "picked_up"})
    assert r.status_code == 200, r.text
    assert client.get(f"/api/v1/orders/{oid}", headers=b).json()["status"] == "accepted"
    # And the delivered path still completes it, as before.
    r = client.patch(f"/api/v1/deliveries/{oid}", headers=t,
                     json={"delivery_status": "in_transit"})
    assert r.status_code == 200, r.text
    r = client.patch(f"/api/v1/deliveries/{oid}", headers=t,
                     json={"delivery_status": "delivered"})
    assert r.status_code == 200, r.text
    assert client.get(f"/api/v1/orders/{oid}", headers=b).json()["status"] == "completed"


# ------------------------------------------------------- startup seeding

def test_startup_seeding_is_additive_and_idempotent(client, db, monkeypatch):
    from app.main import _seed_missing_products
    from app.seed_products import OLD_DEMO_SENTENCE, PRODUCTS

    register(client, "farmer@farmmarket.demo", "farmer")
    farmer = db.query(models.User).filter_by(email="farmer@farmmarket.demo").first()
    expected = [p for p in PRODUCTS if p[0] == "farmer@farmmarket.demo"]
    assert expected, "seed catalogue must have rows for this farmer"

    # A pre-existing seed row carrying the old demo sentence gets stripped,
    # not duplicated.
    db.add(models.Product(
        farmer_id=farmer.id, name="টমেটো", quantity=600, unit="kg",
        price_per_unit=38, district=farmer.district,
        description="তাজা টমেটো। " + OLD_DEMO_SENTENCE))
    db.commit()

    monkeypatch.delenv("PYTEST_CURRENT_TEST", raising=False)
    _seed_missing_products()
    db.expire_all()
    rows = db.query(models.Product).filter_by(farmer_id=farmer.id).all()
    assert len(rows) == len(expected), [r.name for r in rows]
    assert len([r for r in rows if r.name == "টমেটো"]) == 1
    assert OLD_DEMO_SENTENCE not in (db.query(models.Product)
                                     .filter_by(farmer_id=farmer.id, name="টমেটো")
                                     .first().description or "")
    # Second run inserts nothing.
    _seed_missing_products()
    db.expire_all()
    assert db.query(models.Product).filter_by(farmer_id=farmer.id).count() == len(expected)


def test_startup_seeding_skips_unknown_farmer(client, db, monkeypatch):
    """A fresh DB that never ran the manual seed has no demo farmers —
    the seeder skips their products instead of crashing."""
    from app.main import _seed_missing_products

    monkeypatch.delenv("PYTEST_CURRENT_TEST", raising=False)
    _seed_missing_products()  # no demo farmer users exist in this test DB
    assert db.query(models.Product).count() == 0
