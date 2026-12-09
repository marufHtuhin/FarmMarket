"""Krishi Bondhu assistant: OpenRouter answers from its own knowledge, with a
template fallback built from the FarmMarket notes.

Modes, always reported to the caller:
  * "openrouter" - an OpenRouter free model (OPENROUTER_API_KEY set). The
                 model answers the farmer's question fully from its own
                 knowledge, like a knowledgeable farming adviser — no
                 retrieved notes are sent with the prompt (removed
                 2026-11-17 at the user's request). Stored price rows are
                 still included so price questions use real records. The
                 system instruction still forbids inventing prices,
                 weather, dates or facts, and still refuses
                 pesticide/fertiliser dosages (extension officer).
  * "template" - deterministic reply built from the same retrieved docs and
                 price rows. Used when no key is configured or on ANY
                 OpenRouter failure (import error, timeout, API error).
                 Never raises.

Transport: plain HTTPS REST (httpx) against the OpenRouter chat
completions API (OpenAI-compatible), with the key in the Authorization
Bearer header — never in a URL or a log line. (Before 1 Dec 2026 this
module called Google Gemini directly; OpenRouter replaced it so the
assistant can use free models without a Google AI Studio key.)

Timeout: the OpenRouter call runs in a daemon worker thread joined with a
limit (default 20s, overridable per-process with OPENROUTER_TIMEOUT_S).
If it times out the request returns template mode immediately; the
worker thread is abandoned (daemon threads never block process shutdown)
and its result is discarded. Do NOT use ThreadPoolExecutor here: its
context manager waits for pending work on exit, which turned the timeout
into an unbounded hang (found live 2026-11-16 — the chat spun forever).

Model fallback chain (v7.36): if a model call fails for ANY reason
(including a timeout, an HTTP 429, or an empty reply such as a
reasoning model burning a tiny max_tokens budget with
finish_reason "length"), the call falls through to the next model in
a three-model free chain — google/gemma-4-31b-it:free,
google/gemma-4-26b-a4b-it:free and nvidia/nemotron-3.5-super-vl:free
(all verified free + vision-capable on OpenRouter's public models
list, 9 Dec 2026) — primary (OPENROUTER_MODEL) first, then the rest
with a different provider early, so one provider's 429 does not end
the call. Applies to the blocking call, the probe, the stream
(streaming retries only before the first token: once tokens have
gone out, a retry would duplicate text) and vision (all three are
vision-capable; an unknown/text-only primary is skipped for vision).
Every attempt shares the original call's overall deadline
(OPENROUTER_TIMEOUT_S for chat, 60s for the probe,
STREAM_TOTAL_TIMEOUT_S for a stream); the chain never multiplies the
bound, and fast failures (429) leave time for the next attempt.
Which models were tried is recorded in the last-error diagnostic.
Chat, stream and vision send NO max_tokens cap, so a reasoning
primary cannot starve itself on a real question; only the probe
caps output (PROBE_MAX_TOKENS).

Diagnostics: the last OpenRouter failure is recorded in
LAST_OPENROUTER_ERROR (read it with get_last_openrouter_error()) and
logged at warning level, so a deployer can see WHY template mode is
active. It never contains the key. test_openrouter() makes one tiny live
call ("say hi", max 2048 output tokens with reasoning capped at
128 — reasoning tokens count against max_tokens, and the Nemotron
primary burned even a 256 budget before answering on 9 Dec 2026,
returning empty text, finish_reason "length") so an admin can
prove the key + model
work from THIS process — changing the key in .env does nothing
until the backend restarts, because .env is loaded once at process start
(load_dotenv in main.py). The probe waits up to 60s
(OPENROUTER_TEST_TIMEOUT_S), not the 20s chat bound, so it can tell
"slow" from "blocked" and report honest latency. It also reports
per-stage timing — connect_ms (a TCP connect probe to the API host) and
ttfb_ms (request dispatch to response headers) — so a stalled call can
be localised: fast connect + no first byte means the stall is after
connect.

Streaming: stream_openrouter_reply() yields reply text as it arrives via
the chat completions endpoint with "stream": true (SSE data: lines).
The template fallback is instant and is never streamed.

Vision: analyze_crop_image() sends a crop photo as an image_url content
part (base64 data URL) through the SAME _openrouter_post transport
(vision model chain, shared deadline, fall-through on failure) and returns a
structured disease analysis (রোগের নাম / কারণ / সমাধান / প্রতিরোধ,
plain-text labels — no emojis anywhere in the assistant's replies, per
the user's 17 Nov 2026 rule). There is no template fallback for vision:
a failure is a clear error, never a fabricated diagnosis.

Rate limiting: per-user, in-memory (dict of user_id -> deque of timestamps),
default 10 messages/minute, overridable with ASSISTANT_RATE_LIMIT_PER_MIN
(read on every call so tests can override it without re-importing). The
limit is checked by the router, which returns HTTP 429 when exceeded.
"""
from __future__ import annotations

import json
import logging
import os
import re
import threading
import time
from collections import defaultdict, deque
from collections.abc import Iterator
from datetime import datetime, timezone

logger = logging.getLogger(__name__)

