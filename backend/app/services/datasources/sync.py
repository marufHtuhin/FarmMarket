"""External data-source registry + status-check logic.

The registry describes the integrations FarmMarket actually uses. Four
sources have bounded live checks (BazarDor, DAM prices via Dordekha,
Open-Meteo and World Bank). FAOSTAT, CGIAR and PlantVillage are dataset
downloads, so they stay honestly labelled Manual with no fake sync time.
OpenWeatherMap is intentionally absent: weather uses keyless Open-Meteo.

``ensure_seeded`` is also the existing-database heal. It upserts the
current registry by ``kind`` and removes only the obsolete OpenWeatherMap
registry row. It never touches prices, users, products or other user data.
"""
from __future__ import annotations

import json
import os
from datetime import datetime

import httpx
from sqlalchemy.orm import Session

from ... import models
from .. import bazardor, dordekha
from . import openmeteo, worldbank

ALL_MARKETS = ["BD", "KE", "NG", "GH", "TZ", "UG"]
CONFIGURED_KINDS = {"bazardor", "dam", "openmeteo", "worldbank"}
MANUAL_KINDS = {"faostat", "cgiar", "plantvillage"}

SEED_SOURCES: list[dict] = [
    {"name": "BazarDor", "kind": "bazardor",
     "endpoint": bazardor.BAZARDOR_URL,
     "countries": ["BD"], "status": "available",
     "notes": ("Live Dhaka market prices from the Programming Hero "
               "BazarDor open API; no API key required.")},
    {"name": "Bangladesh DAM via Dordekha", "kind": "dam",
     "endpoint": dordekha.DORDEKHA_BASE,
     "countries": ["BD"], "status": "available",
     "notes": ("Official DAM daily prices via the Dordekha API; DAM has "
               "no direct public API, and the report date can lag.")},
    {"name": "Open-Meteo", "kind": "openmeteo",
     "endpoint": openmeteo.FORECAST_URL,
     "countries": ALL_MARKETS, "status": "available",
     "notes": "Keyless weather forecast API used for hub weather."},
    {"name": "World Bank Open Data", "kind": "worldbank",
     "endpoint": "https://api.worldbank.org/v2",
     "countries": ALL_MARKETS, "status": "available",
     "notes": "World Bank API v2 indicator fetch for macro context."},
    {"name": "FAOSTAT", "kind": "faostat",
     "endpoint": "https://www.fao.org/faostat/",
     "countries": ALL_MARKETS, "status": "manual",
     "notes": "Bulk CSV download; no live price API. National producer prices only."},
    {"name": "CGIAR Big Data", "kind": "cgiar",
     "endpoint": "https://bigdata.cgiar.org/",
     "countries": ALL_MARKETS, "status": "manual",
     "notes": "No integrated API; datasets loadable via CSV."},
    {"name": "PlantVillage", "kind": "plantvillage",
     "endpoint": "",
     "countries": [], "status": "manual",
     "notes": "Dataset download for disease-model training; disease labels only, no ripeness labels."},
]

REGISTRY_ORDER = {source["kind"]: index for index, source in enumerate(SEED_SOURCES)}

# One stable, always-published indicator used as a bounded connectivity probe.
WORLDBANK_PROBE_INDICATOR = "SP.POP.TOTL"  # Total population
WORLDBANK_PROBE_COUNTRY = "BGD"
# The World Bank API measured ~12s for this exact probe from this network
# (2026-11-17); a 10s timeout failed it spuriously. 30s matches the adapter.
SYNC_TIMEOUT_S = 30
# Dhaka hub coordinates from app.config; used only for the bounded
# Open-Meteo status check.
OPENMETEO_PROBE_LAT = 23.8103
OPENMETEO_PROBE_LON = 90.4125


def _sync_client() -> httpx.Client:
    """httpx client for the World Bank probe.

    httpx parses NO_PROXY from the environment and raises InvalidURL on
    bracketed IPv6 entries (e.g. "[::1]") present in some sandbox/proxy
    setups, failing before any request is made. Passing the egress proxy
    explicitly bypasses env-proxy parsing while still routing through the
    configured proxy. Without a proxy env var this is a plain client.
    """
    proxy = os.getenv("HTTPS_PROXY") or os.getenv("https_proxy") or None
    if proxy:
        return httpx.Client(timeout=SYNC_TIMEOUT_S, proxy=proxy)
    return httpx.Client(timeout=SYNC_TIMEOUT_S)


def _redact_proxy(text: str) -> str:
    """Strip any egress-proxy URL (which may carry credentials) from an
    error message before it is stored in notes or returned to the caller."""
    for var in ("HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy"):
        value = os.getenv(var)
        if value and value in text:
            text = text.replace(value, "[proxy]")
    return text


