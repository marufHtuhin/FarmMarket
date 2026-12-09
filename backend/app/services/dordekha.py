"""Division prices from Dordekha — the official DAM (Department of
Agricultural Marketing) daily prices, via a plain REST API, no key.

GET https://dordekha.pages.dev/api/v1/latest?district=<District> returns
the district's full latest snapshot in ONE call (122 rows for Dhaka,
75 for Chattogram on 2026-12-06): each row has the commodity (name_bn /
name_en), retail {min, max, avg, unit_bn}, wholesale, its own
price_date, a carried_forward flag and a citable per-row URL. Source of
the underlying data: DAM daily report (market.dam.gov.bd).

The public বাজারদর page shows Dhaka from the BazarDor feed (see
services/bazardor.py); the other seven divisions show this feed for
their capital district, as a fixed basket of common commodities matched
against the BazarDor product set where Dordekha carries them. A
division is ALWAYS labelled as its capital district's price — never as
a division-wide average.

Honesty rules (same as bazardor.py, stricter on dates): the snapshot
date and every row's own price_date are shown exactly as the API
returns them — the data lags (latest report was 2026-12-06), so the
page NEVER pretends the numbers are today's. A commodity missing from
a district's snapshot is simply omitted from that district's table —
never filled in from Dhaka, never interpolated, never a fixed %
markup. A zero retail avg (e.g. Tomato (Imported) in Dhaka) means "no
data" and is skipped. When the fetch fails — or the payload does not
look like the expected snapshot — get_district_prices() returns None
and the endpoint answers 503; the UI then shows the honest "live
price load hoyni" state.
"""
from __future__ import annotations

import logging
import threading
import time
from datetime import datetime, timezone

import httpx

logger = logging.getLogger(__name__)

DORDEKHA_BASE = "https://dordekha.pages.dev/api/v1/latest"
SOURCE = "DAM দৈনিক প্রতিবেদন via Dordekha (dordekha.pages.dev)"
TIMEOUT_S = 15
CACHE_TTL_S = 3600  # 1 hour, per district

# Capital district per division (English name as the Dordekha API takes
# it). Dhaka is NOT served from here — the prices page keeps the
# BazarDor table for Dhaka; these seven are the Dordekha divisions.
# Dordekha spells বরিশাল "Barisal" (verified live 8 Dec 2026: district
# "Barishal" -> HTTP 400, "Barisal" -> বরিশাল snapshot). The app's own
# display/hub spelling stays "Barishal"; only the upstream query uses
# "Barisal", and both spellings are accepted as input aliases below.
DIVISION_DISTRICTS = {
    "chattogram": "Chattogram",
    "khulna": "Khulna",
    "rajshahi": "Rajshahi",
    "barishal": "Barisal",
    "sylhet": "Sylhet",
    "rangpur": "Rangpur",
    "mymensingh": "Mymensingh",
}
DISTRICT_TO_DIVISION = {v.lower(): k for k, v in DIVISION_DISTRICTS.items()}
# App/display spelling -> same division (frontend sends "Barishal").
DISTRICT_TO_DIVISION["barishal"] = "barishal"
# Any accepted district spelling -> the exact upstream spelling.
DISTRICT_ALIASES = {name.lower(): name for name in DIVISION_DISTRICTS.values()}
DISTRICT_ALIASES["barishal"] = "Barisal"

# Bangla unit (as the API returns it) -> English unit for the en UI.
UNIT_EN = {
    "কিলোগ্রাম": "kg",
    "১ কেজি": "kg",
    "লিটার": "litre",
    "৫ লিটার": "5 litres",
    "১০ গ্রাম": "10 g",
    "১ পিছ": "1 pc",
    "৪ পিছ": "4 pcs",
    "১০০ পিছ": "100 pcs",
}

# Fixed basket, in display order: (key, candidate Dordekha name_en in
# priority order — first candidate present in the district snapshot with
# a retail avg > 0 wins). Exact matches only: "Tomato" must never match
# "Tomato (Imported)", and "Onion (local)" must never match
# "Onion (New)" unless the local row is absent.
BASKET: list[tuple[str, list[str]]] = [
    ("alu", ["Potato (Local)", "Potato (Holland) - White (New)"]),
    ("peyaj", ["Onion (local)", "Onion (New)"]),
    ("roshun", ["Garlic (local) - Big Size", "Garlic (Imported)"]),
    ("ada", ["Ginger (local) - New", "Ginger (Imported)"]),
    ("kacha-moric", ["Green Chili (Local)"]),
    ("tomato", ["Tomato"]),
    ("begun", ["Brinjal - Ordinary Quality", "Brinjal - Superior Quality"]),
    ("fulkopi", ["Cauliflower"]),
    ("gajor", ["Carrot"]),
    ("shosha", ["Cucumber-Local", "Cucumber-Hybrid"]),
    ("lau", ["Lao (Bottle Gourd)"]),
    ("pepe", ["Green Papaya", "Ripe Papaya (big)"]),
    ("korola", ["Karalla", "Uchehhe (Bitter Gourd)"]),
    ("dherosh", ["Lady`s Finger (Okra)"]),
    ("chal", ["Rice - Aman - Medium", "Rice - Aman - Coarse", "Rice - Aman-Fine"]),
    ("mosur-dal", ["Masur (Imported) ordinary", "Masur (Imported) Superior quality",
                   "Lentils - Desi-Whole"]),
    ("sorishar-tel", ["Mustard Oil (Local) - Ordinary"]),
    ("apel", ["Apple"]),
    ("angur", ["Grapes"]),
    ("komola", ["Orange"]),
    ("kola", ["Banana-Sagar (ordinary)", "Banana-Sabri (ordinary)"]),
    ("murgi", ["Broiler chicken", "Sonali Chicken"]),
    ("goru", ["Beef"]),
    ("dim", ["Egg Farm-Red", "Egg Farm-White"]),
    ("rui", ["Ruhi (Local) - small (1.50-2.00 kg)",
             "Ruhi (Local) - medium (2.50-4.50 kg)"]),
    ("telapiya", ["Telapia/Nilotica"]),
]

