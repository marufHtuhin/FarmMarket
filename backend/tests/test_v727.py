"""Krishi Bondhu live prices (v7.27): the assistant quotes the LIVE
BazarDor feed, never stored (demo) PriceRecord rows.

The feed is stubbed here (monkeypatched get_prices) — no test may hit
the real upstream.
"""
import pytest

from conftest import register
from app.services import openrouter_assistant as GA
from app.services import rag

_FORBIDDEN = ("demo", "ডেমো", "illustrative", "Illustrative")


def _canned(*products):
    return {"source": "openapi.programming-hero.com/api/bazardor",
            "fetched_at": "2026-12-07T09:00:00+00:00",
            "count": len(products), "products": list(products)}


def _row(slug, name_bn, today, yesterday, unit="kg", change_dir="flat",
         change_pct=0):
    return {"id": 1, "slug": slug, "name_bn": name_bn, "category": "sobji",
            "category_bn": "সবজি", "unit": unit, "today": today,
            "yesterday": yesterday, "last_week": today, "last_month": today,
            "change_dir": change_dir, "change_pct": change_pct}


@pytest.fixture(autouse=True)
def _no_key(monkeypatch):
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    monkeypatch.setattr("app.services.dordekha.get_district_prices",
                        lambda district: None)
    GA.reset_limiter()
    GA.LAST_OPENROUTER_ERROR.clear()
    yield
    GA.reset_limiter()
    GA.LAST_OPENROUTER_ERROR.clear()


@pytest.fixture
def live_feed(monkeypatch):
    """Stub the BazarDor fetch with 5 products; returns the payload."""
    payload = _canned(
        _row("alu", "আলু", 30, 32, change_dir="down", change_pct=6.3),
        _row("peyaj", "পেঁয়াজ", 54, 48, change_dir="up", change_pct=12.5),
        _row("sorishar-tel", "সরিষার তেল", 192, 188, unit="litre",
             change_dir="up", change_pct=2.1),
        _row("dim", "ডিম", 158, 155, unit="dozen", change_dir="up",
             change_pct=1.9),
        _row("begun", "বেগুন", 44, 42, change_dir="up", change_pct=4.8),
    )
    monkeypatch.setattr("app.services.bazardor.get_prices", lambda: payload)
    return payload


def _assert_no_demo(text):
    lowered = text.lower()
    for word in _FORBIDDEN:
        assert word.lower() not in lowered, f"forbidden word {word!r} in reply"


# --- live_price_context matching -------------------------------------------

def test_live_context_bangla_and_banglish_and_english(live_feed):
    assert rag.live_price_context("আলুর দাম কত")["rows"][0]["product_name"] == "আলু"
    assert rag.live_price_context("alu price")["rows"][0]["product_name"] == "আলু"
    assert rag.live_price_context("potato price")["rows"][0]["product_name"] == "আলু"
    assert rag.live_price_context("peyajer dam koto")["rows"][0]["product_name"] == "পেঁয়াজ"
    assert rag.live_price_context("sorishar tel er dam koto")["rows"][0]["product_name"] == "সরিষার তেল"
    assert rag.live_price_context("egg price")["rows"][0]["product_name"] == "ডিম"
    ctx = rag.live_price_context("আলু আর পেঁয়াজের দাম কত")
    assert [r["product_name"] for r in ctx["rows"]] == ["আলু", "পেঁয়াজ"]
    assert ctx["price_asked"] is True


def test_live_context_no_false_positive_substrings(live_feed):
    # "alu" must not match "value"; "ada" must not match "salad".
    assert rag.live_price_context("what is the value of my crop?")["rows"] == []
    assert rag.live_price_context("how to make a salad?")["rows"] == []
    # "কতদিনে" (in how many days) is not a price question, even though
    # it contains "কত" and names a product.
    ctx = rag.live_price_context("কতদিনে আলু হবে?")
    assert ctx["price_asked"] is False
    # ...while a bare "কত" with a product is.
    assert rag.live_price_context("আলু কত?")["price_asked"] is True


def test_live_context_feed_down_reports_unavailable(monkeypatch):
    monkeypatch.setattr("app.services.bazardor.get_prices", lambda: None)
    ctx = rag.live_price_context("আলুর দাম কত")
    assert ctx == {"available": False,
                   "source": "openapi.programming-hero.com/api/bazardor",
                   "fetched_at": None, "rows": [], "price_asked": True}


def test_live_context_unrelated_question_makes_no_fetch(monkeypatch):
    def _boom():
        raise AssertionError("live feed must not be consulted here")

    monkeypatch.setattr("app.services.bazardor.get_prices", _boom)
    ctx = rag.live_price_context("What is the capital of France?")
    assert ctx["rows"] == [] and ctx["price_asked"] is False