OPENROUTER_TIMEOUT_S = 20
# Wall-clock cap for one streamed reply (the per-token read timeout is
# OPENROUTER_TIMEOUT_S; this bounds a slow-but-alive stream).
STREAM_TOTAL_TIMEOUT_S = 180
DEFAULT_MODEL = "google/gemma-4-31b-it:free"
FALLBACK_MODEL = "google/gemma-4-26b-a4b-it:free"
NEMOTRON_MODEL = "nvidia/nemotron-3.5-super-vl:free"
# The three-model free fallback chain (v7.36, see _model_chain). All
# three verified free (pricing prompt/completion "0") and
# vision-capable (input_modalities text+image+video) on OpenRouter's
# public models list, 9 Dec 2026. Nemotron Super VL is multimodal —
# NOT the text-only nemotron-3.5-lightning — so it may serve vision.
FREE_MODELS = (DEFAULT_MODEL, FALLBACK_MODEL, NEMOTRON_MODEL)
VISION_MODELS = FREE_MODELS
# Probe output budget (v7.37): reasoning tokens count against
# max_tokens. The Nemotron Super VL primary burned even 256 tokens
# thinking before answering "say hi" (empty finish_reason="length"
# reply, seen live 9 Dec 2026), and reasoning.exclude only hides
# reasoning from the response — it does not cap it. So the probe
# caps reasoning itself (reasoning.max_tokens, per OpenRouter docs)
# AND keeps a large total budget as headroom if a provider ignores
# the reasoning cap. All three chain models list "reasoning" and
# "max_tokens" in supported_parameters (public models list,
# 9 Dec 2026), so the shared probe payload is safe on fallbacks.
PROBE_MAX_TOKENS = 2048
PROBE_REASONING_MAX_TOKENS = 128
# TCP connect budget for every OpenRouter call (the read budget is the
# configured OPENROUTER_TIMEOUT_S / remaining deadline — see _openrouter_post_once).
CONNECT_TIMEOUT_S = 5.0
# Slack added to the daemon-thread join so httpx's own timeout raises
# first: its error names the real failure (ReadTimeout, ConnectError)
# instead of a generic TimeoutError. The retry still fits inside the
# overall bound — the fallback attempt only starts when time remains on
# the shared deadline.
JOIN_SLACK_S = 1.0
DEFAULT_RATE_LIMIT_PER_MIN = 10
OPENROUTER_API_BASE = "https://openrouter.ai/api/v1"
OPENROUTER_API_HOST = "openrouter.ai"

# Last OpenRouter failure, for the /assistant/status diagnostic endpoint:
# {"type": ..., "message": ..., "at": <UTC ISO timestamp>,
#  "models_tried": [...], "model": <last model tried>}. Never holds the key.
LAST_OPENROUTER_ERROR: dict = {}


def get_last_openrouter_error() -> dict:
    """Copy of the last recorded OpenRouter failure ({} when none / last call OK)."""
    return dict(LAST_OPENROUTER_ERROR)


def _record_openrouter_error(exc: Exception) -> None:
    """Record + log an OpenRouter failure for the /assistant/status diagnostic.
    Silent degradation hid a retired model for a full day (2026-11-16), so
    every OpenRouter failure goes through here. The key is never logged/stored.
    When the failure came out of the model fallback chain, the exception
    carries openrouter_models_tried (set by _openrouter_post / stream_openrouter_reply)
    and the record names the models tried + the last one attempted."""
    entry: dict = {
        "type": type(exc).__name__,
        "message": str(exc),
        "at": datetime.now(timezone.utc).isoformat(),
    }
    models_tried = getattr(exc, "openrouter_models_tried", None)
    if models_tried:
        entry["models_tried"] = list(models_tried)
        entry["model"] = models_tried[-1]
    LAST_OPENROUTER_ERROR.clear()
    LAST_OPENROUTER_ERROR.update(entry)
    logger.warning("OpenRouter failed (%s: %s)", type(exc).__name__, exc)


def _primary_model() -> str:
    return os.getenv("OPENROUTER_MODEL", DEFAULT_MODEL).strip() or DEFAULT_MODEL


def _model_chain(vision: bool = False) -> list[str]:
    """Fallback chain: primary first, then the remaining free models
    with provider diversity early (a Gemma primary tries Nemotron
    before the other Gemma; a Nemotron primary tries Gemma 31B then
    26B), deduped preserving order. A custom OPENROUTER_MODEL outside
    the known set still leads the text chain, followed by all three
    free models. For vision, a primary outside the verified
    vision-capable set is skipped (it may be text-only) and the chain
    starts at Gemma 31B."""
    primary = _primary_model()
    if vision and primary not in VISION_MODELS:
        return [DEFAULT_MODEL, NEMOTRON_MODEL, FALLBACK_MODEL]
    if primary == NEMOTRON_MODEL:
        rest = [DEFAULT_MODEL, FALLBACK_MODEL]
    elif primary in (DEFAULT_MODEL, FALLBACK_MODEL):
        other_gemma = FALLBACK_MODEL if primary == DEFAULT_MODEL else DEFAULT_MODEL
        rest = [NEMOTRON_MODEL, other_gemma]
    else:
        rest = [NEMOTRON_MODEL, DEFAULT_MODEL, FALLBACK_MODEL]
    chain: list[str] = []
    for model in [primary, *rest]:
        if model not in chain:
            chain.append(model)
    return chain


def _measure_connect_ms(host: str, port: int = 443,
                        timeout_s: float = CONNECT_TIMEOUT_S) -> float | None:
    """TCP connect time to host:port in ms, or None when unreachable.
    A separate lightweight probe (its own socket, no API call): the
    /assistant/test diagnostic uses it to tell 'cannot reach Google at
    all' from 'connected but the response never arrives' (the ReadTimeout
    the user hit live on 2026-11-17). Runs inside the daemon worker
    thread, so a DNS stall is still bounded by the thread join."""
    import socket

    t0 = time.monotonic()
    try:
        with socket.create_connection((host, port), timeout=timeout_s):
            return (time.monotonic() - t0) * 1000
    except OSError:
        return None


def _ms(value: float | None) -> int | None:
    """Whole-ms timing for a JSON response (None stays None)."""
    return int(round(value)) if value is not None else None


def _openrouter_timeout_s() -> float:
    """Effective OpenRouter timeout: OPENROUTER_TIMEOUT_S env override, else the
    module default. Read on every call so tests can patch the constant."""
    try:
        return max(5.0, float(os.getenv("OPENROUTER_TIMEOUT_S", str(OPENROUTER_TIMEOUT_S))))
    except ValueError:
        return float(OPENROUTER_TIMEOUT_S)