_lock = threading.Lock()
_cache: dict[str, dict] = {}
_cached_at: dict[str, float] = {}


def clear_dordekha_cache() -> None:
    """Drop all cached district payloads (used by tests)."""
    global _cache, _cached_at
    with _lock:
        _cache = {}
        _cached_at = {}


def _normalize(raw: object, district: str) -> dict | None:
    """Validate + slim one district snapshot into the basket rows.

    Returns None when the payload is not a snapshot dict with a prices
    list — a changed upstream shape must surface as "unavailable",
    never as a half-parsed table. An empty basket (no candidate matched)
    is also None: a table with zero real rows is not a table.
    """
    if not isinstance(raw, dict):
        return None
    prices = raw.get("prices")
    if not isinstance(prices, list) or not prices:
        return None
    by_name: dict[str, dict] = {}
    for p in prices:
        if not isinstance(p, dict):
            continue
        name_en = ((p.get("commodity") or {}).get("name_en") or "").strip()
        if name_en and name_en not in by_name:
            by_name[name_en] = p
    rows = []
    for key, candidates in BASKET:
        picked = None
        for cand in candidates:
            p = by_name.get(cand)
            if p is None:
                continue
            retail = p.get("retail") or {}
            try:
                avg = float(retail.get("avg"))
            except (TypeError, ValueError):
                continue
            if avg > 0:
                picked = (p, retail, avg)
                break
        if picked is None:
            continue  # commodity absent in this district — omit, never invent
        p, retail, avg = picked
        try:
            name_bn = str((p.get("commodity") or {})["name_bn"]).strip()
            unit_bn = str(retail.get("unit_bn") or "কিলোগ্রাম").strip()
            price_date = str(p.get("price_date") or "").strip()
            row_min = float(retail.get("min"))
            row_max = float(retail.get("max"))
            url = str(p.get("url") or "").strip()
        except (KeyError, TypeError, ValueError):
            continue
        if not name_bn or not price_date:
            continue
        rows.append({
            "key": key,
            "commodity_id": p.get("commodity_id"),
            "name_bn": name_bn,
            "name_en": ((p.get("commodity") or {}).get("name_en") or "").strip(),
            "retail_avg": avg,
            "retail_min": row_min,
            "retail_max": row_max,
            "unit_bn": unit_bn,
            "unit_en": UNIT_EN.get(unit_bn, unit_bn),
            "price_date": price_date,
            "url": url,
        })
    if not rows:
        return None
    return {
        "source": SOURCE,
        "fetched_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        # Header date = newest actual row price_date. The snapshot
        # "date" can be newer than every carried-forward row (SQA
        # 9 Dec: header 8 Dec, rows 2 Dec) — never cite a date the
        # rows themselves do not carry.
        "date": max(r["price_date"] for r in rows),
        "district": district,
        "district_bn": str(raw.get("district") or district).strip(),
        "rows": rows,
        "count": len(rows),
    }


def get_district_prices(district: str) -> dict | None:
    """One district's basket prices (1h server cache per district) or
    None when unavailable. `district` is the English district name the
    Dordekha API takes (e.g. "Chattogram")."""
    # Canonicalise known aliases (Barishal -> Barisal) so the upstream
    # query and the cache key always use Dordekha's own spelling.
    key = DISTRICT_ALIASES.get((district or "").strip().lower(),
                               (district or "").strip())
    if not key:
        return None
    with _lock:
        if key in _cache and time.time() - _cached_at.get(key, 0) < CACHE_TTL_S:
            return _cache[key]
    try:
        resp = httpx.get(DORDEKHA_BASE, params={"district": key},
                         timeout=TIMEOUT_S, headers={"Accept": "application/json"})
        resp.raise_for_status()
        payload = _normalize(resp.json(), key)
    except Exception as exc:  # noqa: BLE001 - any fetch/parse failure = unavailable
        logger.warning("Dordekha fetch failed for %s: %s: %s", key,
                       type(exc).__name__, exc)
        return None
    if payload is None:
        logger.warning("Dordekha payload failed validation for %s; treating as unavailable", key)
        return None
    with _lock:
        _cache[key] = payload
        _cached_at[key] = time.time()
    return payload