# --- template replies -------------------------------------------------------

def test_template_reply_quotes_live_price_and_source(live_feed):
    ctx = rag.live_price_context("আলুর দাম কত")
    reply = GA.template_reply("আলুর দাম কত", "bn", [], ctx)
    assert "৩০" in reply  # live today price, Bangla digits
    assert "৩২" in reply  # yesterday, for context
    assert "BazarDor" in reply
    assert "2026-12-07" in reply  # data date
    assert "আজকের লাইভ বাজারদর" in reply
    _assert_no_demo(reply)
    en = GA.template_reply("alu price", "en", [], rag.live_price_context("alu price"))
    assert "30" in en and "BazarDor" in en
    _assert_no_demo(en)


def test_template_reply_feed_down_is_honest_and_quotes_no_price(monkeypatch):
    monkeypatch.setattr("app.services.bazardor.get_prices", lambda: None)
    ctx = rag.live_price_context("আলুর দাম কত")
    reply = GA.template_reply("আলুর দাম কত", "bn", [], ctx)
    assert "পাওয়া যাচ্ছে না" in reply
    assert "৩০" not in reply and "30" not in reply
    assert "৫৪" not in reply and "54" not in reply
    _assert_no_demo(reply)


def test_template_reply_item_not_in_feed_is_honest(live_feed):
    ctx = rag.live_price_context("টমেটোর দাম কত")
    assert ctx["available"] is False and ctx["rows"] == []
    assert ctx["unavailable_product"] == "tomato"
    reply = GA.template_reply("টমেটোর দাম কত", "bn", [], ctx)
    assert "পাওয়া যায়নি" in reply
    _assert_no_demo(reply)


def test_template_reply_non_price_question_has_no_price_section(monkeypatch):
    monkeypatch.setattr("app.services.bazardor.get_prices", lambda: None)
    ctx = rag.live_price_context("আলু চাষ কিভাবে করব?")
    assert ctx["price_asked"] is False
    reply = GA.template_reply("আলু চাষ কিভাবে করব?", "bn", [], ctx)
    # The no-notes line ("কোনো নোট পাওয়া যায়নি") shares words with the
    # no-match line, so assert the full no-match sentence is absent.
    assert "এই পণ্যের লাইভ দাম এই মুহূর্তে পাওয়া যায়নি।" not in reply
    assert "লাইভ বাজারদর এখন পাওয়া যাচ্ছে না" not in reply


# --- OpenRouter prompt ------------------------------------------------------

def test_openrouter_prompt_live_and_unavailable(monkeypatch, live_feed):
    prompt = GA._openrouter_prompt("আলুর দাম কত", "bn",
                                   rag.live_price_context("আলুর দাম কত"))
    assert "Live market prices" in prompt
    assert "৩০" in prompt and "BazarDor" in prompt
    assert "Stored" not in prompt
    _assert_no_demo(prompt)
    monkeypatch.setattr("app.services.bazardor.get_prices", lambda: None)
    down = GA._openrouter_prompt("আলুর দাম কত", "bn",
                                 rag.live_price_context("আলুর দাম কত"))
    assert "unavailable" in down
    assert "Do not quote any price" in down
    assert "৩০" not in down and "30" not in down


# --- endpoints --------------------------------------------------------------

def test_chat_endpoint_feed_down_is_honest(client, db, monkeypatch):
    monkeypatch.setattr("app.services.bazardor.get_prices", lambda: None)
    farmer = register(client, "f@x.t", "farmer")
    r = client.post("/api/v1/assistant/chat", headers=farmer,
                    json={"message": "আলুর দাম কত", "language": "bn"})
    assert r.status_code == 200, r.text
    reply = r.json()["reply"]
    assert r.json()["mode"] == "template"
    assert "পাওয়া যাচ্ছে না" in reply
    assert "৩০" not in reply and "30" not in reply
    _assert_no_demo(reply)


def test_chat_stream_quotes_live_price(client, db, live_feed):
    import json

    farmer = register(client, "f@x.t", "farmer")
    with client.stream("POST", "/api/v1/assistant/chat/stream",
                       headers=farmer,
                       json={"message": "পেঁয়াজের দাম কত", "language": "bn"}) as r:
        assert r.status_code == 200, r.text
        body = r.read().decode()
    # SSE data lines are JSON-escaped, so decode them before asserting.
    texts = []
    for line in body.splitlines():
        line = line.strip()
        if line.startswith("data:"):
            try:
                texts.append(json.loads(line[5:].strip()).get("text", ""))
            except ValueError:
                pass
    reply = "".join(texts)
    assert "৫৪" in reply  # live পেঁয়াজ price
    assert "BazarDor" in reply
    _assert_no_demo(reply)
