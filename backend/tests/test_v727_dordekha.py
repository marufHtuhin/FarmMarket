"""v7.27 (Part E) tests: Dordekha division prices.

- Service normalisation of a canned /latest snapshot: basket picks
  (exact name match — "Tomato" never matches "Tomato (Imported)",
  zero-avg rows skipped, fallback candidates, per-row price_date kept
  exactly, unit_bn -> unit_en mapping), 1h per-district cache,
  failure modes -> None.
- GET /prices/dordekha endpoint: 200 for a served capital district,
  400 for anything else (incl. Dhaka, which keeps the BazarDor table),
  503 when the upstream is down — never invented division prices.
"""
import httpx
import pytest

from app.services import dordekha


@pytest.fixture(autouse=True)
def _fresh_dordekha_cache():
    dordekha.clear_dordekha_cache()
    yield
    dordekha.clear_dordekha_cache()


def _row(cid, name_en, name_bn, avg, unit_bn="কিলোগ্রাম", date="2026-12-06",
         mn=None, mx=None):
    return {
        "commodity_id": cid,
        "commodity": {"name_bn": name_bn, "name_en": name_en},
        "retail": {"min": mn if mn is not None else avg - 2,
                   "max": mx if mx is not None else avg + 2,
                   "avg": avg, "unit": 2, "unit_bn": unit_bn},
        "wholesale": {"min": 0, "max": 0, "avg": 0},
        "price_date": date,
        "carried_forward": False,
        "anomaly": None,
        "url": f"https://dordekha.pages.dev/price/x-{cid}/dhaka/{date}",
    }


SNAPSHOT = {
    "district_id": 47, "district": "ঢাকা", "date": "2026-12-06", "count": 9,
    "prices": [
        _row(602, "Rice - Aman - Medium", "চাল -আমন - মাঝারী", 56),
        _row(831, "Onion (local)", "পেঁয়াজ- দেশীয়", 53),
        _row(833, "Onion (New)", "পেঁয়াজ", 38, date="2026-12-02"),
        _row(943, "Potato (Local)", "আলু - দেশি", 25),
        _row(981, "Tomato", "টমেটো", 125),
        _row(983, "Tomato (Imported)", "টমেটো - আমদানি", 0, date="2026-11-16"),
        _row(2998, "Broiler chicken", "মুরগি - ব্রয়লার", 153),
        _row(682, "Egg Farm-Red", "ডিম - ফার্ম লাল", 45, unit_bn="৪ পিছ"),
        _row(816, "Mustard Oil (Local) - Ordinary", "সরিষার তেল - দেশি", 230,
             unit_bn="লিটার"),
        _row(928, "Ripe Papaya (big)", "পেঁপে - পাকা বড়", 65),
        {"commodity_id": 999, "commodity": {"name_bn": "ভাঙা", "name_en": "Broken"},
         "retail": None, "price_date": "2026-12-06"},
    ],
}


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
    def _get(url, params=None, timeout=None, headers=None):
        calls.append((url, params))
        return _Resp(payload, status)
    return _get


def test_dordekha_normalises_snapshot(monkeypatch):
    calls = []
    monkeypatch.setattr(dordekha.httpx, "get", _fake_get(SNAPSHOT, calls))
    out = dordekha.get_district_prices("Chattogram")
    assert out is not None
    assert out["district"] == "Chattogram"
    assert out["date"] == "2026-12-06"  # snapshot date, exactly as reported
    assert "DAM" in out["source"] and "Dordekha" in out["source"]
    by_key = {r["key"]: r for r in out["rows"]}
    # Local onion wins over the (older, cheaper) new onion.
    assert by_key["peyaj"]["retail_avg"] == 53.0
    assert by_key["peyaj"]["price_date"] == "2026-12-06"
    # Exact match: Tomato (125) — the zero-avg imported row is skipped,
    # never picked as a fallback.
    assert by_key["tomato"]["retail_avg"] == 125.0
    assert by_key["tomato"]["retail_min"] == 123.0
    assert by_key["tomato"]["retail_max"] == 127.0
    # Fallback candidate: no Green Papaya in the snapshot, Ripe Papaya used.
    assert by_key["pepe"]["retail_avg"] == 65.0
    # Units map to English for the en UI; Bangla stays as the API sent it.
    assert by_key["dim"]["unit_bn"] == "৪ পিছ" and by_key["dim"]["unit_en"] == "4 pcs"
    assert by_key["sorishar-tel"]["unit_bn"] == "লিটার"
    assert by_key["sorishar-tel"]["unit_en"] == "litre"
    assert by_key["alu"]["unit_en"] == "kg"
    # Citable per-row URL survives.
    assert by_key["alu"]["url"].startswith("https://dordekha.pages.dev/price/")
    # Basket order is kept (alu before peyaj before tomato).
    keys = [r["key"] for r in out["rows"]]
    assert keys.index("alu") < keys.index("peyaj") < keys.index("tomato")
    # One call, district passed as a query param.
    assert calls == [(dordekha.DORDEKHA_BASE, {"district": "Chattogram"})]


