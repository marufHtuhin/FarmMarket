"""v7.34: exact tomato pricing — Dordekha/DAM row or honest unavailable,
never potato/unrelated substitution; false-positive product matching."""
import pytest

from app.services import openrouter_assistant as GA
from app.services import rag

_BAZARDOR = {
    "source": "openapi.programming-hero.com/api/bazardor",
    "fetched_at": "2026-12-08T09:00:00+00:00",
    "count": 3,
    "products": [
        {"id": 1, "slug": "alu", "name_bn": "আলু", "category": "sobji",
         "category_bn": "সবজি", "unit": "kg", "today": 30, "yesterday": 32,
         "last_week": 28, "last_month": 26, "change_dir": "down",
         "change_pct": 6.3},
        {"id": 2, "slug": "miniket-chal", "name_bn": "মিনিকেট চাল",
         "category": "chal", "category_bn": "চাল", "unit": "kg",
         "today": 72, "yesterday": 72, "last_week": 72, "last_month": 72,
         "change_dir": "flat", "change_pct": 0},
        {"id": 3, "slug": "rui-mach", "name_bn": "রুই মাছ",
         "category": "mach", "category_bn": "মাছ", "unit": "kg",
         "today": 350, "yesterday": 340, "last_week": 340,
         "last_month": 340, "change_dir": "up", "change_pct": 2.9},
    ],
}

_DORDEKHA_DHAKA = {
    "source": "DAM দৈনিক প্রতিবেদন via Dordekha (dordekha.pages.dev)",
    "fetched_at": "2026-12-08T09:00:00+00:00",
    "date": "2026-12-07",
    "district": "Dhaka",
    "district_bn": "ঢাকা",
    "rows": [
        {"key": "alu", "commodity_id": 1, "name_bn": "আলু",
         "name_en": "Potato (Local)", "retail_avg": 28, "retail_min": 25,
         "retail_max": 30, "unit_bn": "কিলোগ্রাম", "unit_en": "kg",
         "price_date": "2026-12-07", "url": "https://example.test/alu"},
        {"key": "tomato", "commodity_id": 2, "name_bn": "টমেটো",
         "name_en": "Tomato", "retail_avg": 80, "retail_min": 70,
         "retail_max": 90, "unit_bn": "কিলোগ্রাম", "unit_en": "kg",
         "price_date": "2026-12-07", "url": "https://example.test/tomato"},
    ],
    "count": 2,
}


@pytest.fixture(autouse=True)
def _feeds(monkeypatch):
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    monkeypatch.setattr("app.services.bazardor.get_prices", lambda: _BAZARDOR)
    monkeypatch.setattr("app.services.dordekha.get_district_prices",
                        lambda district: _DORDEKHA_DHAKA if district == "Dhaka" else None)
    GA.reset_limiter()
    yield
    GA.reset_limiter()


def test_tomato_bangla_returns_exact_dam_row_not_potato():
    ctx = rag.live_price_context("বাংলায় টমেটোর দাম কেমন যাবে?")
    assert [r["product_name"] for r in ctx["rows"]] == ["টমেটো"]
    assert ctx["rows"][0]["price_per_unit"] == 80
    assert ctx["source_kind"] == "dordekha"
    assert ctx["district_bn"] == "ঢাকা"
    assert ctx["date"] == "2026-12-07"
    reply = GA.template_reply("টমেটোর দাম কেমন যাবে?", "bn", [], ctx)
    assert "টমেটো" in reply and "৮০" in reply
    assert "আলু" not in reply and "৩০" not in reply
    assert "DAM" in reply and "ঢাকা" in reply and "2026-12-07" in reply
    assert "demo" not in reply.lower() and "illustrative" not in reply.lower()


def test_tomato_english_returns_exact_dam_row_not_potato():
    ctx = rag.live_price_context("What is the tomato price?")
    assert [r["product_name"] for r in ctx["rows"]] == ["টমেটো"]
    reply = GA.template_reply("What is the tomato price?", "en", [], ctx)
    assert "Tomato" in reply and "80" in reply
    assert "Potato" not in reply and "আলু" not in reply
    assert "DAM" in reply and "Dhaka" in reply and "2026-12-07" in reply
    prompt = GA._openrouter_prompt("What is the tomato price?", "en", ctx)
    assert "exact matched product only" in prompt
    assert "not a future-price guarantee" in prompt
    assert "Potato" not in prompt and "আলু" not in prompt


def test_tomato_unavailable_is_explicit_never_substituted(monkeypatch):
    monkeypatch.setattr("app.services.dordekha.get_district_prices",
                        lambda district: None)
    for query, lang, needle in [
        ("টমেটোর দাম কত?", "bn", "টমেটোর লাইভ দাম এই মুহূর্তে পাওয়া যায়নি।"),
        ("tomato price", "en", "No live tomato price is available right now."),
    ]:
        ctx = rag.live_price_context(query)
        assert ctx["rows"] == []
        assert ctx["unavailable_product"] == "tomato"
        reply = GA.template_reply(query, lang, [], ctx)
        assert needle in reply
        assert "আলু" not in reply and "Potato" not in reply
        assert "৩০" not in reply and "30" not in reply
        assert "illustrative" not in reply.lower()
        prompt = GA._openrouter_prompt(query, lang, ctx)
        assert "do not substitute potato" in prompt.lower()


def test_tomato_storage_question_gets_no_price_section(monkeypatch):
    def _boom(district):
        raise AssertionError("price feed must not be consulted")

    monkeypatch.setattr("app.services.dordekha.get_district_prices", _boom)
    ctx = rag.live_price_context("How do I store tomatoes?")
    assert ctx["price_asked"] is False and ctx["rows"] == []


def test_product_matching_false_positives():
    # চালু (started) is not চাল (rice); machine is not mach (fish);
    # generic fragments alone do not identify a product.
    assert rag.live_price_context("চালু করার দাম কত?")["rows"] == []
    assert rag.live_price_context("machine price")["rows"] == []
    assert rag.live_price_context("mach price")["rows"] == []
    assert rag.live_price_context("tel price")["rows"] == []
    # Exact forms still match.
    assert rag.live_price_context("আলুর দাম কত")["rows"][0]["product_name"] == "আলু"
    assert rag.live_price_context("rui mach price")["rows"][0]["product_name"] == "রুই মাছ"
