"""Krishi Bondhu assistant (Phase 5) tests: chat + conversations + RAG.

No real OpenRouter key exists in this environment, so most chat tests exercise
the template fallback; the OpenRouter path is covered with a mocked httpx
client (fake key + canned 200s), never a live call.
"""
import pytest

from conftest import register
from app import models
from app.services import openrouter_assistant as GA
from app.services import rag


# Canned live BazarDor payload (v7.27): the assistant's price context
# comes from the live feed, so tests stub get_prices() instead of the
# network — no test may depend on the real upstream.
_BAZARDOR_CANNED = {
    "source": "openapi.programming-hero.com/api/bazardor",
    "fetched_at": "2026-12-07T09:00:00+00:00",
    "count": 3,
    "products": [
        {"id": 12, "slug": "alu", "name_bn": "আলু", "category": "sobji",
         "category_bn": "সবজি", "unit": "kg", "today": 30, "yesterday": 32,
         "last_week": 28, "last_month": 26, "change_dir": "down",
         "change_pct": 6.3},
        {"id": 13, "slug": "peyaj", "name_bn": "পেঁয়াজ", "category": "sobji",
         "category_bn": "সবজি", "unit": "kg", "today": 54, "yesterday": 48,
         "last_week": 50, "last_month": 45, "change_dir": "up",
         "change_pct": 12.5},
        {"id": 15, "slug": "begun", "name_bn": "বেগুন", "category": "sobji",
         "category_bn": "সবজি", "unit": "kg", "today": 44, "yesterday": 42,
         "last_week": 40, "last_month": 38, "change_dir": "up",
         "change_pct": 4.8},
    ],
}


@pytest.fixture(autouse=True)
def _no_openrouter_key_and_fresh_limiter(monkeypatch):
    # The rate limit is read from the env on every call, so monkeypatching
    # ASSISTANT_RATE_LIMIT_PER_MIN works without re-importing the service.
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    monkeypatch.setattr("app.services.bazardor.get_prices",
                        lambda: _BAZARDOR_CANNED)
    # Tomato now comes from Dordekha/DAM; stub it out by default so no
    # test hits the network. v7.34 tests opt into a canned snapshot.
    monkeypatch.setattr("app.services.dordekha.get_district_prices",
                        lambda district: None)
    GA.reset_limiter()
    GA.LAST_OPENROUTER_ERROR.clear()
    yield
    GA.reset_limiter()
    GA.LAST_OPENROUTER_ERROR.clear()


def _chat(client, headers, **kwargs):
    return client.post("/api/v1/assistant/chat", headers=headers, json=kwargs)


def test_chat_template_mode_stores_conversation_and_messages(client, db):
    farmer = register(client, "f@x.t", "farmer")
    r = _chat(client, farmer, message="How do I store tomatoes after harvest?",
              language="en")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["mode"] == "template"
    assert body["sources"], "template reply should cite retrieved notes"
    assert any(s["ref"] == "tomato.md" for s in body["sources"])
    assert "template" in body["reply"].lower()
    assert "tomato" in body["reply"].lower()
    conv = db.query(models.Conversation).filter_by(id=body["conversation_id"]).first()
    assert conv is not None and conv.user_id is not None
    msgs = db.query(models.Message).filter_by(conversation_id=conv.id).all()
    assert len(msgs) == 2
    assert [m.role for m in msgs] == ["user", "assistant"]
    assert msgs[1].mode == "template" and "tomato.md" in msgs[1].sources


def test_chat_quotes_live_prices_not_stored_records(client, db):
    """v7.27: a price question quotes the LIVE BazarDor feed, never a
    stored PriceRecord. A stored Tomato row (demo data) must not leak
    into the reply at all — and টমেটো is not in the live feed, so the
    reply says honestly that no live price is available for it."""
    farmer = register(client, "f@x.t", "farmer")
    db.add(models.PriceRecord(product_name="Tomato", district="Gazipur",
                              market_name="Gazipur Bazar", price_per_unit=42,
                              source="Demo reference data"))
    db.commit()
    r = _chat(client, farmer, message="What is the tomato price?", language="en")
    assert r.status_code == 200, r.text
    reply = r.json()["reply"]
    assert "42" not in reply
    assert "Demo" not in reply and "demo" not in reply.lower()
    assert "No live tomato price" in reply
    # A product that IS in the live feed quotes the live number + source.
    r = _chat(client, farmer, message="আলুর দাম কত", language="bn")
    assert r.status_code == 200, r.text
    reply = r.json()["reply"]
    assert "৩০" in reply  # live আলু price, Bangla digits in Bangla mode
    assert "BazarDor" in reply
    assert "ডেমো" not in reply and "demo" not in reply.lower()
    assert "Illustrative" not in reply


