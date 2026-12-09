"""RAG-lite retrieval for the Krishi Bondhu assistant.

TF-IDF / cosine retrieval over the short markdown notes in docs/knowledge/,
using only scikit-learn (already a project dependency) plus a tiny loader.
The index is built lazily on first use and cached in memory; retrieval is
deterministic (ties break on document title).

`live_price_context` grounds the assistant in live feeds only: BazarDor
for products it carries, and the Dordekha/DAM Dhaka snapshot for tomato
(BazarDor has no tomato). It never uses stored PriceRecord rows. Only
exact named products are returned; an unrelated row is never substituted.
"""
from __future__ import annotations

import os
import re
from pathlib import Path

from . import bazardor, dordekha

DEFAULT_KNOWLEDGE_DIR = Path(__file__).resolve().parents[3] / "docs" / "knowledge"


def knowledge_dir() -> Path:
    override = os.getenv("KNOWLEDGE_DIR", "").strip()
    return Path(override) if override else DEFAULT_KNOWLEDGE_DIR


def _parse_doc(path: Path) -> dict:
    text = path.read_text(encoding="utf-8")
    lines = [ln.rstrip() for ln in text.splitlines()]
    title = path.stem
    body_lines: list[str] = []
    bullets: list[str] = []
    for ln in lines:
        if ln.startswith("# ") and title == path.stem:
            title = ln[2:].strip()
            continue
        if ln.lower().startswith("source:"):
            continue
        if ln.strip():
            body_lines.append(ln)
        if ln.startswith("- "):
            bullets.append(ln[2:].strip())
    body = "\n".join(body_lines)
    snippet = body[:400].strip()
    return {"title": title, "ref": path.name, "body": body,
            "snippet": snippet, "bullets": bullets}


def load_docs(directory: Path | None = None) -> list[dict]:
    """Load every *.md file in the knowledge directory, sorted by filename."""
    d = directory or knowledge_dir()
    if not d.is_dir():
        return []
    return [_parse_doc(p) for p in sorted(d.glob("*.md"))]


# --- Lazy in-memory TF-IDF index -------------------------------------------
_index: dict | None = None


def _get_index() -> dict | None:
    global _index
    if _index is not None:
        return _index
    docs = load_docs()
    if not docs:
        _index = {"docs": [], "matrix": None, "vectorizer": None}
        return _index
    from sklearn.feature_extraction.text import TfidfVectorizer
    from sklearn.metrics.pairwise import cosine_similarity  # noqa: F401  (import guard)

    # English stop words are excluded: without them, common words ("what",
    # "is", "the") dominated the cosine score, so an unrelated question like
    # "What is the capital of France?" retrieved market-prices-explainer.md
    # at 0.25 — higher than some genuine matches — and the template reply
    # quoted its bullets as if they answered the question. Bangla tokens
    # are unaffected (the stop list is English-only; docs carry Bangla
    # titles such as টমেটো, so Bangla queries still match).
    vectorizer = TfidfVectorizer(stop_words="english")
    matrix = vectorizer.fit_transform([f"{d['title']}\n{d['body']}" for d in docs])
    _index = {"docs": docs, "matrix": matrix, "vectorizer": vectorizer}
    return _index


def reset_index() -> None:
    """Drop the cached index (used by tests that point KNOWLEDGE_DIR elsewhere)."""
    global _index
    _index = None


def retrieve(query: str, top_k: int = 3) -> list[dict]:
    """Return the top_k most relevant docs as {title, ref, snippet, score}.

    Only docs with a cosine similarity above zero are returned, so an
    unrelated question yields an empty list instead of a random note.
    Deterministic: ties break on title.
    """
    query = (query or "").strip()
    if not query or top_k <= 0:
        return []
    idx = _get_index()
    if not idx["docs"] or idx["matrix"] is None:
        return []
    from sklearn.metrics.pairwise import cosine_similarity

    q_vec = idx["vectorizer"].transform([query])
    scores = cosine_similarity(q_vec, idx["matrix"])[0]
    ranked = sorted(
        ((float(scores[i]), idx["docs"][i]) for i in range(len(idx["docs"]))
         if scores[i] > 0),
        key=lambda pair: (-pair[0], pair[1]["title"]),
    )
    return [{"title": d["title"], "ref": d["ref"], "snippet": d["snippet"],
             "bullets": d["bullets"], "score": round(s, 4)}
            for s, d in ranked[:top_k]]


