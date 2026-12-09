"""Krishi Bondhu photo disease detection (POST /api/v1/assistant/chat-image).

OpenRouter vision over the existing REST transport, mocked with a fake httpx
client (fake key + canned responses) — never a live call. Unlike text
chat there is NO template fallback here: a diagnosis must come from the
model, so no key -> 503 and an OpenRouter failure -> 502, never a fabricated
diagnosis.
"""
import io

import pytest

from conftest import register
from app import models
from app.services import openrouter_assistant as GA
from app.services.vision import MAX_IMAGE_BYTES

ANALYSIS = ("রোগের নাম: পাতার দাগ রোগ\n"
            "কারণ: ছত্রাকের সংক্রমণ\n"
            "সমাধান: কপার অক্সিক্লোরাইড স্প্রে করুন\n"
            "প্রতিরোধ: আক্রান্ত পাতা সরিয়ে ফেলুন")


@pytest.fixture(autouse=True)
def _no_openrouter_key_and_fresh_limiter(monkeypatch):
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    GA.reset_limiter()
    GA.LAST_OPENROUTER_ERROR.clear()
    yield
    GA.reset_limiter()
    GA.LAST_OPENROUTER_ERROR.clear()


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


def _image_bytes(fmt="PNG"):
    from PIL import Image

    buf = io.BytesIO()
    Image.new("RGB", (16, 16), color="green").save(buf, format=fmt)
    return buf.getvalue()


def _chat_image(client, headers, image_bytes, filename="leaf.png",
                content_type="image/png", **form):
    return client.post(
        "/api/v1/assistant/chat-image", headers=headers,
        files={"image": (filename, image_bytes, content_type)}, data=form)


def _ok_response(monkeypatch, seen=None):
    """Mock a successful OpenRouter vision reply; optionally capture payloads."""
    import httpx

    def _ok(url, **kwargs):
        if seen is not None:
            seen.append(kwargs.get("json") or {})
        return httpx.Response(200, json={
            "choices": [{"message": {"content": ANALYSIS}}]})

    _fake_httpx_client(monkeypatch, _ok)


# ---------------------------------------------------------------------------
# Prompt + helper
# ---------------------------------------------------------------------------
def test_vision_prompt_has_structured_sections():
    prompt = GA._vision_prompt("leaves have brown spots", "en")
    for section in ("Disease name:", "Cause:", "Solution:", "Prevention:"):
        assert section in prompt
    assert "Selected reply language: English" in prompt
    assert "never dosages" in prompt
    assert "leaves have brown spots" in prompt
    bn_prompt = GA._vision_prompt("hi", "bn")
    assert "Selected reply language: Bangla" in bn_prompt
    for section in ("রোগের নাম:", "কারণ:", "সমাধান:", "প্রতিরোধ:"):
        assert section in bn_prompt
    # No emojis anywhere in the assistant's replies (user rule, 17 Nov 2026):
    # the prompt uses plain-text labels and tells the model not to use emojis.
    assert "Do not use emojis" in prompt
    for emoji in ("🔍", "🦠", "💊", "🛡️"):
        assert emoji not in prompt


def test_analyze_crop_image_sends_image_url_part(monkeypatch):
    """The helper sends the image as an image_url content part (base64
    data URL + mime) through the shared _openrouter_post transport, not a
    new transport."""
    import base64

    import httpx

    monkeypatch.setenv("OPENROUTER_API_KEY", "fake-key-for-vision-test")
    seen = []
    _ok_response(monkeypatch, seen)
    img = _image_bytes()
    assert GA.analyze_crop_image(img, "image/png", "spots?", "en") == ANALYSIS
    assert len(seen) == 1
    parts = seen[0]["messages"][1]["content"]
    assert parts[0]["type"] == "image_url"
    assert parts[0]["image_url"]["url"] == (
        "data:image/png;base64," + base64.b64encode(img).decode("ascii"))
    assert parts[1]["type"] == "text"
    assert "Disease name:" in parts[1]["text"]
    # The system instruction rides along, as on the text path.
    assert "Krishi Bondhu" in seen[0]["messages"][0]["content"]
    # Vision answers are structured (disease name first) — never greet.
    assert "do NOT greet the user" in seen[0]["messages"][0]["content"]


def test_analyze_crop_image_retries_with_fallback_model(monkeypatch):
    """A primary-model failure falls through the vision chain (all
    three free models are vision-capable), like the text path."""
    import httpx

    monkeypatch.setenv("OPENROUTER_API_KEY", "fake-key-for-vision-test")

    def _flaky(url, **kwargs):
        if (kwargs.get("json") or {}).get("model") == "google/gemma-4-31b-it:free":
            return httpx.Response(503, json={
                "error": {"message": "model overloaded"}})
        return httpx.Response(200, json={
            "choices": [{"message": {"content": ANALYSIS}}]})

    _fake_httpx_client(monkeypatch, _flaky)
    assert GA.analyze_crop_image(_image_bytes(), "image/png") == ANALYSIS