def test_second_message_reuses_conversation(client, db):
    farmer = register(client, "f@x.t", "farmer")
    cid = _chat(client, farmer, message="Tell me about tomato storage",
                language="en").json()["conversation_id"]
    r = _chat(client, farmer, conversation_id=cid,
              message="And what about rain?", language="en")
    assert r.status_code == 200
    assert r.json()["conversation_id"] == cid
    assert db.query(models.Conversation).count() == 1
    assert db.query(models.Message).filter_by(conversation_id=cid).count() == 4


def test_list_and_get_conversations(client):
    farmer = register(client, "f@x.t", "farmer")
    cid = _chat(client, farmer, message="How do I store onions?",
                language="en").json()["conversation_id"]
    listing = client.get("/api/v1/assistant/conversations", headers=farmer)
    assert listing.status_code == 200
    assert len(listing.json()) == 1
    assert listing.json()[0]["message_count"] == 2
    detail = client.get(f"/api/v1/assistant/conversations/{cid}", headers=farmer)
    assert detail.status_code == 200
    assert [m["role"] for m in detail.json()["messages"]] == ["user", "assistant"]
    assert detail.json()["messages"][1]["sources"]


def test_other_users_conversation_is_404(client):
    farmer = register(client, "f@x.t", "farmer")
    other = register(client, "f2@x.t", "farmer")
    cid = _chat(client, farmer, message="How do I store onions?",
                language="en").json()["conversation_id"]
    assert client.get(f"/api/v1/assistant/conversations/{cid}",
                      headers=other).status_code == 404
    assert _chat(client, other, conversation_id=cid,
                 message="hello?", language="en").status_code == 404
    assert client.delete(f"/api/v1/assistant/conversations/{cid}",
                         headers=other).status_code == 404
    assert client.get("/api/v1/assistant/conversations",
                      headers=other).json() == []


def test_delete_conversation(client, db):
    farmer = register(client, "f@x.t", "farmer")
    cid = _chat(client, farmer, message="How do I store onions?",
                language="en").json()["conversation_id"]
    r = client.delete(f"/api/v1/assistant/conversations/{cid}", headers=farmer)
    assert r.status_code == 200
    assert client.get(f"/api/v1/assistant/conversations/{cid}",
                      headers=farmer).status_code == 404
    assert db.query(models.Conversation).filter_by(id=cid).first() is None
    assert db.query(models.Message).filter_by(conversation_id=cid).count() == 0


def test_chat_unauthenticated_401(client):
    assert _chat(client, {}, message="hello", language="en").status_code == 401
    assert client.get("/api/v1/assistant/conversations").status_code == 401


def test_chat_validation_errors(client):
    farmer = register(client, "f@x.t", "farmer")
    assert _chat(client, farmer, message="x" * 2001, language="en").status_code == 422
    assert _chat(client, farmer, message="", language="en").status_code == 422
    assert _chat(client, farmer, message="hello", language="xx").status_code == 422
    assert _chat(client, farmer, message="hello",
                 conversation_id=99999, language="en").status_code == 404


def test_rate_limit_via_api(client, monkeypatch):
    # Limit is read from the env on every call: monkeypatch works without re-import.
    monkeypatch.setenv("ASSISTANT_RATE_LIMIT_PER_MIN", "2")
    farmer = register(client, "f@x.t", "farmer")
    assert _chat(client, farmer, message="one", language="en").status_code == 200
    assert _chat(client, farmer, message="two", language="en").status_code == 200
    r = _chat(client, farmer, message="three", language="en")
    assert r.status_code == 429


def test_rate_limiter_unit(monkeypatch):
    monkeypatch.setenv("ASSISTANT_RATE_LIMIT_PER_MIN", "2")
    rl = GA.AssistantRateLimiter()
    assert rl.allow("u1") and rl.allow("u1") and not rl.allow("u1")
    assert rl.allow("u2")  # per-user buckets


