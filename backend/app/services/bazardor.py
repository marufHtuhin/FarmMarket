"""Live Bangladeshi market prices from the Programming Hero BazarDor open API.

GET https://openapi.programming-hero.com/api/bazardor/products — no key
needed. Returns a bare JSON list of 33 products in 8 categories (চাল,
ডাল, তেল, সবজি, মাছ, মাংস, ডিম-দুধ, মসলা), each with today / yesterday /
lastWeek / lastMonth prices and a change {dir, pct}. The public prices
page reads this through GET /api/v1/prices/bazardor — the backend fetches
server-side and caches for 1h, so a slow or down upstream never blocks
the page.

Honesty rule: the upstream carries NO date field, so "data date" is the
server fetch date (fetched_at). When the fetch fails — or the payload
does not look like the expected list — get_prices() returns None and the
endpoint answers 503; the UI then shows the honest "live price load
hoyni" state. Synthetic / admin-entered numbers are NEVER substituted
here: this feed is only ever the live API or nothing.
"""
from __future__ import annotations

import logging
import threading
import time
from datetime import datetime, timezone

import httpx

logger = logging.getLogger(__name__)

BAZARDOR_URL = "https://openapi.programming-hero.com/api/bazardor/products"
SOURCE = "openapi.programming-hero.com/api/bazardor"
TIMEOUT_S = 15
CACHE_TTL_S = 3600  # 1 hour

_lock = threading.Lock()
_cache: dict | None = None
_cached_at: float = 0.0


def clear_bazardor_cache() -> None:
    """Drop the cached payload (used by tests)."""
    global _cache, _cached_at
    with _lock:
        _cache = None
        _cached_at = 0.0


def _normalize(raw: object) -> dict | None:
    """Validate + slim the upstream list into the shape the UI renders.

    Returns None when the payload is not a list of product dicts with the
    fields the page needs — a changed upstream shape must surface as
    "unavailable", never as a half-parsed table.
    """
    if not isinstance(raw, list) or not raw:
        return None
    products = []
    for p in raw:
        if not isinstance(p, dict):
            return None
        try:
            name_bn = str(p["nameBn"]).strip()
            category = str(p["category"]).strip()
            category_bn = str(p.get("categoryNameBn") or category).strip()
            unit = str(p.get("unit") or "kg").strip()
            today = float(p["today"])
            yesterday = float(p["yesterday"])
            last_week = float(p["lastWeek"])
            last_month = float(p["lastMonth"])
            change = p.get("change") or {}
            change_dir = str(change.get("dir") or "flat").strip().lower()
            if change_dir not in ("up", "down", "flat"):
                change_dir = "flat"
            change_pct = float(change.get("pct") or 0)
        except (KeyError, TypeError, ValueError):
            return None
        if not name_bn or not category:
            return None
        products.append({
            "id": p.get("id"),
            "slug": str(p.get("slug") or "").strip(),
            "name_bn": name_bn,
            "category": category,
            "category_bn": category_bn,
            "unit": unit,
            "today": today,
            "yesterday": yesterday,
            "last_week": last_week,
            "last_month": last_month,
            "change_dir": change_dir,
            "change_pct": change_pct,
        })
    return {
        "source": SOURCE,
        "fetched_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "products": products,
        "count": len(products),
    }


def get_prices() -> dict | None:
    """Live BazarDor prices (1h server cache) or None when unavailable."""
    global _cache, _cached_at
    with _lock:
        if _cache is not None and time.time() - _cached_at < CACHE_TTL_S:
            return _cache
    try:
        resp = httpx.get(BAZARDOR_URL, timeout=TIMEOUT_S,
                         headers={"Accept": "application/json"})
        resp.raise_for_status()
        payload = _normalize(resp.json())
    except Exception as exc:  # noqa: BLE001 - any fetch/parse failure = unavailable
        logger.warning("BazarDor fetch failed: %s: %s", type(exc).__name__, exc)
        return None
    if payload is None:
        logger.warning("BazarDor payload failed validation; treating as unavailable")
        return None
    with _lock:
        _cache = payload
        _cached_at = time.time()
    return payload