def test_dordekha_absent_commodity_is_omitted_not_invented(monkeypatch):
    # A district whose snapshot has only potatoes: the table is potatoes
    # only — no Dhaka numbers, no markup, no filler rows.
    snap = {"district": "খুলনা", "date": "2026-12-06",
            "prices": [_row(943, "Potato (Local)", "আলু - দেশি", 30)]}
    monkeypatch.setattr(dordekha.httpx, "get", _fake_get(snap, []))
    out = dordekha.get_district_prices("Khulna")
    assert out is not None
    assert out["count"] == 1
    assert out["rows"][0]["key"] == "alu"
    assert out["rows"][0]["retail_avg"] == 30.0


def test_dordekha_caches_per_district_for_an_hour(monkeypatch):
    calls = []
    monkeypatch.setattr(dordekha.httpx, "get", _fake_get(SNAPSHOT, calls))
    first = dordekha.get_district_prices("Chattogram")
    second = dordekha.get_district_prices("Chattogram")
    assert first == second
    assert len(calls) == 1
    # A different district is a different cache entry (and a new fetch).
    dordekha.get_district_prices("Khulna")
    assert len(calls) == 2


def test_dordekha_failures_return_none(monkeypatch):
    def _boom(url, params=None, timeout=None, headers=None):
        raise httpx.ConnectError("down", request=None)

    monkeypatch.setattr(dordekha.httpx, "get", _boom)
    assert dordekha.get_district_prices("Chattogram") is None
    monkeypatch.setattr(dordekha.httpx, "get",
                        _fake_get({"error": "x"}, [], status=500))
    assert dordekha.get_district_prices("Chattogram") is None
    # Malformed payloads: no prices list, empty list, no basket match.
    for bad in ({"not": "a snapshot"}, {"prices": []},
                {"prices": [_row(1, "Unrelated Thing", "অন্য", 10)]}):
        monkeypatch.setattr(dordekha.httpx, "get", _fake_get(bad, []))
        assert dordekha.get_district_prices("Chattogram") is None, bad


def test_dordekha_endpoint_serves_district(client, monkeypatch):
    import app.routers.prices as prices_router

    monkeypatch.setattr(
        prices_router.dordekha, "get_district_prices",
        lambda d: {"source": dordekha.SOURCE, "fetched_at": "2026-12-07T10:00:00+00:00",
                   "date": "2026-12-06", "district": d, "district_bn": "চট্টগ্রাম",
                   "rows": [{"key": "alu", "name_bn": "আলু - দেশি",
                             "retail_avg": 24, "retail_min": 22, "retail_max": 26,
                             "unit_bn": "কিলোগ্রাম", "unit_en": "kg",
                             "price_date": "2026-12-06",
                             "url": "https://dordekha.pages.dev/price/x"}], "count": 1})
    r = client.get("/api/v1/prices/dordekha", params={"district": "Chattogram"})
    assert r.status_code == 200, r.text
    assert r.json()["district"] == "Chattogram"
    assert r.json()["date"] == "2026-12-06"
    assert r.json()["rows"][0]["retail_avg"] == 24