SYSTEM_INSTRUCTION = (
    "You are Krishi Bondhu, an expert farming assistant for Bangladeshi "
    "farmers. Answer the farmer's question fully from your own knowledge, "
    "like a knowledgeable farming adviser — never refuse a farming "
    "question, and never give a one-line deflection. Use simple, fluent "
    "language in the selected reply language, short sentences, "
    "and farmer-friendly words — no jargon. Give short, clear, practical "
    "advice the farmer can act on today. For disease questions, structure "
    "your answer as cause, solution, and prevention: what caused it, how "
    "to fix it, and how to stop it coming back. Use local pesticide and "
    "fertiliser NAMES where relevant — names only, never amounts. Do not "
    "use emojis in your replies. Never invent prices, "
    "weather, dates, yields or specific facts. Do not give pesticide or "
    "fertiliser dosages; tell the farmer to ask a local extension "
    "officer. Greet the user once, in the selected reply language "
    "('হ্যালো' for Bangla, 'Hello' for English), ONLY at the "
    "very start of a chat — in every later reply, never greet: start "
    "directly with the answer. "
    "Never use religious greetings such as Nomoskar, Salam, or Adab. "
    "The selected reply language is authoritative: reply entirely in "
    "that language even when the farmer writes in another language or "
    "script (English, Bangla script, or Banglish)."
)


_BANGLA_SCRIPT_RE = re.compile(r"[\u0980-\u09ff]")


def _selected_language(language: str) -> str:
    """Normalise the selector value; anything unknown defaults to Bangla."""
    return language if language in ("bn", "en") else "bn"


def _greeting_language(message: str, language: str) -> str:
    """Language of the first-exchange greeting: the SELECTED language
    decides, never the message script (v7.33, Maruf: বাংলা selected +
    "hi" still answered in English). Bangla selected -> 'হ্যালো' even
    for English/Banglish input; English selected -> 'Hello' even for
    Bangla input. `message` is kept for call-site compatibility."""
    return _selected_language(language)


def _system_instruction(is_first: bool, language: str = "bn") -> str:
    """System instruction for ONE exchange. The OpenRouter call is
    stateless (system + this message only, no history), so the model
    cannot tell a first message from a follow-up — the caller must say
    so (Maruf, 4 Dec: every answer starting with hello/hi looks bad).
    First exchange: one greeting is allowed, in the SELECTED language
    (Bangla selected -> 'হ্যালো', English selected -> 'Hello'),
    regardless of the script the farmer typed in.
    Follow-up: no greeting at all, the reply starts directly with the
    answer."""
    language = _selected_language(language)
    if language == "bn":
        lang_rule = (" Selected reply language: Bangla. Reply entirely in "
                     "Bangla script, even if the farmer writes in English "
                     "or Banglish.")
    else:
        lang_rule = (" Selected reply language: English. Reply entirely "
                     "in English, even if the farmer writes in Bangla "
                     "script or Banglish.")
    if is_first:
        greet = "হ্যালো" if language == "bn" else "Hello"
        return (SYSTEM_INSTRUCTION + lang_rule +
                " This is the first message of a new "
                f"chat: you may greet the user once with '{greet}' at the "
                "start of your reply.")
    return (SYSTEM_INSTRUCTION + lang_rule +
            " This is a follow-up message in an "
            "ongoing chat: do NOT greet the user. Start your reply "
            "directly with the answer — never begin with 'Hi', 'Hello', "
            "or any other greeting.")


def rate_limit_per_min() -> int:
    try:
        return max(1, int(os.getenv("ASSISTANT_RATE_LIMIT_PER_MIN",
                                    str(DEFAULT_RATE_LIMIT_PER_MIN))))
    except ValueError:
        return DEFAULT_RATE_LIMIT_PER_MIN


class AssistantRateLimiter:
    """Tiny in-process per-user limiter (1-minute window)."""

    def __init__(self, window_s: int = 60):
        self.window_s = window_s
        self.hits: dict[str, deque] = defaultdict(deque)

    def allow(self, user_id: str) -> bool:
        now = time.monotonic()
        q = self.hits[str(user_id)]
        while q and now - q[0] > self.window_s:
            q.popleft()
        if len(q) >= rate_limit_per_min():
            return False
        q.append(now)
        return True

    def reset(self) -> None:
        self.hits.clear()


limiter = AssistantRateLimiter()


def reset_limiter() -> None:
    limiter.reset()


# ---------------------------------------------------------------------------
# Template fallback
# ---------------------------------------------------------------------------
_T = {
    "en": {
        "header": "This is template advice from FarmMarket notes (no AI model was used).",
        "notes_say": "What the notes say:",
        "no_docs": ("I could not find notes that answer this question. Please ask about "
                    "a crop, harvest, storage, prices or weather."),
        # v7.27: prices come from the LIVE BazarDor feed, never from stored
        # (demo) records — so the header says "live" and the source line
        # names the feed. When the feed is down or the item is not in it,
        # the reply says so honestly and quotes no number at all.
        "prices": "Today's live market prices:",
        "dam_prices": "Latest DAM market price:",
        "tomato_unavailable": "No live tomato price is available right now.",
        "no_live_prices": ("Live market prices are unavailable right now — "
                           "please try again in a bit. I can't quote a price "
                           "at the moment."),
        "no_match": "No live price is available for this item right now.",
    },
    "bn": {
        "header": "এটি ফার্মমার্কেট নোট থেকে টেমপ্লেট পরামর্শ (কোনো এআই মডেল ব্যবহার করা হয়নি)।",
        "notes_say": "নোটে যা আছে:",
        "no_docs": ("এই প্রশ্নের উত্তর দেওয়ার মতো কোনো নোট পাওয়া যায়নি। ফসল, ফসল তোলা, "
                    "সংরক্ষণ, দাম বা আবহাওয়া সম্পর্কে জিজ্ঞাসা করুন।"),
        "prices": "আজকের লাইভ বাজারদর:",
        "dam_prices": "সর্বশেষ DAM বাজারদর:",
        "tomato_unavailable": "টমেটোর লাইভ দাম এই মুহূর্তে পাওয়া যায়নি।",
        "no_live_prices": ("লাইভ বাজারদর এখন পাওয়া যাচ্ছে না — একটু পরে আবার "
                           "চেষ্টা করুন। এই মুহূর্তে কোনো দাম বলতে পারছি না।"),
        "no_match": "এই পণ্যের লাইভ দাম এই মুহূর্তে পাওয়া যায়নি।",
    },
}