def ensure_seeded(db: Session) -> list[models.ExternalDataSource]:
    """Upsert/heal the registry in an existing database.

    Existing rows keep their id and ``last_sync_at``. A previous ok/error
    check result is preserved; stale seed statuses (for example DAM's old
    ``not_configured``) are normalized to the current available/manual
    status. The only deletion is the obsolete OpenWeatherMap registry
    metadata row, replaced in the UI by Open-Meteo.
    """
    rows = db.query(models.ExternalDataSource).all()
    by_kind: dict[str, models.ExternalDataSource] = {}
    for row in rows:
        if row.kind == "openweather":
            db.delete(row)
        elif row.kind not in by_kind:
            by_kind[row.kind] = row

    healed: list[models.ExternalDataSource] = []
    for source in SEED_SOURCES:
        row = by_kind.get(source["kind"])
        if row is None:
            row = models.ExternalDataSource(kind=source["kind"])
            db.add(row)
        row.name = source["name"]
        row.endpoint = source["endpoint"]
        row.countries = json.dumps(source["countries"])
        if row.status not in ("ok", "error"):
            row.status = source["status"]
        # Keep the descriptive note current. The UI translates by kind;
        # sync detail is returned in the sync response message.
        row.notes = source["notes"]
        healed.append(row)

    db.commit()
    for row in healed:
        db.refresh(row)
    return healed


def _check_configured_source(kind: str) -> str:
    """Run one bounded live check and return a human-readable result.

    Raises RuntimeError (or lets adapter exceptions bubble) on failure;
    ``sync_source`` records that honestly instead of returning a 500.
    BazarDor and Dordekha use their existing one-hour caches.
    """
    if kind == "bazardor":
        payload = bazardor.get_prices()
        if not payload or not payload.get("products"):
            raise RuntimeError("BazarDor live prices are unavailable")
        return f"BazarDor check OK: {payload.get('count', len(payload['products']))} products."
    if kind == "dam":
        payload = dordekha.get_district_prices("Chattogram")
        if not payload or not payload.get("rows"):
            raise RuntimeError("DAM prices via Dordekha are unavailable")
        return (
            f"DAM via Dordekha check OK: {payload.get('count', len(payload['rows']))} "
            f"Chattogram rows, report date {payload.get('date') or 'unknown'}."
        )
    if kind == "openmeteo":
        rows = openmeteo.fetch_daily_outlook(OPENMETEO_PROBE_LAT, OPENMETEO_PROBE_LON)
        if not rows:
            raise RuntimeError("Open-Meteo weather is unavailable")
        return f"Open-Meteo check OK: {len(rows)} daily outlook rows for Dhaka."
    if kind == "worldbank":
        with _sync_client() as client:
            series = worldbank.fetch_indicator(
                WORLDBANK_PROBE_COUNTRY, WORLDBANK_PROBE_INDICATOR, 2020, 2024, client)
        if not series:
            raise RuntimeError("World Bank API returned no data for the probe indicator")
        return (
            f"Fetched {len(series)} yearly values of "
            f"{WORLDBANK_PROBE_INDICATOR} for {WORLDBANK_PROBE_COUNTRY}."
        )
    raise RuntimeError(f"No live check is configured for {kind}")


def sync_source(db: Session, row: models.ExternalDataSource) -> dict:
    """Check one source; returns the status dict the admin endpoint returns.

    Manual dataset sources report "manual" and leave last_sync_at
    untouched. Configured sources run a bounded live check: success
    records status ok + last_sync_at; failure records status error and
    leaves the previous successful sync time untouched. Network/API
    failure is recorded, never raised as a 500.
    """
    if row.kind in MANUAL_KINDS:
        return {"id": row.id, "name": row.name, "kind": row.kind, "status": "manual",
                "last_sync_at": row.last_sync_at,
                "message": "This source requires manual download; no automatic sync is implemented."}
    if row.kind not in CONFIGURED_KINDS:
        return {"id": row.id, "name": row.name, "kind": row.kind, "status": "manual",
                "last_sync_at": row.last_sync_at,
                "message": "This source requires manual download; no automatic sync is implemented."}

    try:
        message = _check_configured_source(row.kind)
    except Exception as exc:  # network/API failure: record it, do not raise 500
        detail = _redact_proxy(str(exc))
        row.status = "error"
        db.commit()
        return {"id": row.id, "name": row.name, "kind": row.kind, "status": "error",
                "last_sync_at": row.last_sync_at,
                "message": f"Sync failed: {detail}"}

    row.status = "ok"
    row.last_sync_at = datetime.utcnow()
    db.commit()
    return {"id": row.id, "name": row.name, "kind": row.kind, "status": "ok",
            "last_sync_at": row.last_sync_at, "message": message}