def test_dordekha_endpoint_rejects_unserved_districts(client, monkeypatch):
    # Dhaka keeps the BazarDor table — it is not a Dordekha district here.
    for district in ("Dhaka", "Bogura", "NoSuchPlace", ""):
        r = client.get("/api/v1/prices/dordekha", params={"district": district})
        assert r.status_code == 400, (district, r.text)


def test_dordekha_endpoint_503_when_upstream_down(client, monkeypatch):
    import app.routers.prices as prices_router

    monkeypatch.setattr(prices_router.dordekha, "get_district_prices",
                        lambda d: None)
    r = client.get("/api/v1/prices/dordekha", params={"district": "Khulna"})
    assert r.status_code == 503, r.text


def test_division_district_mappings_match_dordekha_spellings():
    """v7.33: Dordekha rejects "Barishal" (HTTP 400 live) and accepts
    "Barisal" for বরিশাল; the other six capital spellings verified live
    8 Dec 2026. App/display spelling "Barishal" stays an input alias."""
    assert dordekha.DIVISION_DISTRICTS == {
        "chattogram": "Chattogram",
        "khulna": "Khulna",
        "rajshahi": "Rajshahi",
        "barishal": "Barisal",
        "sylhet": "Sylhet",
        "rangpur": "Rangpur",
        "mymensingh": "Mymensingh",
    }
    assert dordekha.DISTRICT_TO_DIVISION["barishal"] == "barishal"
    assert dordekha.DISTRICT_TO_DIVISION["barisal"] == "barishal"


def test_dordekha_barishal_alias_queries_barisal_upstream(monkeypatch):
    calls = []
    snap = {"district": "বরিশাল", "date": "2026-12-07",
            "prices": [_row(943, "Potato (Local)", "আলু - দেশি", 30,
                            date="2026-12-02")]}
    monkeypatch.setattr(dordekha.httpx, "get", _fake_get(snap, calls))
    out = dordekha.get_district_prices("Barishal")
    assert out is not None
    assert out["district"] == "Barisal"
    assert out["district_bn"] == "বরিশাল"
    assert out["rows"][0]["retail_avg"] == 30.0
    assert calls == [(dordekha.DORDEKHA_BASE, {"district": "Barisal"})]
    # Canonical spelling hits the same cache entry (no second fetch).
    assert dordekha.get_district_prices("Barisal") == out
    assert len(calls) == 1


def test_dordekha_endpoint_barishal_and_barisal_both_serve(client, monkeypatch):
    import app.routers.prices as prices_router

    seen = []

    def _fake(district):
        seen.append(district)
        return {"source": dordekha.SOURCE,
                "fetched_at": "2026-12-08T10:00:00+00:00",
                "date": "2026-12-07", "district": district,
                "district_bn": "বরিশাল",
                "rows": [{"key": "alu", "name_bn": "আলু - দেশি",
                          "retail_avg": 30, "retail_min": 28, "retail_max": 32,
                          "unit_bn": "কিলোগ্রাম", "unit_en": "kg",
                          "price_date": "2026-12-02",
                          "url": "https://dordekha.pages.dev/price/x"}],
                "count": 1}

    monkeypatch.setattr(prices_router.dordekha, "get_district_prices", _fake)
    for spelling in ("Barishal", "Barisal", "barishal"):
        r = client.get("/api/v1/prices/dordekha", params={"district": spelling})
        assert r.status_code == 200, (spelling, r.text)
        assert r.json()["district_bn"] == "বরিশাল"
    # Router always passes Dordekha's own spelling upstream.
    assert seen == ["Barisal", "Barisal", "Barisal"]


def test_dordekha_header_date_is_newest_row_date_not_snapshot(monkeypatch):
    # SQA 9 Dec: snapshot date 8 Dec, every row carried from 2 Dec —
    # header must cite 2 Dec, the date the rows actually carry.
    snap = {"district": "বরিশাল", "date": "2026-12-08",
            "prices": [_row(943, "Potato (Local)", "আলু - দেশি", 30, date="2026-12-02"),
                       _row(981, "Tomato", "টমেটো", 90, date="2026-12-01")]}
    monkeypatch.setattr(dordekha.httpx, "get", _fake_get(snap, []))
    out = dordekha.get_district_prices("Barishal")
    assert out is not None
    assert out["date"] == "2026-12-02"