def _extension_officer_line(language: str) -> str:
    """Reuse the advisor module's template line (bn/en) instead of duplicating it."""
    try:
        from . import advisor as _advisor

        lang = _advisor.LANGUAGES.get(language) or _advisor.LANGUAGES["en"]
        out = _advisor.template_advice("crop", lang, None, None, None)
        return out["risks"][-1]  # the "ask your local extension officer" line
    except Exception:
        return {"bn": "বড় সিদ্ধান্তের আগে স্থানীয় কৃষি সম্প্রসারণ কর্মকর্তার পরামর্শ নিন।",
                "en": "Ask your local agriculture extension officer before making big decisions."}.get(
                    language, "Ask your local agriculture extension officer before making big decisions.")


# --- Live price context (BazarDor, v7.27) ------------------------------------
# Units the BazarDor feed uses that bn_text.UNIT_BN does not cover.
_UNIT_BN_EXTRA = {"litre": "লিটার", "dozen": "ডজন"}

_EMPTY_PRICE_CTX = {"available": False, "source": "", "fetched_at": None,
                    "rows": [], "price_asked": False}


def _normalize_price_ctx(price_ctx) -> dict:
    """Accept the live-price context dict from rag.live_price_context;
    anything else (None, a legacy list) means "no live prices were
    obtained for this exchange" — never a stored/demo row."""
    if isinstance(price_ctx, dict) and "rows" in price_ctx:
        return price_ctx
    return dict(_EMPTY_PRICE_CTX)


def _format_price_row(row: dict, language: str = "bn") -> str:
    """One exact live price row. BazarDor rows carry yesterday/change;
    Dordekha/DAM rows carry a dated retail range instead."""
    from .bn_text import qty_bn, unit_bn

    if language == "bn":
        num = qty_bn
        unit = row.get("unit_bn") or _UNIT_BN_EXTRA.get((row.get("unit") or "").lower()) \
            or unit_bn(row.get("unit"))
        # Dordekha unit_bn is the full word (কিলোগ্রাম); display the
        # familiar short form in the price line.
        if unit == "কিলোগ্রাম":
            unit = "কেজি"
        name = row.get("product_name")
    else:
        def num(v):  # noqa: F811 - language-local formatter
            try:
                return "%g" % float(v)
            except (TypeError, ValueError):
                return str(v)
        unit = row.get("unit", "kg")
        name = row.get("product_name_en") or row.get("product_name")

    base = f"- {name} — ৳{num(row.get('price_per_unit'))}/{unit}"
    if row.get("source_kind") == "dordekha":
        lo, hi = row.get("retail_min"), row.get("retail_max")
        if lo is not None and hi is not None:
            if language == "bn":
                return f"{base} (সর্বনিম্ন ৳{num(lo)}, সর্বোচ্চ ৳{num(hi)})"
            return f"{base} (min ৳{num(lo)}, max ৳{num(hi)})"
        return base

    yesterday = (f"গতকাল ৳{num(row.get('yesterday'))}" if language == "bn"
                 else f"yesterday ৳{num(row.get('yesterday'))}")
    change_dir = (row.get("change_dir") or "flat").lower()
    glyph = {"up": "▲", "down": "▼"}.get(change_dir, "—")
    pct = abs(row.get("change_pct") or 0)
    signed = f"+{num(pct)}%" if change_dir == "up" else f"{num(pct)}%"
    return f"{base} ({yesterday}, {glyph} {signed})"


def _format_price_source(price_ctx: dict, language: str = "bn") -> str:
    """One-line citation naming the actual feed, district and data date."""
    kind = price_ctx.get("source_kind")
    if kind in ("dordekha", "mixed"):
        date = price_ctx.get("date") or (price_ctx.get("fetched_at") or "")[:10] or "—"
        if language == "bn":
            district = price_ctx.get("district_bn") or "ঢাকা"
            return (f"(উৎস: DAM দৈনিক প্রতিবেদন via Dordekha "
                    f"(dordekha.pages.dev); জেলা: {district}; "
                    f"তথ্যের তারিখ: {date})")
        district = price_ctx.get("district") or "Dhaka"
        return (f"(Source: DAM daily report via Dordekha "
                f"(dordekha.pages.dev); district: {district}; "
                f"data date: {date})")
    date = (price_ctx.get("fetched_at") or "")[:10] or "—"
    source = price_ctx.get("source") or "openapi.programming-hero.com/api/bazardor"
    if language == "bn":
        return (f"(উৎস: BazarDor লাইভ বাজারদর — {source}; "
                f"তথ্যের তারিখ: {date})")
    return (f"(Source: BazarDor live prices — {source}; "
            f"data date: {date})")


def template_reply(message: str, language: str, context_docs: list[dict],
                   price_ctx: dict | None = None,
                   is_first: bool = False) -> str:
    # Selected language is authoritative (v7.33): the whole template —
    # greeting, header, body — follows the selector, not the message
    # script. Note bullets are quoted only when they are already in the
    # selected language's script (the knowledge notes are English, so a
    # Bangla-selected reply honestly says no Bangla note was found
    # instead of mixing English bullets into a Bangla answer).
    language = _selected_language(language)
    t = _T[language]
    parts: list[str] = []
    if is_first:
        parts.append("হ্যালো।" if language == "bn" else "Hello.")
        parts.append("")
    parts.extend([t["header"], ""])
    bullets: list[str] = []
    for doc in context_docs or []:
        for b in doc.get("bullets") or []:
            has_bangla = bool(_BANGLA_SCRIPT_RE.search(b or ""))
            if language == "bn" and not has_bangla:
                continue
            if language == "en" and has_bangla:
                continue
            title = doc.get('title', doc.get('ref', ''))
            title_ok = bool(_BANGLA_SCRIPT_RE.search(title or "")) == (language == "bn")
            line = f"- {b} ({title})" if title and title_ok else f"- {b}"
            if line not in bullets:
                bullets.append(line)
            if len(bullets) >= 4:
                break
        if len(bullets) >= 4:
            break
    if bullets:
        parts.append(t["notes_say"])
        parts.extend(bullets[:4])
    else:
        parts.append(t["no_docs"])
    parts.append("")
    # Live prices only (v7.27): rows come from the BazarDor feed. When the
    # farmer asked for a price and the feed was down, say so honestly and
    # quote no number; when the item is not in the feed, say that. A
    # non-price question gets no price section at all.
    ctx = _normalize_price_ctx(price_ctx)
    if ctx["rows"]:
        parts.append(t["dam_prices"] if ctx.get("source_kind") in ("dordekha", "mixed")
                     else t["prices"])
        parts.extend(_format_price_row(r, language) for r in ctx["rows"])
        parts.append(_format_price_source(ctx, language))
        if ctx.get("unavailable_product") == "tomato":
            parts.append(t["tomato_unavailable"])
        parts.append("")
    elif ctx.get("unavailable_product") == "tomato" and ctx["price_asked"]:
        parts.append(t["tomato_unavailable"])
        parts.append("")
    elif ctx["price_asked"] and not ctx["available"]:
        parts.append(t["no_live_prices"])
        parts.append("")
    elif ctx["price_asked"]:
        parts.append(t["no_match"])
        parts.append("")
    parts.append(_extension_officer_line(language))
    return "\n".join(parts)


