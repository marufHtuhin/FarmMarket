"""v7.36: OpenRouter 429 / empty-reply resilience.

Live evidence (9 Dec 2026): Maruf's OPENROUTER_MODEL primary is
nvidia/nemotron-3.5-super-vl:free. The admin probe capped output at
8 tokens, the reasoning model burned the budget and returned no text
(finish_reason "length"), then the only fallback (Gemma 26B) 429'd —
Gemma 31B was never tried. Fix: three-model chain + probe budget 256.
All mocked; no live OpenRouter call.
"""
import httpx
import pytest

from app.services import openrouter_assistant as GA

G31 = "google/gemma-4-31b-it:free"
G26 = "google/gemma-4-26b-a4b-it:free"
NEM = "nvidia/nemotron-3.5-super-vl:free"


@pytest.fixture(autouse=True)
def _clean_env(monkeypatch):
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    monkeypatch.delenv("OPENROUTER_MODEL", raising=False)
    GA.LAST_OPENROUTER_ERROR.clear()
    yield
    GA.LAST_OPENROUTER_ERROR.clear()


def _fake_client(monkeypatch, post_fn):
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


def _ok(text="Reply."):
    return httpx.Response(200, json={
        "choices": [{"message": {"content": text}}]})


# --- Chain composition ---------------------------------------------------
@pytest.mark.parametrize("primary,expected", [
    (None, [G31, NEM, G26]),          # default Gemma 31B primary
    (G31, [G31, NEM, G26]),
    (G26, [G26, NEM, G31]),
    (NEM, [NEM, G31, G26]),           # Maruf's live primary: both Gemmas follow
])
def test_text_chain_composition(monkeypatch, primary, expected):
    if primary:
        monkeypatch.setenv("OPENROUTER_MODEL", primary)
    assert GA._model_chain() == expected
    # All three are vision-capable, so the vision chain matches.
    assert GA._model_chain(vision=True) == expected


def test_custom_primary_leads_text_but_is_skipped_for_vision(monkeypatch):
    # e.g. a text-only model set via env: text tries it first, vision
    # must never send it an image.
    monkeypatch.setenv("OPENROUTER_MODEL", "nvidia/nemotron-3.5-lightning:free")
    assert GA._model_chain() == [
        "nvidia/nemotron-3.5-lightning:free", NEM, G31, G26]
    assert GA._model_chain(vision=True) == [G31, NEM, G26]


# --- Fall-through behaviour ----------------------------------------------
def test_429_on_primary_falls_through_to_next_model(monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "fake-key")
    monkeypatch.setenv("OPENROUTER_MODEL", NEM)
    seen = []

    def _post(url, **kwargs):
        model = kwargs["json"]["model"]
        seen.append(model)
        if model == NEM:
            return httpx.Response(429, json={
                "error": {"message": "Provider returned error"}})
        return _ok("Gemma reply.")

    _fake_client(monkeypatch, _post)
    out = GA.generate_reply("How do I store tomatoes?", "en", [], None)
    assert out == {"reply": "Gemma reply.", "mode": "openrouter"}
    assert seen == [NEM, G31]


def test_empty_length_reply_falls_through_to_next_model(monkeypatch):
    """The exact live failure: reasoning primary returns 200 with no
    text (finish_reason length) — that must fall through, not fail."""
    monkeypatch.setenv("OPENROUTER_API_KEY", "fake-key")
    monkeypatch.setenv("OPENROUTER_MODEL", NEM)
    seen = []

    def _post(url, **kwargs):
        model = kwargs["json"]["model"]
        seen.append(model)
        if model == NEM:
            return httpx.Response(200, json={"choices": [{
                "message": {"content": ""}, "finish_reason": "length"}]})
        return _ok("Gemma reply.")

    _fake_client(monkeypatch, _post)
    out = GA.generate_reply("How do I store tomatoes?", "en", [], None)
    assert out["mode"] == "openrouter"
    assert seen == [NEM, G31]


def test_all_models_429_degrades_to_template_with_models_tried(monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "fake-key")
    monkeypatch.setenv("OPENROUTER_MODEL", NEM)

    def _post(url, **kwargs):
        return httpx.Response(429, json={
            "error": {"message": "Provider returned error"}})

    _fake_client(monkeypatch, _post)
    out = GA.generate_reply("How do I store tomatoes?", "en", [], None)
    assert out["mode"] == "template"
    err = GA.get_last_openrouter_error()
    assert err["models_tried"] == [NEM, G31, G26]
    assert err["model"] == G26


def test_probe_all_models_429_reports_error(monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "fake-key")
    monkeypatch.setenv("OPENROUTER_MODEL", NEM)
    monkeypatch.setattr(GA, "_measure_connect_ms", lambda *a, **k: 10.0)

    def _post(url, **kwargs):
        return httpx.Response(429, json={
            "error": {"message": "Provider returned error"}})

    _fake_client(monkeypatch, _post)
    result = GA.test_openrouter()
    assert result["ok"] is False
    assert "429" in result["error"]
    assert result["model"] == G26  # last model attempted
    assert GA.get_last_openrouter_error()["models_tried"] == [NEM, G31, G26]


# --- Probe budget / chat cap ----------------------------------------------
def test_probe_uses_reasoning_safe_max_tokens(monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "fake-key")
    monkeypatch.setenv("OPENROUTER_MODEL", NEM)
    monkeypatch.setattr(GA, "_measure_connect_ms", lambda *a, **k: 10.0)
    seen = {}

    def _post(url, **kwargs):
        seen["payload"] = kwargs["json"]
        return _ok("hi")

    _fake_client(monkeypatch, _post)
    result = GA.test_openrouter()
    assert result["ok"] is True
    assert result["model"] == NEM  # healthy primary passes the probe
    assert seen["payload"]["max_tokens"] == 2048  # v7.37 budget
    assert seen["payload"]["reasoning"] == {"max_tokens": 128, "exclude": True}


def test_chat_sends_no_max_tokens_cap(monkeypatch):
    """Chat must not cap output: a reasoning primary would burn a small
    budget before answering a real question."""
    monkeypatch.setenv("OPENROUTER_API_KEY", "fake-key")
    monkeypatch.setenv("OPENROUTER_MODEL", NEM)
    seen = {}

    def _post(url, **kwargs):
        seen["payload"] = kwargs["json"]
        return _ok()

    _fake_client(monkeypatch, _post)
    GA.generate_reply("How do I store tomatoes?", "en", [], None)
    assert "max_tokens" not in seen["payload"]