# --- Live price context (BazarDor, v7.27) -----------------------------------
# Words that mark a question as asking for a price. Bangla words match
# as substrings; short Latin words match as whole tokens only, so "dam"
# never matches "damage". "কত" on its own is NOT enough ("কতদিনে ফসল
# হবে" asks about days, not price) — it only counts as a standalone
# token together with a matched product (see live_price_context).
# Banglish "dam"/"koto" are price words too (Maruf's users write
# Banglish as often as Bangla script).
_PRICE_WORDS_BN = ("দাম", "দর", "মূল্য", "how much")
_PRICE_WORDS_LATIN = frozenset({"price", "rate", "cost", "dam", "daam",
                                "koto"})

# Pre-filter so an unrelated chat ("What is the capital of France?")
# never pays for a network fetch: the live feed is consulted only when
# the query carries a price word, "কত", or one of these known product
# names/slug tokens. This is ONLY a gate — actual matching always runs
# against the live payload, so a product the API adds later is still
# found whenever the query carries a price word. Names/slugs as listed
# by the live API on 7 Dec 2026 (33 products).
_KNOWN_PRODUCT_TOKENS = frozenset({
    "আলু", "পেঁয়াজ", "কাঁচামরিচ", "বেগুন", "ঢেঁড়স",
    "স্বর্ণমাছি চাল", "মিনিকেট চাল", "নাজির চাল", "বাটাম সাইজ চাল",
    "মসুর ডাল", "মুগ ডাল", "ছোলা", "আমন ডাল",
    "সরিষার তেল", "পাম তেল", "ঘানি ভাঙা সরিষার তেল",
    "রুই মাছ", "তেলাপিয়া", "ইলিশ মাছ", "কাতলা মাছ", "চিংড়ি মাছ",
    "মুরগির মাংস", "গরুর মাংস", "খাসির মাংস", "হাঁসের মাংস",
    "ডিম", "দুধ", "দই", "মাখন", "আদা", "রসুন", "মরিচ গুঁড়া",
    "ধনেপাতা গুঁড়া", "টমেটো",
    "alu", "peyaj", "kaccha-moric", "begun", "dhenders", "chal",
    "mosur-dal", "mug-dal", "chola-dal", "sorishar-tel", "pam-tel",
    "rui-mach", "telapiya-mach", "ilish-mach", "katla-mach",
    "chingri-mach", "murgi-r-mangsho", "goru-r-mangsho",
    "khasir-mangsho", "hanser-mangsho", "dim", "dudh", "doi",
    "mokhhan", "ada", "roshun", "morich-gunda", "dhanepata-gunda",
    "tomato", "tomatoes",
})

# Common English names -> BazarDor slug. Matching aid only, never data:
# an alias only matches when that slug is present in the live payload,
# so a stale alias can never invent a product. Tomato is handled from
# Dordekha/DAM below because BazarDor carries no tomato.
_ENGLISH_ALIASES = {
    "potato": "alu", "potatoes": "alu",
    "onion": "peyaj", "onions": "peyaj",
    "brinjal": "begun", "eggplant": "begun",
    "chili": "kaccha-moric", "chilli": "kaccha-moric",
    "green chili": "kaccha-moric", "green chilli": "kaccha-moric",
    "okra": "dhenders", "lady's finger": "dhenders",
    "rice": "miniket-chal",
    "lentil": "mosur-dal", "lentils": "mosur-dal",
    "mustard oil": "sorishar-tel", "palm oil": "pam-tel",
    "rohu": "rui-mach", "tilapia": "telapiya-mach",
    "hilsa": "ilish-mach", "catla": "katla-mach",
    "shrimp": "chingri-mach", "prawn": "chingri-mach",
    "chicken": "murgi-r-mangsho", "beef": "goru-r-mangsho",
    "mutton": "khasir-mangsho", "duck": "hanser-mangsho",
    "egg": "dim", "eggs": "dim", "milk": "dui-dudh",
    "curd": "doi", "yogurt": "doi", "butter": "mokhhan",
    "ginger": "ada", "garlic": "roshun",
    "chili powder": "morich-gunda", "chilli powder": "morich-gunda",
    "coriander": "dhanepata-gunda",
}