def test_rag_retrieve_returns_tomato_doc():
    results = rag.retrieve("how do I harvest and store tomatoes?", top_k=3)
    assert results, "expected at least one retrieved doc"
    assert results[0]["ref"] == "tomato.md"
    assert results[0]["score"] > 0
    assert "tomato" in results[0]["snippet"].lower()
    assert rag.retrieve("zzzqqq no such topic", top_k=3) == []


def test_live_price_context_matches_product_name():
    """v7.27: rag.live_price_context matches Bangla names, Banglish
    slugs and English aliases against the LIVE feed (stubbed) — and a
    product with no exact live row (mango; tomato with Dordekha down)
    yields no rows and never a substitute."""
    ctx = rag.live_price_context("আলুর দাম কত")
    assert ctx["available"] is True
    assert len(ctx["rows"]) == 1
    assert ctx["rows"][0]["product_name"] == "আলু"
    assert ctx["rows"][0]["price_per_unit"] == 30
    assert ctx["rows"][0]["yesterday"] == 32
    assert ctx["price_asked"] is True
    assert "BazarDor" in ctx["source"] or "bazardor" in ctx["source"]
    assert ctx["fetched_at"] == "2026-12-07T09:00:00+00:00"
    assert rag.live_price_context("alu price")["rows"][0]["product_name"] == "আলু"
    assert rag.live_price_context("potato price")["rows"][0]["product_name"] == "আলু"
    assert rag.live_price_context("peyajer dam koto")["rows"][0]["product_name"] == "পেঁয়াজ"
    no_match = rag.live_price_context("টমেটোর দাম কত")
    assert no_match["available"] is False and no_match["rows"] == []
    assert no_match["unavailable_product"] == "tomato"
    assert no_match["price_asked"] is True
    assert rag.live_price_context("what is the mango price today?")["rows"] == []
    assert rag.live_price_context("What is the capital of France?")["rows"] == []


def test_generate_reply_without_key_is_template():
    out = GA.generate_reply("How do I store tomatoes?", "en",
                            rag.retrieve("tomato storage"), [])
    assert out["mode"] == "template"
    assert "template" in out["reply"].lower()


def _fake_httpx_client(monkeypatch, post_fn):
    """Swap httpx.Client for a fake whose post() runs post_fn (REST path)."""
    import httpx

    class _FakeClient:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return False

        def post(self, url, **kwargs):
            return post_fn(url, **kwargs)

    monkeypatch.setattr(httpx, "Client", _FakeClient)


def test_openrouter_timeout_falls_back_to_template_quickly(monkeypatch):
    """Regression test (found live 2026-11-16): a hung model call used to
    hang the whole request because ThreadPoolExecutor.__exit__ waits for
    pending work. The timeout must now be real — template mode within a
    few seconds, even if the model call never returns."""
    import time

    import httpx

    monkeypatch.setenv("OPENROUTER_API_KEY", "fake-key-for-timeout-test")
    # Patch the helper directly: it floors the timeout at 5s, which would
    # make this test slow for no reason (the floor is covered separately).
    monkeypatch.setattr(GA, "_openrouter_timeout_s", lambda: 1.0)

    def _hang(url, **kwargs):
        time.sleep(30)  # far longer than the 1s timeout
        return httpx.Response(200, json={"candidates": []})

    _fake_httpx_client(monkeypatch, _hang)

    started = time.monotonic()
    out = GA.generate_reply("How do I store tomatoes?", "en",
                            rag.retrieve("tomato storage"), [])
    elapsed = time.monotonic() - started
    assert out["mode"] == "template"
    assert "template" in out["reply"].lower()
    assert elapsed < 12, f"timeout did not bound the call (took {elapsed:.1f}s)"
    assert GA.get_last_openrouter_error()["type"] == "TimeoutError"


def test_openrouter_timeout_env_override_and_floor(monkeypatch):
    monkeypatch.setenv("OPENROUTER_TIMEOUT_S", "45")
    assert GA._openrouter_timeout_s() == 45.0
    monkeypatch.setenv("OPENROUTER_TIMEOUT_S", "1")
    assert GA._openrouter_timeout_s() == 5.0  # floored: a 1s limit is unusable
    monkeypatch.setenv("OPENROUTER_TIMEOUT_S", "not-a-number")
    assert GA._openrouter_timeout_s() == float(GA.OPENROUTER_TIMEOUT_S)
    monkeypatch.delenv("OPENROUTER_TIMEOUT_S")
    assert GA._openrouter_timeout_s() == float(GA.OPENROUTER_TIMEOUT_S)