# ---------------------------------------------------------------------------
# OpenRouter path (plain REST over httpx — see the module docstring for why)
# ---------------------------------------------------------------------------
def _openrouter_prompt(message: str, language: str,
                   price_ctx: dict | None = None) -> str:
    # No retrieved notes: OpenRouter answers from its own knowledge (the notes
    # were removed from this prompt 2026-11-17 at the user's request).
    # Live BazarDor prices stay (v7.27): the model quotes them instead of
    # inventing prices. When the feed is down or the item is not in it,
    # the prompt says so explicitly — the model must NOT fill the gap
    # from memory. Stored (demo) price rows are never sent here.
    ctx = _normalize_price_ctx(price_ctx)
    if ctx["rows"]:
        prices_text = "\n".join(_format_price_row(r, language)
                                for r in ctx["rows"])
        prices_text += "\n" + _format_price_source(ctx, language)
        label = ("Latest DAM market price" if ctx.get("source_kind") in ("dordekha", "mixed")
                 else "Live market prices")
        prices_block = (f"{label} (exact matched product only; quote only "
                        f"these rows, never another product; this is a dated snapshot, "
                        f"not a future-price guarantee):\n{prices_text}")
        if ctx.get("unavailable_product") == "tomato":
            prices_block += ("\nNo live tomato price is available. Say that "
                             "plainly; do not substitute potato or any other "
                             "product, and do not call any price illustrative.")
    elif ctx.get("unavailable_product") == "tomato" and ctx["price_asked"]:
        prices_block = ("No live tomato price is available right now. Tell "
                        "the farmer that plainly in the selected language. "
                        "Do not substitute potato or any unrelated product, do "
                        "not quote a price from memory, and do not call any "
                        "price illustrative.")
    elif ctx["price_asked"] and not ctx["available"]:
        prices_block = ("Live market prices are currently unavailable. Do not "
                        "quote any price from memory or from earlier in this "
                        "conversation; tell the farmer live prices are "
                        "unavailable right now and to try again later.")
    elif ctx["price_asked"]:
        prices_block = ("No live price is available for the item the farmer "
                        "asked about. Do not quote a price from memory.")
    else:
        prices_block = "(no price question asked)"
    language = _selected_language(language)
    lang_name = "Bangla" if language == "bn" else "English"
    script_note = ("in Bangla script" if language == "bn" else "in English")
    return (f"Selected reply language: {lang_name}. Reply entirely "
            f"{script_note}, even if the farmer's question is written "
            f"in another language or script.\n\n"
            f"{prices_block}\n\n"
            f"Farmer's question:\n{message}")


def _extract_chunk_text(chunk: dict) -> str:
    """Text of a chat-completions response chunk (blocking or streamed).
    Blocking: choices[0].message.content; streamed:
    choices[0].delta.content. Tolerates missing choices/message/delta
    (returns ""). Deliberately NOT stripped: stream chunks carry their own
    spacing ("Hello " + "world"), and stripping per chunk would glue words
    together. A list content (content parts) is not expected on this path;
    anything non-string yields ""."""
    choices = chunk.get("choices") or []
    if not choices or not isinstance(choices[0], dict):
        return ""
    choice = choices[0]
    message = choice.get("message") or {}
    delta = choice.get("delta") or {}
    text = message.get("content") if isinstance(message, dict) else None
    if text is None:
        text = delta.get("content") if isinstance(delta, dict) else None
    return text if isinstance(text, str) else ""


# The /assistant/test probe gets a longer bound than chat (60s): its job is
# to distinguish "slow" from "blocked". A ReadTimeout at the 20s chat bound
# proves nothing about a key that answers in 45s (seen live 2026-11-17:
# key + model correct, read timed out from the user's network).
OPENROUTER_TEST_TIMEOUT_S = 60


