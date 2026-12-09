"""v7.37: probe reasoning budget for the Nemotron primary.

Live evidence (9 Dec 2026, v7.36 running): the probe's 256-token
budget + reasoning.exclude still returned no text from
nvidia/nemotron-3.5-super-vl:free (finish_reason "length") —
exclude only hides reasoning, it does not cap it, and the model
burned >256 tokens thinking before answering "say hi". Both Gemma
fallbacks then 429'd (free-tier limit, not code). Fix: probe sends
max_tokens=2048 AND reasoning={max_tokens: 128, exclude: true}.
All mocked; no live OpenRouter call.
"""
import httpx
import pytest

from app.services import openrouter_assistant as GA

G31 = "google/gemma-4-31b-it:free"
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


def test_probe_caps_reasoning_and_keeps_large_total_budget(monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "fake-key")
    monkeypatch.setenv("OPENROUTER_MODEL", NEM)
    monkeypatch.setattr(GA, "_measure_connect_ms", lambda *a, **k: 10.0)
    seen = {}

    def _post(url, **kwargs):
        seen["payload"] = kwargs["json"]
        return httpx.Response(200, json={
            "choices": [{"message": {"content": "hi"}}]})

    _fake_client(monkeypatch, _post)
    result = GA.test_openrouter()
    assert result["ok"] is True
    assert result["model"] == NEM  # healthy primary passes on attempt 1
    assert seen["payload"]["max_tokens"] == 2048
    assert seen["payload"]["reasoning"] == {
        "max_tokens": 128, "exclude": True}
    # effort and reasoning.max_tokens must never combine (docs: the
    # request is rejected if both are set).
    assert "effort" not in seen["payload"]["reasoning"]


def test_probe_payload_shared_across_chain_attempts(monkeypatch):
    """The same payload goes to fallbacks — safe because all three
    chain models list "reasoning" + "max_tokens" in
    supported_parameters (public models list, 9 Dec 2026)."""
    monkeypatch.setenv("OPENROUTER_API_KEY", "fake-key")
    monkeypatch.setenv("OPENROUTER_MODEL", NEM)
    monkeypatch.setattr(GA, "_measure_connect_ms", lambda *a, **k: 10.0)
    payloads = []

    def _post(url, **kwargs):
        payloads.append(kwargs["json"])
        if kwargs["json"]["model"] == NEM:
            return httpx.Response(200, json={"choices": [{
                "message": {"content": ""}, "finish_reason": "length"}]})
        return httpx.Response(200, json={
            "choices": [{"message": {"content": "hi"}}]})

    _fake_client(monkeypatch, _post)
    result = GA.test_openrouter()
    assert result["ok"] is True
    assert result["model"] == G31
    assert [p["model"] for p in payloads] == [NEM, G31]
    for payload in payloads:
        assert payload["max_tokens"] == 2048
        assert payload["reasoning"] == {"max_tokens": 128, "exclude": True}