def test_openrouter_rest_success_returns_openrouter_mode(monkeypatch):
    """The REST path: a 200 with choices text yields mode openrouter, and the
    key travels in the Authorization Bearer header (never in the URL)."""
    import httpx

    monkeypatch.setenv("OPENROUTER_API_KEY", "fake-key-for-success-test")
    seen: dict = {}

    def _ok(url, **kwargs):
        seen["url"] = url
        seen["headers"] = kwargs.get("headers", {})
        seen["payload"] = kwargs.get("json", {})
        return httpx.Response(200, json={
            "choices": [{"message": {"content":
                "Hello from OpenRouter. Store tomatoes in a cool place."}}]})

    _fake_httpx_client(monkeypatch, _ok)
    out = GA.generate_reply("How do I store tomatoes?", "en",
                            rag.retrieve("tomato storage"), [])
    assert out["mode"] == "openrouter"
    assert "Hello from OpenRouter" in out["reply"]
    assert seen["url"] == "https://openrouter.ai/api/v1/chat/completions"
    assert "fake-key" not in seen["url"]
    assert seen["headers"]["Authorization"] == "Bearer fake-key-for-success-test"
    assert seen["payload"]["model"] == "google/gemma-4-31b-it:free"
    assert seen["payload"]["messages"][0]["role"] == "system"
    assert "Krishi Bondhu" in seen["payload"]["messages"][0]["content"]
    assert "How do I store tomatoes?" in seen["payload"]["messages"][1]["content"]
    assert GA.get_last_openrouter_error() == {}


def test_openrouter_rest_404_falls_back_to_template_and_records_error(monkeypatch):
    """A retired model (404) falls back to template and records the failure
    for the /assistant/status diagnostic."""
    import httpx

    monkeypatch.setenv("OPENROUTER_API_KEY", "fake-key-for-404-test")

    def _gone(url, **kwargs):
        return httpx.Response(404, json={"error": {"message": "model not found"}})

    _fake_httpx_client(monkeypatch, _gone)
    out = GA.generate_reply("How do I store tomatoes?", "en",
                            rag.retrieve("tomato storage"), [])
    assert out["mode"] == "template"
    err = GA.get_last_openrouter_error()
    assert err["type"] == "RuntimeError"
    assert "not found" in err["message"]
    assert err["at"]


# --- Model fallback chain (v7.36): primary fails -> fall through the
# three free models inside the SAME overall bound, then template.
# Mocked only: live OpenRouter from the user's network stays unverified. ---
def test_openrouter_primary_timeout_retries_fallback_model(monkeypatch):
    """Primary + Nemotron read-time out -> Gemma 26B succeeds -> mode
    openrouter, well inside the overall bound (the chain must not
    multiply it)."""
    import time

    import httpx

    monkeypatch.setenv("OPENROUTER_API_KEY", "fake-key-for-fallback-test")
    monkeypatch.setattr(GA, "_openrouter_timeout_s", lambda: 5.0)
    seen_models: list[str] = []

    def _flaky(url, **kwargs):
        model = (kwargs.get("json") or {}).get("model")
        seen_models.append(model)
        if model == "google/gemma-4-26b-a4b-it:free":
            return httpx.Response(200, json={
                "choices": [{"message": {"content": "Fallback reply."}}]})
        raise httpx.ReadTimeout("mocked: primary read timed out",
                                request=None)

    _fake_httpx_client(monkeypatch, _flaky)
    started = time.monotonic()
    out = GA.generate_reply("How do I store tomatoes?", "en",
                            rag.retrieve("tomato storage"), [])
    elapsed = time.monotonic() - started
    assert out["mode"] == "openrouter"
    assert "Fallback reply" in out["reply"]
    assert seen_models == ["google/gemma-4-31b-it:free",
                           "nvidia/nemotron-3.5-super-vl:free",
                           "google/gemma-4-26b-a4b-it:free"]
    assert elapsed < 5, f"retry exceeded the overall bound ({elapsed:.1f}s)"
    assert GA.get_last_openrouter_error() == {}  # success clears the stale failure