def _openrouter_post_once(prompt: str, model: str, api_key: str,
                      generation_config: dict | None, timeout_s: float,
                      timing: dict | None,
                      parts: list[dict] | None = None,
                      system: str | None = None) -> str:
    """One blocking chat-completions call against ONE model, bounded by
    timeout_s. Raises on any failure; the caller decides whether to retry
    with the next model in the chain. timeout_s is the REMAINING budget
    on the shared deadline for a retry attempt, not the full configured
    timeout — the chain never exceeds the overall bound.

    `parts` overrides the user message content: when given (the vision
    path), the parts are sent as-is (an image_url part + a text part, in
    OpenAI content-part format); otherwise the user message is the plain
    text `prompt`. Everything else — timeout split, daemon-thread
    backstop, error handling — is identical for text and vision calls.

    The httpx timeout is split explicitly: connect 5s, read = timeout_s
    (write 10s, pool 5s). When `timing` is given (the /assistant/test
    probe only), it is filled with connect_ms (a TCP connect probe to
    the API host) and ttfb_ms (request dispatch -> response headers,
    via httpx event hooks) so a stalled call can be localised. The key
    goes in the Authorization Bearer header, never in a URL."""
    import httpx  # already a core dependency (requirements.txt)

    url = f"{OPENROUTER_API_BASE}/chat/completions"
    payload = {
        "model": model,
        "messages": [
            {"role": "system", "content": system or SYSTEM_INSTRUCTION},
            {"role": "user",
             "content": parts if parts is not None else prompt},
        ],
    }
    if generation_config:
        # The probe passes maxOutputTokens (the old Gemini name); the
        # OpenAI-compatible body calls it max_tokens.
        max_tokens = generation_config.get("maxOutputTokens")
        if max_tokens is not None:
            payload["max_tokens"] = max_tokens
        reasoning = generation_config.get("reasoning")
        if reasoning is not None:
            # OpenRouter unified reasoning control; all three chain
            # models list "reasoning" in supported_parameters.
            payload["reasoning"] = reasoning
    headers = {"Authorization": f"Bearer {api_key}",
               "Content-Type": "application/json"}

    # The httpx timeout is the primary bound; the daemon-thread join below is
    # the backstop (e.g. a DNS stall). A hung call must never block the
    # request — ThreadPoolExecutor.__exit__ waits for pending work, which
    # defeated the old timeout entirely.
    box: dict = {}

    def _generate() -> None:
        try:
            hook_times: dict[str, float] = {}
            client_kwargs: dict = {"timeout": httpx.Timeout(
                connect=CONNECT_TIMEOUT_S, read=timeout_s,
                write=10.0, pool=5.0)}
            if timing is not None:
                # Own-socket probe first: it runs inside this worker, so a
                # DNS/connect stall is still bounded by the join below.
                # Capped at the attempt's remaining budget.
                timing["connect_ms"] = _measure_connect_ms(
                    OPENROUTER_API_HOST, timeout_s=min(CONNECT_TIMEOUT_S, timeout_s))

                def _on_request(request):  # noqa: ANN001, ANN202
                    hook_times["request"] = time.monotonic()

                def _on_response(response):  # noqa: ANN001, ANN202
                    hook_times["response"] = time.monotonic()

                client_kwargs["event_hooks"] = {"request": [_on_request],
                                                "response": [_on_response]}
            with httpx.Client(**client_kwargs) as client:
                resp = client.post(url, json=payload, headers=headers)
            if (timing is not None and "request" in hook_times
                    and "response" in hook_times):
                timing["ttfb_ms"] = ((hook_times["response"]
                                      - hook_times["request"]) * 1000)
            if resp.status_code == 404:
                raise RuntimeError(
                    f"OpenRouter model not found: {model} "
                    "(retired or misspelled — check OPENROUTER_MODEL)")
            if resp.status_code >= 400:
                # Explicit status check instead of raise_for_status(): the
                # error body usually names the real problem (bad key, quota).
                try:
                    detail = (resp.json().get("error") or {}).get("message", "")
                except Exception:
                    detail = ""
                raise RuntimeError(
                    f"OpenRouter API error HTTP {resp.status_code}: "
                    f"{detail or 'no detail'}")
            data = resp.json()
            text = _extract_chunk_text(data).strip()  # strip the WHOLE reply
            if not text:
                choices = data.get("choices") or []
                reason = (choices[0] or {}).get("finish_reason", "unknown") \
                    if choices else "no choices"
                raise RuntimeError(
                    f"OpenRouter returned no text (finish_reason: {reason})")
            box["text"] = text
        except Exception as exc:  # noqa: BLE001 - re-raised on the main thread
            box["error"] = exc

    worker = threading.Thread(target=_generate, daemon=True)
    worker.start()
    worker.join(timeout=timeout_s + JOIN_SLACK_S)  # slack so httpx raises first
    if worker.is_alive():
        raise TimeoutError(f"OpenRouter call exceeded {timeout_s:g}s")
    if "error" in box:
        raise box["error"]
    return box["text"]


