"""External data-source registry tests: accurate configured/manual set,
existing-database heal, bounded live checks, and manual-price preservation.
"""
import json
from datetime import date, datetime

import pytest

from conftest import register
from app import models
from app.security import create_access_token, hash_password
from app.services.datasources import sync as datasync


def make_user(db, email, role):
    """Create a user directly in the DB (needed for admin: register rejects it)."""
    u = models.User(email=email, name="Test User", role=role, district="Dhaka",
                    password_hash=hash_password("Passw0rd!"))
    db.add(u)
    db.commit()
    db.refresh(u)
    return u


def auth_headers(user):
    return {"Authorization": "Bearer " + create_access_token(user.id)}


def _admin(client, db):
    return auth_headers(make_user(db, "admin@x.t", "admin"))


def _rows(client, admin):
    r = client.get("/api/v1/admin/data-sources", headers=admin)
    assert r.status_code == 200, r.text
    return r.json()


def test_list_requires_admin(client, db):
    farmer = register(client, "f@x.t", "farmer")
    assert client.get("/api/v1/admin/data-sources", headers=farmer).status_code == 403
    assert client.get("/api/v1/admin/data-sources").status_code == 401


def test_admin_list_returns_accurate_seven_sources(client, db):
    admin = _admin(client, db)
    rows = _rows(client, admin)
    assert [row["kind"] for row in rows] == [
        "bazardor", "dam", "openmeteo", "worldbank",
        "faostat", "cgiar", "plantvillage",
    ]
    by_kind = {row["kind"]: row for row in rows}
    for row in rows:
        assert {"id", "name", "kind", "endpoint", "countries",
                "last_sync_at", "status", "notes"} <= set(row)

    for kind in ("bazardor", "dam", "openmeteo", "worldbank"):
        assert by_kind[kind]["status"] == "available"
    for kind in ("faostat", "cgiar", "plantvillage"):
        assert by_kind[kind]["status"] == "manual"
        assert by_kind[kind]["last_sync_at"] is None

    assert by_kind["bazardor"]["endpoint"] == datasync.bazardor.BAZARDOR_URL
    dam = by_kind["dam"]
    assert dam["name"] == "Bangladesh DAM via Dordekha"
    assert dam["endpoint"] == datasync.dordekha.DORDEKHA_BASE
    assert dam["countries"] == ["BD"]
    assert "no direct public API" in dam["notes"]
    assert by_kind["openmeteo"]["endpoint"] == datasync.openmeteo.FORECAST_URL
    assert "openweather" not in by_kind
    assert all(row["status"] != "not_configured" for row in rows)

    # Second read heals idempotently and does not duplicate rows.
    assert [row["kind"] for row in _rows(client, admin)] == [row["kind"] for row in rows]


def test_old_registry_heals_without_touching_manual_prices(client, db):
    old_sources = [
        ("FAOSTAT", "faostat", "https://www.fao.org/faostat/", "manual"),
        ("World Bank Open Data", "worldbank", "https://data.worldbank.org/", "available"),
        ("OpenWeatherMap", "openweather", "https://openweathermap.org/api", "deprecated"),
        ("CGIAR Big Data", "cgiar", "https://bigdata.cgiar.org/", "manual"),
        ("Bangladesh DAM", "dam", "", "not_configured"),
        ("PlantVillage", "plantvillage", "", "manual"),
    ]
    for name, kind, endpoint, status in old_sources:
        db.add(models.ExternalDataSource(
            name=name, kind=kind, endpoint=endpoint,
            countries=json.dumps(["BD"]), status=status, notes="old note"))
    manual = models.PriceObservation(
        hub_id="dhaka", crop="tomato", observed_on=date.today(), price=55,
        currency="BDT", unit="kg", source="manual", is_synthetic=False,
        note="keep me", ingested_at=datetime.utcnow())
    db.add(manual)
    db.commit()
    manual_id = manual.id

    admin = _admin(client, db)
    rows = _rows(client, admin)
    assert [row["kind"] for row in rows] == [
        "bazardor", "dam", "openmeteo", "worldbank",
        "faostat", "cgiar", "plantvillage",
    ]
    assert db.query(models.ExternalDataSource).filter_by(kind="openweather").count() == 0
    assert db.query(models.ExternalDataSource).count() == 7
    kept = db.query(models.PriceObservation).filter_by(id=manual_id).one()
    assert kept.price == 55 and kept.note == "keep me"

    # Manual entry still works after the registry heal.
    r = client.post(
        "/api/v1/prices/manual", headers=admin,
        json={"crop": "onion", "hub": "dhaka", "price": 60,
              "date": date.today().isoformat(), "note": "manual still works"})
    assert r.status_code == 201, r.text
    assert db.query(models.PriceObservation).count() == 2