_TOKEN_SPLIT_RE = re.compile(r"[^\w\u0980-\u09ff]+")


def _known_token_hit(query_l: str, query_tokens: set[str]) -> bool:
    """Pre-filter gate: does the query name a known product? Single
    tokens must match a whole query token ("alu" never matches "salad");
    multi-word names match as phrases."""
    for t in _KNOWN_PRODUCT_TOKENS:
        if " " in t:
            if t in query_l:
                return True
        elif t in query_tokens:
            return True
    return False


_BANGLA_SUFFIXES = ("গুলো", "গুলি", "দের", "য়ের", "এর", "ের", "তে", "টা", "টি", "র", "ে", "য়")
_BANGLISH_SUFFIXES = ("gulo", "gula", "der", "er", "te", "ta", "e")


def _bangla_name_matches(name: str, query_tokens: set[str]) -> bool:
    """Exact Bangla product token, allowing only common case suffixes.

    This keeps আলুর/টমেটোর matching while preventing চাল inside চালু
    (or any other unrelated longer word) from becoming a price match.
    Multi-word names are checked token-by-token in sequence by caller via
    phrase handling below.
    """
    if " " in name:
        return False
    for token in query_tokens:
        if token == name:
            return True
        if token.startswith(name) and token[len(name):] in _BANGLA_SUFFIXES:
            return True
    return False


def _slug_token_matches(token: str, query_tokens: set[str]) -> bool:
    """Exact Banglish slug token plus a small suffix whitelist.

    The old >=4-letter substring rule matched e.g. "mach" in "machine"
    and "chal" in "chalu". Suffix forms such as peyajer (peyaj+er) still
    match, unrelated containing words do not.
    """
    for qt in query_tokens:
        if qt == token:
            return True
        if qt.startswith(token) and qt[len(token):] in _BANGLISH_SUFFIXES:
            return True
    return False


def _product_matches(product: dict, query_l: str,
                     query_tokens: set[str]) -> bool:
    """Does this live-feed product appear exactly in the query?"""
    name = (product.get("name_bn") or "").lower()
    if name:
        if " " in name:
            # Phrase names may carry a suffix on the final word
            # (সরিষার তেলের); check the phrase and that one form only.
            if name in query_l or f"{name}র" in query_l or f"{name}ের" in query_l:
                return True
        elif _bangla_name_matches(name, query_tokens):
            return True
    slug = (product.get("slug") or "").lower()
    if slug:
        if "-" in slug and slug.replace("-", " ") in query_l:
            return True
        # Generic slug fragments are not product identities on their own:
        # "tel" (oil), "mach" (fish), "mangsho" (meat), "dal", "chal"
        # etc. must not pull in every product sharing the fragment.
        generic = {"tel", "mach", "mangsho", "dal", "chal", "gunda", "r"}
        meaningful = [t for t in slug.split("-") if t and t not in generic]
        # For a one-token slug that token is the identity. For compound
        # slugs require the first meaningful token (sorishar, rui, murgi)
        # rather than any shared fragment.
        if meaningful and _slug_token_matches(meaningful[0], query_tokens):
            return True
    for word, alias_slug in _ENGLISH_ALIASES.items():
        if alias_slug != slug:
            continue
        if " " in word:
            if word in query_l:
                return True
        elif word in query_tokens:
            return True
    return False


def _tomato_named(query_l: str, query_tokens: set[str]) -> bool:
    return (_bangla_name_matches("টমেটো", query_tokens)
            or "tomato" in query_tokens or "tomatoes" in query_tokens)