def test_openrouter_both_models_fail_falls_back_to_template_and_records_models(monkeypatch):
    """All models fail (e.g. a bad key) -> template fallback, and the
    recorded error names every model tried, for /assistant/status."""
    import httpx

    monkeypatch.setenv("OPENROUTER_API_KEY", "fake-key-for-both-fail-test")
    seen_urls: list[str] = []

    def _bad(url, **kwargs):
        seen_urls.append(url)
        return httpx.Response(400, json={
            "error": {"message": "API key not valid. Please pass a valid API key."}})

    _fake_httpx_client(monkeypatch, _bad)
    out = GA.generate_reply("How do I store tomatoes?", "en",
                            rag.retrieve("tomato storage"), [])
    assert out["mode"] == "template"
    assert len(seen_urls) == 3  # all three free models tried
    err = GA.get_last_openrouter_error()
    assert err["type"] == "RuntimeError"
    assert "API key not valid" in err["message"]
    assert err["models_tried"] == ["google/gemma-4-31b-it:free",
                                   "nvidia/nemotron-3.5-super-vl:free",
                                   "google/gemma-4-26b-a4b-it:free"]
    assert err["model"] == "google/gemma-4-26b-a4b-it:free"  # last model attempted


def test_openrouter_no_duplicate_retry_when_primary_is_fallback(monkeypatch):
    """OPENROUTER_MODEL=google/gemma-4-26b-a4b-it:free: primary leads,
    then Nemotron, then Gemma 31B — never the same model twice."""
    import httpx

    monkeypatch.setenv("OPENROUTER_API_KEY", "fake-key-for-no-dup-test")
    monkeypatch.setenv("OPENROUTER_MODEL", "google/gemma-4-26b-a4b-it:free")
    seen_urls: list[str] = []

    def _bad(url, **kwargs):
        seen_urls.append(url)
        return httpx.Response(400, json={"error": {"message": "boom"}})

    _fake_httpx_client(monkeypatch, _bad)
    out = GA.generate_reply("How do I store tomatoes?", "en",
                            rag.retrieve("tomato storage"), [])
    assert out["mode"] == "template"
    assert len(seen_urls) == 3
    assert GA.get_last_openrouter_error()["models_tried"] == [
        "google/gemma-4-26b-a4b-it:free",
        "nvidia/nemotron-3.5-super-vl:free",
        "google/gemma-4-31b-it:free"]


def test_system_instruction_answers_from_own_knowledge():
    """Regression (17 Nov 2026): the old instruction said "Answer ONLY from
    the provided context", so the model refused real farming questions (e.g.
    rice harvest timing) whenever RAG retrieved nothing. The notes were
    then removed from the model path entirely at the user's request, so
    the instruction must tell the model to answer fully from its own
    knowledge — with no mention of notes or context — while still
    forbidding invented prices/dates and pesticide/fertiliser dosages.
    The style now mirrors the user's old Bangla agri-chatbot prompt:
    simple farmer-friendly words, disease answers structured as cause +
    solution + prevention, and local pesticide/fertiliser names — but
    with NO emojis (the user's 17 Nov 2026 rule overrides the old
    chatbot's emoji style)."""
    assert "ONLY from the provided context" not in GA.SYSTEM_INSTRUCTION
    assert "retrieved notes" not in GA.SYSTEM_INSTRUCTION
    assert "provided context" not in GA.SYSTEM_INSTRUCTION
    assert "from your own knowledge" in GA.SYSTEM_INSTRUCTION
    assert "never refuse a farming question" in GA.SYSTEM_INSTRUCTION
    assert "Never invent prices, weather, dates, yields" in GA.SYSTEM_INSTRUCTION
    assert "Do not give pesticide or fertiliser dosages" in GA.SYSTEM_INSTRUCTION
    # Prompt style (17 Nov 2026): disease structure, local names, no emojis.
    assert "cause, solution, and prevention" in GA.SYSTEM_INSTRUCTION
    assert "local pesticide and fertiliser NAMES" in GA.SYSTEM_INSTRUCTION
    assert "Do not use emojis" in GA.SYSTEM_INSTRUCTION
    assert "no jargon" in GA.SYSTEM_INSTRUCTION
    # Greeting (17 Nov 2026, refined 4 Dec 2026): the old assistant greeted
    # with "Nomoskar"; the user wants a neutral greeting instead of any
    # religious greeting — and ONLY at the very start of a chat, never in
    # later replies (every answer starting with hello/hi looks bad).
    # v7.15 (SQA D10): the greeting is in the user's own language —
    # 'হ্যালো' for Bangla script, 'Hi'/'Hello' for English/Banglish.
    assert "ONLY at the very start of a chat" in GA.SYSTEM_INSTRUCTION
    assert "'হ্যালো'" in GA.SYSTEM_INSTRUCTION
    assert "never greet" in GA.SYSTEM_INSTRUCTION
    assert "never use religious greetings" in GA.SYSTEM_INSTRUCTION.lower()
    # v7.33: the SELECTED language is authoritative — the message
    # script must never override the selector (বাংলা selected + "hi"
    # answered in English before this fix).
    assert "selected reply language is authoritative" in GA.SYSTEM_INSTRUCTION
    assert "Match the user's script" not in GA.SYSTEM_INSTRUCTION