def _openrouter_post(prompt: str, generation_config: dict | None = None,
                 timeout_s: float | None = None,
                 timing: dict | None = None,
                 parts: list[dict] | None = None,
                 system: str | None = None,
                 vision: bool = False) -> str:
    """Chat completions with the three-model fallback chain: if a model
    fails for ANY reason (timeout, 429, empty text included), fall
    through to the next model before giving up. All attempts share ONE deadline
    (timeout_s from the call start): the retry gets only the time left,
    so the chain never doubles the bound. timeout_s overrides the
    OPENROUTER_TIMEOUT_S bound (used by the test probe); it is floored at 5s
    like the default. When the chain is exhausted the last exception is
    re-raised with a openrouter_models_tried attribute naming every model
    attempted, so the diagnostic records which models failed. When
    `timing` is given, timing["model"] names the model that answered
    (or the last one tried, on failure). `parts`, when given, replaces
    the user message content (the vision path sends an image_url part +
    a text part); the fallback chain and the shared deadline apply
    unchanged."""
    api_key = os.getenv("OPENROUTER_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError("OPENROUTER_API_KEY is not set")
    timeout_s = _openrouter_timeout_s() if timeout_s is None \
        else max(5.0, float(timeout_s))
    chain = _model_chain(vision=vision)
    deadline = time.monotonic() + timeout_s
    tried: list[str] = []
    last_exc: Exception | None = None
    for i, model in enumerate(chain):
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            break  # no time left for another attempt: do not exceed the bound
        tried.append(model)
        if timing is not None:
            timing["model"] = model
        # First attempt gets the full configured timeout (its httpx read
        # timeout is exactly OPENROUTER_TIMEOUT_S); a retry gets what is left.
        attempt_timeout = timeout_s if i == 0 else remaining
        try:
            text = _openrouter_post_once(prompt, model, api_key, generation_config,
                                     timeout_s=attempt_timeout, timing=timing,
                                     parts=parts, system=system)
            if len(tried) > 1:
                logger.info("OpenRouter fallback model %s succeeded after %s failed",
                            model, tried[0])
            return text
        except Exception as exc:  # noqa: BLE001 - fall through, then re-raise
            last_exc = exc
            if i + 1 < len(chain):
                logger.warning(
                    "OpenRouter model %s failed (%s: %s); retrying with %s",
                    model, type(exc).__name__, exc, chain[i + 1])
    if last_exc is None:
        last_exc = TimeoutError(f"OpenRouter call exceeded {timeout_s:g}s")
    last_exc.openrouter_models_tried = tried  # type: ignore[attr-defined]
    raise last_exc


def _call_openrouter(message: str, language: str,
                 price_ctx: dict | None, is_first: bool = True) -> str:
    """One OpenRouter call over REST. Raises on any failure; the caller
    degrades to template."""
    return _openrouter_post(_openrouter_prompt(message, language, price_ctx),
                            system=_system_instruction(
                                is_first, _greeting_language(message, language)))


# ---------------------------------------------------------------------------
# OpenRouter vision: photo disease detection (POST /api/v1/assistant/chat-image)
# ---------------------------------------------------------------------------
def _vision_prompt(message: str, language: str) -> str:
    """Structured disease-analysis prompt for the vision call. The section
    headers stay in Bangla (the farmers' language) either way; the reply
    language follows the request. Dosages are forbidden here too — names
    only, per SYSTEM_INSTRUCTION — and a healthy plant must be reported
    healthy, never given an invented disease."""
    language = _selected_language(language)
    lang_name = "Bangla" if language == "bn" else "English"
    labels = (("রোগের নাম", "কারণ", "সমাধান", "প্রতিরোধ")
              if language == "bn" else
              ("Disease name", "Cause", "Solution", "Prevention"))
    note = f"\n\nFarmer's note: {message.strip()}" if message.strip() else ""
    return (
        f"Selected reply language: {lang_name}. Reply entirely in "
        f"{lang_name}, even if the farmer's note is written in another "
        "language or script. Look at this crop photo and identify any "
        "disease or pest problem. If the plant looks healthy, say so clearly "
        "instead of inventing a disease.\n"
        "Structure your answer exactly like this, using these plain-text "
        "labels and no emojis:\n"
        f"{labels[0]}: the disease or pest name (or say the plant looks healthy)\n"
        f"{labels[1]}: what caused it\n"
        f"{labels[2]}: how to treat it (local pesticide or fertiliser NAMES only, "
        "never dosages — tell the farmer to ask a local extension officer for dosage)\n"
        f"{labels[3]}: how to prevent it coming back\n"
        "Use short, clear, practical advice in simple words. Do not use "
        "emojis in your reply. Never invent prices, dates or facts."
        f"{note}"
    )


def analyze_crop_image(image_bytes: bytes, mime_type: str,
                       message: str = "", language: str = "bn") -> str:
    """Analyse a crop photo with OpenRouter vision over the SAME REST transport
    as chat (_openrouter_post with the vision chain — all three free
    models are vision-capable, primary first — shared deadline,
    fall-through on failure, daemon-
    thread timeout backstop). The image goes as an image_url content part
    (base64 data URL) plus the structured prompt text. Raises on any
    failure (no key, timeout, API error); the caller returns a clear
    error — NEVER a fabricated diagnosis. A success clears the stale
    last-error diagnostic, like generate_reply/test_openrouter do."""
    import base64

    language = _selected_language(language)
    parts = [
        {"type": "image_url",
         "image_url": {"url": f"data:{mime_type};base64,"
                              f"{base64.b64encode(image_bytes).decode('ascii')}"}},
        {"type": "text", "text": _vision_prompt(message, language)},
    ]
    # Vision answers are structured (রোগের নাম first) — never greet.
    text = _openrouter_post("", parts=parts, vision=True,
                            system=_system_instruction(False, language))
    LAST_OPENROUTER_ERROR.clear()  # a success clears the stale failure
    return text


def test_openrouter() -> dict:
    """One tiny live OpenRouter call ("say hi", max PROBE_MAX_TOKENS
    output tokens — reasoning headroom, see the constant) against
    the key + model THIS process is running with. Returns
    {ok, mode, latency_ms, error, model, connect_ms, ttfb_ms} — never
    the key. A failure is also recorded in LAST_OPENROUTER_ERROR so
    /assistant/status agrees. The probe waits up to OPENROUTER_TEST_TIMEOUT_S
    (60s, not the 20s chat bound) so a slow-but-working key reports ok
    with honest latency instead of a timeout; latency_ms is the measured
    wall time either way. model names the model that answered (or the
    last one tried, on failure); connect_ms is a TCP connect probe to
    the API host (None when unreachable) and ttfb_ms is request dispatch
    to response headers (None when no response arrived) — together they
    localise a stall: fast connect + no first byte = the stall is after
    connect, on the network path or at OpenRouter."""
    started = time.monotonic()
    if not os.getenv("OPENROUTER_API_KEY", "").strip():
        return {"ok": False, "mode": "template", "latency_ms": 0,
                "error": "OPENROUTER_API_KEY is not set",
                "model": None, "connect_ms": None, "ttfb_ms": None}
    timing: dict = {}
    try:
        _openrouter_post("say hi",
                     generation_config={"maxOutputTokens": PROBE_MAX_TOKENS,
                                        "reasoning": {
                                            "max_tokens": PROBE_REASONING_MAX_TOKENS,
                                            "exclude": True}},
                     timeout_s=OPENROUTER_TEST_TIMEOUT_S, timing=timing)
    except Exception as exc:  # noqa: BLE001 - the error IS the result
        _record_openrouter_error(exc)
        return {"ok": False, "mode": "template",
                "latency_ms": int((time.monotonic() - started) * 1000),
                "error": f"{type(exc).__name__}: {exc}",
                "model": timing.get("model"),
                "connect_ms": _ms(timing.get("connect_ms")),
                "ttfb_ms": _ms(timing.get("ttfb_ms"))}
    LAST_OPENROUTER_ERROR.clear()  # a success clears the stale failure
    return {"ok": True, "mode": "openrouter",
            "latency_ms": int((time.monotonic() - started) * 1000),
            "error": None,
            "model": timing.get("model"),
            "connect_ms": _ms(timing.get("connect_ms")),
            "ttfb_ms": _ms(timing.get("ttfb_ms"))}


def _stream_model_once(model: str, api_key: str, payload: dict,
                       headers: dict, started: float,
                       read_timeout_s: float) -> Iterator[str]:
    """Yield SSE text chunks from ONE model via the chat completions
    endpoint ("stream": true). Raises on any failure (no key, HTTP error,
    timeout, empty stream); the caller retries with the next model only
    when nothing was yielded yet. `started` is the SHARED stream start,
    so the STREAM_TOTAL_TIMEOUT_S cap spans both attempts;
    read_timeout_s is the per-token read budget for this attempt (capped
    at the time left on the shared cap)."""
    import httpx  # already a core dependency (requirements.txt)

    url = f"{OPENROUTER_API_BASE}/chat/completions"
    chars = 0
    with httpx.Client(timeout=httpx.Timeout(connect=CONNECT_TIMEOUT_S,
                                            read=read_timeout_s,
                                            write=10.0, pool=5.0)) as client:
        with client.stream("POST", url,
                           json=payload, headers=headers) as resp:
            if resp.status_code >= 400:
                try:
                    resp.read()
                    detail = (resp.json().get("error") or {}).get("message", "")
                except Exception:
                    detail = ""
                if resp.status_code == 404:
                    raise RuntimeError(
                        f"OpenRouter model not found: {model} "
                        "(retired or misspelled — check OPENROUTER_MODEL)")
                raise RuntimeError(
                    f"OpenRouter API error HTTP {resp.status_code}: "
                    f"{detail or 'no detail'}")
            for line in resp.iter_lines():
                if time.monotonic() - started > STREAM_TOTAL_TIMEOUT_S:
                    raise TimeoutError(
                        f"OpenRouter stream exceeded {STREAM_TOTAL_TIMEOUT_S}s")
                line = line.strip()
                if not line.startswith("data:"):
                    continue
                data = line[5:].strip()
                if not data or data == "[DONE]":
                    continue
                text = _extract_chunk_text(json.loads(data))
                if not text:
                    continue
                chars += len(text)
                yield text
    if chars == 0:
        raise RuntimeError("OpenRouter stream returned no text")


def stream_openrouter_reply(message: str, language: str,
                        price_ctx: dict | None = None,
                        is_first: bool = True) -> Iterator[str]:
    """Yield OpenRouter reply text as it arrives, via the chat completions
    endpoint ("stream": true). Raises on any failure (no key, HTTP error,
    timeout, empty stream); the caller falls back to template when
    nothing was yielded yet. Logs first-token + total latency at info
    level; never logs the key or the prompt.

    Bounding: each read between tokens is limited by OPENROUTER_TIMEOUT_S
    (default 20s), and the whole stream by STREAM_TOTAL_TIMEOUT_S. No
    daemon-thread backstop is used here (unlike _openrouter_post): a generator
    yields incrementally, so a thread join cannot bound it — the httpx
    read timeout is the bound.

    Fallback chain: if a model fails BEFORE the first token
    (HTTP error, timeout, empty stream), the stream restarts with the
    next model in the three-model chain, sharing the same
    STREAM_TOTAL_TIMEOUT_S deadline
    (each retry's per-token read timeout is capped at the time left).
    Once a token has been yielded there is no retry: the caller keeps
    the partial reply (mode "openrouter") and the failure becomes an error
    event. A failure before any token carries a openrouter_models_tried
    attribute naming every model attempted."""
    api_key = os.getenv("OPENROUTER_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError("OPENROUTER_API_KEY is not set")
    language = _selected_language(language)
    prompt = _openrouter_prompt(message, language, price_ctx)
    base_payload = {
        "messages": [
            {"role": "system", "content": _system_instruction(
                is_first, _greeting_language(message, language))},
            {"role": "user", "content": prompt},
        ],
        "stream": True,
    }
    headers = {"Authorization": f"Bearer {api_key}",
               "Content-Type": "application/json"}
    started = time.monotonic()
    first_token_ms: int | None = None
    chars = 0
    chain = _model_chain()
    tried: list[str] = []
    last_exc: Exception | None = None
    for i, model in enumerate(chain):
        remaining_total = STREAM_TOTAL_TIMEOUT_S - (time.monotonic() - started)
        if remaining_total <= 0:
            break  # no time left for another attempt: do not exceed the cap
        tried.append(model)
        payload = dict(base_payload)
        payload["model"] = model
        try:
            for text in _stream_model_once(
                    model, api_key, payload, headers, started,
                    read_timeout_s=min(_openrouter_timeout_s(), remaining_total)):
                if first_token_ms is None:
                    first_token_ms = int((time.monotonic() - started) * 1000)
                chars += len(text)
                yield text
            break  # completed with text (an empty stream raises inside)
        except Exception as exc:  # noqa: BLE001 - fall through, then re-raise
            last_exc = exc
            if chars > 0:
                raise  # tokens already went out: no retry, keep the partial
            if i + 1 < len(chain):
                logger.warning(
                    "OpenRouter stream model %s failed (%s: %s); retrying with %s",
                    model, type(exc).__name__, exc, chain[i + 1])
    if chars == 0:
        if last_exc is None:
            last_exc = TimeoutError(
                f"OpenRouter stream exceeded {STREAM_TOTAL_TIMEOUT_S}s")
        last_exc.openrouter_models_tried = tried  # type: ignore[attr-defined]
        raise last_exc
    logger.info("OpenRouter stream done: first_token_ms=%s total_ms=%d chars=%d",
                first_token_ms, int((time.monotonic() - started) * 1000), chars)


def generate_reply(message: str, language: str = "bn",
                   context_docs: list[dict] | None = None,
                   price_ctx: dict | None = None,
                   is_first: bool = True) -> dict:
    """Generate an assistant reply. Never raises for OpenRouter problems: any
    failure (no key, timeout, API error) falls back to the template path
    and returns mode "template". context_docs feeds ONLY the template
    fallback — the OpenRouter path answers from its own knowledge.
    price_ctx is the live-price context dict from rag.live_price_context
    (v7.27); a legacy list/None means "no live prices obtained".
    is_first: True only for the first exchange of a chat — the model may
    greet once then; follow-ups never greet (Maruf, 4 Dec)."""
    language = _selected_language(language)
    context_docs = context_docs or []
    price_ctx = _normalize_price_ctx(price_ctx)
    if os.getenv("OPENROUTER_API_KEY", "").strip():
        try:
            reply = _call_openrouter(message, language, price_ctx,
                                     is_first=is_first)
            LAST_OPENROUTER_ERROR.clear()  # a success clears the stale failure
            return {"reply": reply, "mode": "openrouter"}
        except Exception as exc:
            _record_openrouter_error(exc)
    return {"reply": template_reply(message, language, context_docs, price_ctx,
                                    is_first=is_first),
            "mode": "template"}