def test_sync_requires_admin_and_existing_source(client, db):
    farmer = register(client, "f@x.t", "farmer")
    admin = _admin(client, db)
    rows = _rows(client, admin)
    sid = rows[0]["id"]
    assert client.post(f"/api/v1/admin/data-sources/{sid}/sync",
                       headers=farmer).status_code == 403
    assert client.post(f"/api/v1/admin/data-sources/{sid}/sync").status_code == 401
    assert client.post("/api/v1/admin/data-sources/99999/sync",
                       headers=admin).status_code == 404


@pytest.mark.parametrize("kind", ["bazardor", "dam", "openmeteo", "worldbank"])
def test_configured_source_sync_success_records_last_sync(client, db, monkeypatch, kind):
    monkeypatch.setattr(datasync.bazardor, "get_prices",
                        lambda: {"products": [{"name_bn": "আলু"}], "count": 1})
    monkeypatch.setattr(datasync.dordekha, "get_district_prices",
                        lambda district: {"rows": [{"name_bn": "আলু"}], "count": 1,
                                          "date": "2026-12-06"})
    monkeypatch.setattr(datasync.openmeteo, "fetch_daily_outlook",
                        lambda lat, lon: [{"date": "2026-12-08"}])
    monkeypatch.setattr(datasync.worldbank, "fetch_indicator",
                        lambda iso3, indicator, start, end, client: [(2024, 1.0)])

    admin = _admin(client, db)
    row = next(r for r in _rows(client, admin) if r["kind"] == kind)
    r = client.post(f"/api/v1/admin/data-sources/{row['id']}/sync", headers=admin)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["status"] == "ok"
    assert body["last_sync_at"] is not None
    after = next(r for r in _rows(client, admin) if r["kind"] == kind)
    assert after["status"] == "ok"
    assert after["last_sync_at"] == body["last_sync_at"]


@pytest.mark.parametrize("kind", ["bazardor", "dam", "openmeteo", "worldbank"])
def test_configured_source_sync_failure_records_error_not_500(
        client, db, monkeypatch, kind):
    monkeypatch.setattr(datasync.bazardor, "get_prices", lambda: None)
    monkeypatch.setattr(datasync.dordekha, "get_district_prices", lambda district: None)
    monkeypatch.setattr(datasync.openmeteo, "fetch_daily_outlook", lambda lat, lon: None)

    def _boom(*args, **kwargs):
        raise RuntimeError("network down")

    monkeypatch.setattr(datasync.worldbank, "fetch_indicator", _boom)

    admin = _admin(client, db)
    row = next(r for r in _rows(client, admin) if r["kind"] == kind)
    previous_sync = datetime(2026, 12, 1, 10, 0, 0)
    stored = db.query(models.ExternalDataSource).filter_by(kind=kind).one()
    stored.last_sync_at = previous_sync
    db.commit()

    r = client.post(f"/api/v1/admin/data-sources/{row['id']}/sync", headers=admin)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["status"] == "error"
    assert "Sync failed" in body["message"]
    after = next(r for r in _rows(client, admin) if r["kind"] == kind)
    assert after["status"] == "error"
    assert after["last_sync_at"] == previous_sync.isoformat()


@pytest.mark.parametrize("kind", ["faostat", "cgiar", "plantvillage"])
def test_sync_manual_source_reports_manual_and_keeps_last_sync(client, db, kind):
    admin = _admin(client, db)
    row = next(r for r in _rows(client, admin) if r["kind"] == kind)
    r = client.post(f"/api/v1/admin/data-sources/{row['id']}/sync", headers=admin)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["status"] == "manual"
    assert "manual download" in body["message"]
    assert body["last_sync_at"] is None
    after = next(r for r in _rows(client, admin) if r["kind"] == kind)
    assert after["status"] == "manual"
    assert after["last_sync_at"] is None