def test_openrouter_prompt_has_no_notes_section():
    """The OpenRouter prompt carries no retrieved notes (removed 2026-11-17):
    it is the question plus live price context only (v7.27)."""
    prompt = GA._openrouter_prompt("When do I harvest rice?", "en", None)
    assert "Retrieved notes" not in prompt
    assert "no notes retrieved" not in prompt
    assert "When do I harvest rice?" in prompt
    assert "(no price question asked)" in prompt
    assert "Stored reference prices" not in prompt
    live = GA._openrouter_prompt("আলুর দাম কত", "bn",
                                 rag.live_price_context("আলুর দাম কত"))
    assert "Live market prices" in live
    assert "৩০" in live and "BazarDor" in live


def test_openrouter_mode_chat_returns_no_sources(client, monkeypatch):
    """An OpenRouter-mode reply cites no notes: the answer came from the model,
    so attaching note sources would falsely imply it came from them.
    (Template mode still cites notes — see the template chat test.)"""
    import httpx

    monkeypatch.setenv("OPENROUTER_API_KEY", "fake-key-for-sources-test")

    def _ok(url, **kwargs):
        return httpx.Response(200, json={
            "choices": [{"message": {"content":
                "Harvest rice when most grains are firm and golden."}}]})

    _fake_httpx_client(monkeypatch, _ok)
    farmer = register(client, "f@x.t", "farmer")
    r = _chat(client, farmer, message="When do I harvest rice?", language="en")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["mode"] == "openrouter"
    assert body["sources"] == []
    assert "firm and golden" in body["reply"]


# ---------------------------------------------------------------------------
# Greeting: once at chat start only (Maruf, 4 Dec)
# ---------------------------------------------------------------------------
def test_system_instruction_greets_only_at_chat_start():
    """The base instruction says greet ONLY at the very start of a chat —
    later replies must start directly with the answer."""
    assert "ONLY at the very start of a chat" in GA.SYSTEM_INSTRUCTION
    assert "never greet" in GA.SYSTEM_INSTRUCTION
    first = GA._system_instruction(True)
    assert "may greet the user once" in first
    followup = GA._system_instruction(False)
    assert "do NOT greet the user" in followup
    assert "never begin with 'Hi', 'Hello'" in followup


def test_system_instruction_greeting_matches_user_language():
    """v7.33: the greeting follows the SELECTED language, never the
    message script — বাংলা selected + "hi" greets 'হ্যালো', English
    selected + Bangla input greets 'Hello'. Follow-ups never greet."""
    assert "হ্যালো" in GA._system_instruction(True, "bn")
    assert "Hello" in GA._system_instruction(True, "en")
    assert GA._greeting_language("hi", "bn") == "bn"
    assert GA._greeting_language("What is the tomato price?", "bn") == "bn"
    assert GA._greeting_language("tomat er dam koto?", "bn") == "bn"
    assert GA._greeting_language("টমেটোর দাম কত?", "en") == "en"
    assert "Selected reply language: Bangla" in GA._system_instruction(True, "bn")
    assert "Selected reply language: English" in GA._system_instruction(True, "en")
    followup = GA._system_instruction(False, "bn")
    assert "do NOT greet the user" in followup
    assert "may greet" not in followup