# ---------------------------------------------------------------------------
# Endpoint
# ---------------------------------------------------------------------------
def test_chat_image_success_saves_conversation(client, db, monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "fake-key-for-vision-test")
    seen = []
    _ok_response(monkeypatch, seen)
    farmer = register(client, "f@x.t", "farmer")
    r = _chat_image(client, farmer, _image_bytes(),
                    message="leaves have brown spots", language="en")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["mode"] == "openrouter"
    assert body["reply"] == ANALYSIS
    assert body["sources"] == []
    assert isinstance(body["conversation_id"], int)
    msgs = db.query(models.Message).filter_by(
        conversation_id=body["conversation_id"]).order_by(models.Message.id).all()
    assert [m.role for m in msgs] == ["user", "assistant"]
    assert msgs[0].content == "leaves have brown spots"
    assert msgs[1].content == ANALYSIS and msgs[1].mode == "openrouter"
    # The image really went to OpenRouter as an image_url part.
    parts = seen[0]["messages"][1]["content"]
    assert parts[0]["type"] == "image_url"
    assert parts[0]["image_url"]["url"].startswith("data:image/png;base64,")
    assert "Disease name:" in parts[1]["text"]


def test_chat_image_without_message_saves_photo_placeholder(client, db, monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "fake-key-for-vision-test")
    _ok_response(monkeypatch)
    farmer = register(client, "f@x.t", "farmer")
    r = _chat_image(client, farmer, _image_bytes(), language="bn")
    assert r.status_code == 200, r.text
    msgs = db.query(models.Message).filter_by(
        conversation_id=r.json()["conversation_id"]).all()
    assert msgs[0].content == "[ফসলের ছবি]"


def test_chat_image_reuses_conversation(client, db, monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "fake-key-for-vision-test")
    _ok_response(monkeypatch)
    farmer = register(client, "f@x.t", "farmer")
    cid = client.post("/api/v1/assistant/chat", headers=farmer,
                      json={"message": "Tell me about tomato storage",
                            "language": "en"}).json()["conversation_id"]
    r = _chat_image(client, farmer, _image_bytes(), conversation_id=str(cid),
                    message="and this leaf?", language="en")
    assert r.status_code == 200, r.text
    assert r.json()["conversation_id"] == cid
    assert db.query(models.Conversation).count() == 1
    assert db.query(models.Message).filter_by(conversation_id=cid).count() == 4


def test_chat_image_no_key_is_503_and_creates_nothing(client, db):
    farmer = register(client, "f@x.t", "farmer")
    r = _chat_image(client, farmer, _image_bytes(), language="en")
    assert r.status_code == 503, r.text
    assert "OpenRouter" in r.json()["detail"]
    assert db.query(models.Conversation).count() == 0


def test_chat_image_openrouter_failure_is_502_never_fabricated(client, db, monkeypatch):
    import httpx

    monkeypatch.setenv("OPENROUTER_API_KEY", "fake-key-for-vision-test")

    def _fail(url, **kwargs):
        return httpx.Response(500, json={"error": {"message": "boom"}})

    _fake_httpx_client(monkeypatch, _fail)
    farmer = register(client, "f@x.t", "farmer")
    r = _chat_image(client, farmer, _image_bytes(), language="en")
    assert r.status_code == 502, r.text
    # No assistant message was invented; the failure is recorded for the
    # admin /assistant/status diagnostic instead.
    assert db.query(models.Message).filter_by(role="assistant").count() == 0
    assert GA.get_last_openrouter_error(), "failure must be recorded"
    assert GA.get_last_openrouter_error()["models_tried"] == [
        "google/gemma-4-31b-it:free",
        "nvidia/nemotron-3.5-super-vl:free",
        "google/gemma-4-26b-a4b-it:free"]


def test_chat_image_rejects_non_image(client, db):
    farmer = register(client, "f@x.t", "farmer")
    r = _chat_image(client, farmer, b"this is not an image at all",
                    filename="notes.txt", content_type="text/plain")
    assert r.status_code == 400, r.text
    assert "readable image" in r.json()["detail"]
    assert db.query(models.Conversation).count() == 0


def test_chat_image_rejects_too_large(client, db):
    farmer = register(client, "f@x.t", "farmer")
    r = _chat_image(client, farmer, b"\x00" * (MAX_IMAGE_BYTES + 1),
                    filename="huge.png")
    assert r.status_code == 400, r.text
    assert "too large" in r.json()["detail"].lower()
    assert db.query(models.Conversation).count() == 0


def test_chat_image_bmp_is_reencoded_as_jpeg(client, monkeypatch):
    """Formats OpenRouter cannot take inline (BMP) are re-encoded as JPEG
    from the validated image instead of being rejected."""
    monkeypatch.setenv("OPENROUTER_API_KEY", "fake-key-for-vision-test")
    seen = []
    _ok_response(monkeypatch, seen)
    farmer = register(client, "f@x.t", "farmer")
    r = _chat_image(client, farmer, _image_bytes("BMP"), filename="leaf.bmp",
                    content_type="image/bmp", language="en")
    assert r.status_code == 200, r.text
    assert seen[0]["messages"][1]["content"][0]["image_url"]["url"].startswith("data:image/jpeg;base64,")


def test_chat_image_unauthenticated_401(client):
    assert _chat_image(client, {}, _image_bytes()).status_code == 401


def test_chat_image_other_users_conversation_is_404(client, monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "fake-key-for-vision-test")
    _ok_response(monkeypatch)
    farmer = register(client, "f@x.t", "farmer")
    other = register(client, "f2@x.t", "farmer")
    cid = client.post("/api/v1/assistant/chat", headers=farmer,
                      json={"message": "Tell me about tomato storage",
                            "language": "en"}).json()["conversation_id"]
    r = _chat_image(client, other, _image_bytes(), conversation_id=str(cid),
                    language="en")
    assert r.status_code == 404, r.text