def _tomato_row() -> tuple[dict | None, dict | None]:
    """Exact tomato row from the Dordekha/DAM Dhaka snapshot.

    Returns (row, snapshot). The basket in dordekha.py only accepts the
    exact commodity name "Tomato" with retail avg > 0, so Tomato
    (Imported) or any other product can never be substituted.
    """
    snapshot = dordekha.get_district_prices("Dhaka")
    if not snapshot:
        return None, None
    for r in snapshot.get("rows", []):
        if r.get("key") != "tomato":
            continue
        return {
            "product_name": r.get("name_bn") or "টমেটো",
            "product_name_en": r.get("name_en") or "Tomato",
            "price_per_unit": r.get("retail_avg"),
            "retail_min": r.get("retail_min"),
            "retail_max": r.get("retail_max"),
            "unit": r.get("unit_en") or "kg",
            "unit_bn": r.get("unit_bn") or "কিলোগ্রাম",
            "price_date": r.get("price_date"),
            "source_kind": "dordekha",
        }, snapshot
    return None, snapshot


def live_price_context(query: str, limit: int = 5) -> dict:
    """Exact live prices for products named in the query.

    BazarDor supplies its products; tomato comes from Dordekha/DAM
    Dhaka. Rows are exact-product only. When tomato is asked but no
    exact tomato row is available, `unavailable_product` names tomato
    so callers can say that plainly instead of quoting another product.
    """
    empty = {"available": False, "source": bazardor.SOURCE,
             "fetched_at": None, "rows": [], "price_asked": False}
    query_l = (query or "").lower()
    if not query_l.strip():
        return dict(empty)
    query_tokens = {t for t in _TOKEN_SPLIT_RE.split(query_l) if t}
    price_word = (any(w in query_l for w in _PRICE_WORDS_BN)
                  or not query_tokens.isdisjoint(_PRICE_WORDS_LATIN))
    tomato_named = _tomato_named(query_l, query_tokens)
    if (not price_word and "কত" not in query_l
            and not _known_token_hit(query_l, query_tokens)):
        return dict(empty)

    payload = bazardor.get_prices()
    rows: list[dict] = []
    if payload is not None:
        for p in payload.get("products", []):
            if _product_matches(p, query_l, query_tokens):
                rows.append({
                    "product_name": p["name_bn"],
                    "price_per_unit": p["today"],
                    "unit": p["unit"],
                    "yesterday": p["yesterday"],
                    "change_dir": p["change_dir"],
                    "change_pct": p["change_pct"],
                    "source_kind": "bazardor",
                })
            if len(rows) >= limit:
                break

    price_asked = price_word or ("কত" in query_tokens and bool(rows or tomato_named))
    # A product mention without a price question (e.g. tomato storage)
    # must not trigger a price fetch/section.
    if tomato_named and price_asked and len(rows) < limit:
        tomato, snapshot = _tomato_row()
        if tomato is not None:
            rows.append(tomato)
            return {
                "available": True,
                "source": snapshot.get("source", dordekha.SOURCE),
                "source_kind": "dordekha" if len(rows) == 1 else "mixed",
                "fetched_at": snapshot.get("fetched_at"),
                "date": tomato.get("price_date") or snapshot.get("date"),
                "district": snapshot.get("district", "Dhaka"),
                "district_bn": snapshot.get("district_bn", "ঢাকা"),
                "rows": rows,
                "price_asked": True,
            }
        # Exact tomato unavailable: never fall through to potato or any
        # other row as a substitute. If the user also named another
        # product, its exact row may still be shown, with tomato flagged.
        return {
            "available": bool(rows),
            "source": dordekha.SOURCE,
            "source_kind": "dordekha",
            "fetched_at": snapshot.get("fetched_at") if snapshot else None,
            "date": snapshot.get("date") if snapshot else None,
            "district": "Dhaka",
            "district_bn": "ঢাকা",
            "rows": rows,
            "price_asked": True,
            "unavailable_product": "tomato",
        }

    if payload is None:
        return {**empty, "price_asked": price_word}
    return {"available": True, "source": payload.get("source", bazardor.SOURCE),
            "source_kind": "bazardor",
            "fetched_at": payload.get("fetched_at"),
            "rows": rows, "price_asked": price_asked}