def test_generate_reply_sends_greet_once_then_never(monkeypatch):
    """The system message sent to OpenRouter allows one greeting on the
    first exchange and forbids any greeting on follow-ups. The call is
    stateless, so the flag — not the model — decides."""
    import httpx

    monkeypatch.setenv("OPENROUTER_API_KEY", "fake-key-for-greeting-test")
    seen: list[dict] = []

    def _ok(url, **kwargs):
        seen.append(kwargs.get("json") or {})
        return httpx.Response(200, json={
            "choices": [{"message": {"content": "Store tomatoes in shade."}}]})

    _fake_httpx_client(monkeypatch, _ok)
    out = GA.generate_reply("How do I store tomatoes?", "en", [], [],
                            is_first=True)
    assert out["mode"] == "openrouter"
    assert "may greet the user once" in seen[0]["messages"][0]["content"]
    out = GA.generate_reply("And what about rain?", "en", [], [],
                            is_first=False)
    assert out["mode"] == "openrouter"
    assert "do NOT greet the user" in seen[1]["messages"][0]["content"]


def test_chat_passes_is_first_flag(client, db, monkeypatch):
    """The router tells generate_reply whether the exchange is the first
    of the conversation: True for a new conversation, False once the
    conversation already has messages."""
    calls: list[bool] = []

    def _fake_generate_reply(message, language, docs, prices, is_first=True):
        calls.append(is_first)
        return {"reply": "ok", "mode": "openrouter"}

    monkeypatch.setattr(GA, "generate_reply", _fake_generate_reply)
    farmer = register(client, "f@x.t", "farmer")
    r = _chat(client, farmer, message="How do I store tomatoes?", language="en")
    assert r.status_code == 200, r.text
    cid = r.json()["conversation_id"]
    r = _chat(client, farmer, conversation_id=cid,
              message="And what about rain?", language="en")
    assert r.status_code == 200, r.text
    assert calls == [True, False]
    # The template fallback never greets either (no greeting in its text).
    reply = GA.template_reply("How do I store tomatoes?", "en",
                              rag.retrieve("tomato storage"), None)
    assert not reply.lstrip().lower().startswith(("hi", "hello"))


def test_selected_language_authoritative_template_and_prompt(monkeypatch):
    """v7.33 regression: বাংলা selected + "hi" must answer in Bangla
    (greeting + body), English selected + Bangla input in English —
    in the template fallback and in the model prompt/system text."""
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    out = GA.generate_reply("hi", "bn", [], None, is_first=True)
    assert out["mode"] == "template"
    assert out["reply"].startswith("হ্যালো")
    assert "Hello" not in out["reply"]
    assert "টেমপ্লেট" in out["reply"]

    out_en = GA.generate_reply("আলুর দাম কত?", "en", [], None, is_first=True)
    assert out_en["reply"].startswith("Hello")
    assert "হ্যালো" not in out_en["reply"]

    # Follow-up template never greets, in either selected language.
    follow = GA.template_reply("hi", "bn", [], None, is_first=False)
    assert not follow.startswith("হ্যালো")

    prompt_bn = GA._openrouter_prompt("hi", "bn", None)
    assert "Selected reply language: Bangla" in prompt_bn
    assert "even if the farmer's question" in prompt_bn
    prompt_en = GA._openrouter_prompt("আলুর দাম কত?", "en", None)
    assert "Selected reply language: English" in prompt_en


def test_generate_reply_model_path_sends_selected_language(monkeypatch):
    """Non-stream model path: system + prompt both pin the selected
    language even when the message is in the other script."""
    import httpx

    monkeypatch.setenv("OPENROUTER_API_KEY", "fake-key-for-lang-test")
    seen: list[dict] = []

    def _ok(url, **kwargs):
        seen.append(kwargs.get("json") or {})
        return httpx.Response(200, json={
            "choices": [{"message": {"content": "হ্যালো। আমি কৃষি বন্ধু।"}}]})

    _fake_httpx_client(monkeypatch, _ok)
    out = GA.generate_reply("hi", "bn", [], None, is_first=True)
    assert out["mode"] == "openrouter"
    system = seen[0]["messages"][0]["content"]
    prompt = seen[0]["messages"][1]["content"]
    assert "Selected reply language: Bangla" in system
    assert "হ্যালো" in system
    assert "Selected reply language: Bangla" in prompt
