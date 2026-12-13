import hmac
import importlib
import logging
import os
import pkgutil
import secrets
import uuid
from contextlib import asynccontextmanager
from datetime import date, timedelta
from pathlib import Path
from fastapi import BackgroundTasks, FastAPI, Depends, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy.orm import Session
from sqlalchemy import text, update, case, func
from sqlalchemy.orm import selectinload, contains_eager
from dotenv import load_dotenv
from .config import get_hub, upload_dir, utcnow
from .database import Base, SessionLocal, engine, get_db, escape_like
from . import models, schemas
from . import routers as routers_pkg
from .security import (hash_password, verify_password, create_access_token,
                       get_current_user, get_optional_user, require_role, hash_token,
                       issue_refresh_token, revoke_all_refresh_tokens)
from .services.audit import log_audit
from .services.bn_text import order_status_bn, qty_bn, unit_bn
from .services.datasources import prices as price_ds
from .services.datasources import synthetic
from .services.delivery_fee import cart_weight_kg, delivery_fee_for
from .services.matching import calculate_match
from .services import price_labels as _price_labels
from .services.rate_limit import login_limiter, register_limiter, forgot_limiter, verify_limiter, track_limiter, guest_checkout_limiter
from .services.scheduler import start_scheduler, stop_scheduler

load_dotenv()
# Uvicorn configures only its own loggers, so without this the app's
# INFO logs (e.g. assistant stream latency) would be silently dropped;
# only WARNING+ reaches stderr via the last-resort handler. basicConfig
# is a no-op when a logging config already attached a root handler.
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Known demo/placeholder secrets that must never sign tokens in production.
# (security.py separately rejects its own dev default and short keys.)
DEMO_SECRET_KEYS = frozenset({
    "replace-this-with-a-long-random-secret-key",
    "demo-only-change-me-in-production",
    "dev-only-change-this-secret",
})


def validate_production_config(environment=None, secret_key=None,
                               database_url=None):
    """Fail fast in production on unsafe config. Pure function of its
    arguments (None = read from the environment) so tests can call it
    directly without importing this module under a production env.

    Raises RuntimeError when ENVIRONMENT=production and: SECRET_KEY is
    missing, shorter than 32 chars, or a known demo value; or DATABASE_URL
    is SQLite (the demo fallback must never serve production traffic).
    In any other environment it is a no-op.
    """
    env = (environment if environment is not None
           else os.getenv("ENVIRONMENT", "development")).lower()
    if env != "production":
        return
    key = secret_key if secret_key is not None else os.getenv("SECRET_KEY", "")
    if not key or len(key) < 32:
        raise RuntimeError(
            "Refusing to start in production: SECRET_KEY must be set and at "
            "least 32 characters long.")
    if key in DEMO_SECRET_KEYS:
        raise RuntimeError(
            "Refusing to start in production: SECRET_KEY is a known demo value.")
    db_url = (database_url if database_url is not None
              else os.getenv("DATABASE_URL", ""))
    if db_url.startswith("sqlite"):
        raise RuntimeError(
            "Refusing to start in production: DATABASE_URL points at SQLite; "
            "configure MySQL.")


def validate_production_mailer(environment=None, mailer_configured=None):
    """Fail fast in production when no mailer is configured. Pure function
    of its arguments (None = read from the environment / the mailer
    service) so tests can call it directly.

    Why: the forgot-password and register flows return the plaintext
    reset code / verification token in the response ONLY when
    ENVIRONMENT != production AND no mailer is configured. If the
    production ENVIRONMENT var is ever dropped AND the mailer is
    misconfigured, those codes leak in API responses. Refusing to start
    closes that hole the same fail-closed way the SECRET_KEY and schema
    guards do. In any other environment it is a no-op.
    """
    env = (environment if environment is not None
           else os.getenv("ENVIRONMENT", "development")).lower()
    if env != "production":
        return
    configured = (mailer_configured if mailer_configured is not None
                  else _mailer_configured())
    if not configured:
        raise RuntimeError(
            "Refusing to start in production: no mailer is configured "
            "(no Brevo/Mailjet/Postmark/SendGrid key and no SMTP "
            "credentials), so password-reset codes and email-verification "
            "tokens could not be delivered — wire a mailer first.")


def get_cors_origins(environment=None, raw_origins=None):
    """Compute the CORS allow-list. Pure function of its arguments (None =
    read from the environment) so tests can call it directly.

    Production fail-closed: a "*" in FRONTEND_ORIGINS refuses to start
    (credentials + wildcard is never safe), and an unset FRONTEND_ORIGINS
    yields an empty allow-list (same-origin only — the API serves the SPA
    itself in production). Development keeps the historical default.
    """
    env = (environment if environment is not None
           else os.getenv("ENVIRONMENT", "development")).lower()
    raw = (raw_origins if raw_origins is not None
           else os.getenv("FRONTEND_ORIGINS"))
    if raw is None:
        return [] if env == "production" else ["http://127.0.0.1:5500",
                                               "http://localhost:5500"]
    origins = [x.strip() for x in raw.split(",") if x.strip()]
    if env == "production" and "*" in origins:
        raise RuntimeError(
            "Refusing to start in production: FRONTEND_ORIGINS must not "
            "contain '*' (list the exact origins instead).")
    return origins


def docs_enabled(environment=None):
    """Whether the interactive API docs (/docs, /redoc, /openapi.json) are
    served. Disabled in production: the docs expose the full API surface
    and are not needed by the SPA. Pure function of its argument (None =
    read from the environment) so tests can call it directly."""
    env = (environment if environment is not None
           else os.getenv("ENVIRONMENT", "development")).lower()
    return env != "production"


validate_production_config()
Base.metadata.create_all(bind=engine)


def find_missing_model_columns(engine_=None, metadata=None):
    """Columns the SQLAlchemy models require but the live database lacks.

    A table that does not exist at all is SKIPPED: a fresh database gets
    its schema from create_all()/migrations, and a missing table already
    fails loudly on first use. The dangerous case is the opposite — the
    table exists but an older revision's shape (see below) — because the
    app then boots fine and every query touching the column fails at
    runtime. Returns e.g. ["orders.payment_method"].
    """
    from sqlalchemy import inspect as sa_inspect

    meta = Base.metadata if metadata is None else metadata
    insp = sa_inspect(engine_ or engine)
    live_tables = set(insp.get_table_names())
    missing = []
    for table_name, table in meta.tables.items():
        if table_name not in live_tables:
            continue
        live_cols = {c["name"] for c in insp.get_columns(table_name)}
        for col in table.columns:
            if col.name not in live_cols:
                missing.append(f"{table_name}.{col.name}")
    return missing


def validate_live_schema(engine_=None):
    """Fail fast when the live database predates a migration the code needs.

    Root cause of the v4 cart outage (2 Dec 2026): v4 added
    orders.payment_method (migration e7f3a1b9c2d4), but a database created
    by seed_demo.py (Base.metadata.create_all) can NEVER receive it via
    a plain `alembic upgrade head` — the first migration dies with
    "table ... already exists". The app then booted happily and EVERY
    order create, order list and buyer dashboard failed with a generic
    500 ("table orders has no column named payment_method"), while the
    cart itself (pure localStorage) kept working — so it looked like a
    cart bug. Refusing to start here turns that silent breakage into a
    loud startup error naming the exact recovery.

    The recovery path below is real: migrations e7f3a1b9c2d4 and
    8f7e6d5c4b3a are idempotent (v7 fix) — they skip any column the
    create_all database already has — so stamping to c9d8e7f6a5b4 and
    upgrading to head works on a seed-created database (proven on a
    throwaway seed DB: stamp -> upgrade head reaches 8f7e6d5c4b3a,
    then a COD checkout succeeds).
    """
    missing = find_missing_model_columns(engine_)
    if not missing:
        return
    raise RuntimeError(
        "FarmMarket refusing to start: the live database schema is "
        f"missing columns the app requires: {', '.join(missing)}. "
        "This database predates the migration that adds them — most "
        "likely it was created by seed_demo.py (create_all), which "
        "a plain 'alembic upgrade head' cannot upgrade (it fails "
        "with 'table ... already exists'). Recovery: stamp alembic to "
        "the revision matching this database's schema, then upgrade — "
        "the migrations skip columns the database already has, so "
        "this works on a seed-created database: 'alembic stamp "
        "c9d8e7f6a5b4' then 'alembic upgrade head', and restart. "
        "(A database created by the CURRENT create_all already has "
        "every column; stamp it to head instead: 'alembic stamp head'.)"
    )


validate_live_schema()


def _backfill_price_history():
    """Seed the synthetic hub-price history on boot when the
    PriceObservation table is empty (SQA D4, 4 Dec): databases created
    before seed_demo gained the synthetic history — and any DB that
    never ran the seed — showed an empty "হাব অনুযায়ী সর্বশেষ দাম"
    section while the map, fed by PriceRecord rows, still showed hub
    prices. Same generator + seed as seed_demo.py, so the rows are the
    labelled demo history, never invented per-request data. Runs once:
    upsert_prices skips rows already present. Never blocks startup —
    any failure is logged and the section keeps its empty state.
    Skipped under pytest so tests keep their own fixtures."""
    if os.getenv("PYTEST_CURRENT_TEST"):
        return
    db = SessionLocal()
    try:
        if db.query(models.PriceObservation).count() > 0:
            return
        hubs = [h for h in (get_hub(h) for h in
                            ("dhaka", "chattogram", "rajshahi", "khulna", "sylhet"))
                if h is not None]
        rows = synthetic.synthetic_rows(hubs=hubs, years=2, freq="W",
                                        end=date.today().isoformat(), seed=7)
        result = price_ds.upsert_prices(db, rows)
        logger.info("Backfilled synthetic price history: %s", result)
    except Exception as exc:  # noqa: BLE001 - startup must never fail on this
        logger.warning("Price-history backfill skipped: %s: %s",
                       type(exc).__name__, exc)
    finally:
        db.close()


def _verify_demo_accounts():
    """Mark the demo accounts verified on boot (SQA N5, 4 Dec).

    Demo accounts live at @farmmarket.demo, which is not a real mailbox,
    so they can never complete email verification — yet the unverified
    banner showed on every page for every demo login. Only the seed demo
    addresses are touched; real users are never modified. Idempotent.
    Skipped under pytest.
    """
    if os.getenv("PYTEST_CURRENT_TEST"):
        return
    db = SessionLocal()
    try:
        updated = (db.query(models.User)
                   .filter(models.User.email.like("%@farmmarket.demo"),
                           models.User.email_verified.is_(False))
                   .update({"email_verified": True},
                           synchronize_session=False))
        if updated:
            db.commit()
            logger.info("Marked %s demo account(s) email-verified", updated)
        else:
            db.rollback()
    except Exception as exc:  # noqa: BLE001 - startup must never fail on this
        logger.warning("Demo-account verification skipped: %s: %s",
                       type(exc).__name__, exc)
        try:
            db.rollback()
        except Exception:
            pass
    finally:
        db.close()


def _heal_completed_orders():
    """ND-5 (SQA, 4 Dec): rows completed by the farmer while their delivery
    was merely assigned could advance to picked_up/in_transit afterwards,
    leaving the order "সম্পন্ন" with a delivery still "পথে আছে". Such an
    order is genuinely still in progress, so it goes back to accepted.
    The extended G4 guard above prevents new ones.
    v7.26 (9a): the filter also covers "assigned" — a completed order
    whose delivery is merely assigned is the same divergence one step
    earlier (live order #5: completed while assigned, then the delivery
    moved). The write-time flip in routers/deliveries.py keeps new rows
    from diverging; this heal repairs the legacy ones. Idempotent;
    skipped under pytest."""
    if os.getenv("PYTEST_CURRENT_TEST"):
        return
    db = SessionLocal()
    try:
        updated = (db.query(models.Order)
                   .filter(models.Order.status == "completed",
                           models.Order.delivery_status.in_(("assigned", "picked_up", "in_transit")))
                   .update({"status": "accepted"}, synchronize_session=False))
        if updated:
            db.commit()
            logger.info("Healed %s completed order(s) with delivery still in progress", updated)
        else:
            db.rollback()
    except Exception as exc:  # noqa: BLE001 - startup must never fail on this
        logger.warning("Completed-order heal skipped: %s: %s",
                       type(exc).__name__, exc)
        try:
            db.rollback()
        except Exception:
            pass
    finally:
        db.close()


def _heal_order_product_identity():
    """v7.22 (SQA, 5 Dec): an order created by accepting an offer must
    show the offer's product everywhere — buyer list/detail, farmer
    list/detail, transporter deliveries, track, message threads. The
    accept path already writes product_id from the offer, but rows
    whose product_id disagrees with their accepted offer (created
    before that invariant, or by any path that diverged) made the same
    order show a different product in different views. The accepted
    offer is the source of truth: repair product_id from it, so the
    live views become correct from the stored data alone — no re-seed,
    no migration. Quantity/price are left as recorded (the agreed
    offer price). Idempotent; skipped under pytest."""
    if os.getenv("PYTEST_CURRENT_TEST"):
        return
    db = SessionLocal()
    try:
        fixed = 0
        orders = (db.query(models.Order)
                  .filter(models.Order.offer_id.isnot(None)).all())
        for o in orders:
            offer = db.query(models.Offer).filter_by(id=o.offer_id).first()
            if offer and offer.product_id != o.product_id:
                o.product_id = offer.product_id
                fixed += 1
        if fixed:
            db.commit()
            logger.info("Healed %s order(s) whose product disagreed with their accepted offer", fixed)
        else:
            db.rollback()
    except Exception as exc:  # noqa: BLE001 - startup must never fail on this
        logger.warning("Order-product heal skipped: %s: %s",
                       type(exc).__name__, exc)
        try:
            db.rollback()
        except Exception:
            pass
    finally:
        db.close()


@asynccontextmanager
def _heal_duplicate_threads():
    """v7.25 (SQA, 6 Dec — duplicate threads): the inbox showed two
    "Rahim Uddin · টমেটো" threads for one conversation — the old
    create-or-find keyed on the (listing, offer) tuple, so the same
    pair + product opened from different entry points (product page vs
    offers page vs order detail) created separate threads that display
    identically. create_or_find now dedupes by product, but rows
    created before that stay duplicated. The heal removes ONLY empty
    duplicates: same participants + same product as another thread,
    zero messages — keeping the thread that has messages (or the
    earliest if none do). A thread with messages is NEVER deleted, so
    no user content is ever lost. Idempotent; skipped under pytest."""
    if os.getenv("PYTEST_CURRENT_TEST"):
        return
    db = SessionLocal()
    try:
        convs = (
            db.query(models.ChatConversation)
            .options(selectinload(models.ChatConversation.listing),
                     selectinload(models.ChatConversation.order)
                     .selectinload(models.Order.product))
            .all()
        )
        offer_ids = [c.offer_id for c in convs if c.offer_id is not None]
        offers_by_id = (
            {o.id: o for o in db.query(models.Offer)
             .filter(models.Offer.id.in_(offer_ids)).all()}
            if offer_ids else {}
        )
        msg_counts = dict(
            db.query(models.ChatMessage.conversation_id,
                     func.count(models.ChatMessage.id))
            .group_by(models.ChatMessage.conversation_id).all()
        )

        def product_key(c):
            if c.listing_id is not None:
                return c.listing_id
            if c.offer_id is not None:
                offer = offers_by_id.get(c.offer_id)
                return offer.product_id if offer else None
            if c.order_id is not None and c.order is not None:
                return c.order.product_id
            return None

        groups: dict = {}
        for c in convs:
            if c.transporter_id is not None:
                peer = c.farmer_id if c.farmer_id is not None else c.buyer_id
                key = ("transporter", c.transporter_id, peer, c.order_id)
            else:
                key = ("farmer-buyer", c.farmer_id, c.buyer_id, product_key(c))
            groups.setdefault(key, []).append(c)

        removed = 0
        for group in groups.values():
            if len(group) < 2:
                continue
            # Keep the thread with the most messages; ties go to the
            # earliest created (then the lowest id, for determinism).
            keep = max(group, key=lambda c: (
                msg_counts.get(c.id, 0),
                -c.created_at.timestamp(),
                -c.id,
            ))
            for c in group:
                if c.id == keep.id:
                    continue
                if msg_counts.get(c.id, 0) > 0:
                    # Two live threads about the same product: never
                    # delete a thread with messages — leave both.
                    logger.warning(
                        "Duplicate-thread heal kept messaged thread %s alongside %s",
                        c.id, keep.id)
                    continue
                db.query(models.ChatMessage).filter_by(
                    conversation_id=c.id).delete(synchronize_session=False)
                db.delete(c)
                removed += 1
        if removed:
            db.commit()
            logger.info("Healed %s empty duplicate thread(s)", removed)
        else:
            db.rollback()
    except Exception as exc:  # noqa: BLE001 - startup must never fail on this
        logger.warning("Duplicate-thread heal skipped: %s: %s",
                       type(exc).__name__, exc)
        try:
            db.rollback()
        except Exception:
            pass
    finally:
        db.close()


def _seed_missing_products():
    """v7.26: new seed products reach an EXISTING local DB without a fresh
    DB or a manual `python seed_demo.py` run — every backend start inserts
    the seed-catalogue products that are missing (by farmer + name), the
    same idempotent rule seed_demo.py uses. Additive only: prices/stock of
    existing rows are never touched. A product whose farmer user does not
    exist yet (e.g. a fresh DB that never ran the seed) is skipped — the
    manual seed still owns fresh-DB setup.

    Also strips the old "ডেমো তালিকা — দাম কেবল উদাহরণ।" sentence from
    stored seed-product descriptions that still carry it (Maruf, 7 Dec:
    all 'demo' wording out) — but only when the description is still the
    seed template (ends with that sentence), never a farmer-edited one.

    v7.27: also BACKFILLS Product.image_url on already-seeded rows whose
    image is still empty — the v7.26 seeder inserted the 18 new products
    without an image, so Maruf's DB shows the leaf placeholder for them.
    Only empty image_url values are filled (from PRODUCT_PHOTOS); a
    farmer-set photo is never overwritten. Idempotent; skipped under
    pytest."""
    if os.getenv("PYTEST_CURRENT_TEST"):
        return
    from app.seed_products import OLD_DEMO_SENTENCE, PRODUCTS, PRODUCT_PHOTOS, product_description
    db = SessionLocal()
    try:
        users = {u.email: u for u in db.query(models.User).filter_by(role="farmer").all()}
        today = date.today()
        new_products = 0
        stripped = 0
        backfilled = 0
        for farmer_email, name, bn_name, price, qty, days in PRODUCTS:
            farmer = users.get(farmer_email)
            if farmer is None:
                continue
            existing = (db.query(models.Product)
                        .filter_by(farmer_id=farmer.id, name=name).first())
            if existing is None:
                db.add(models.Product(
                    farmer_id=farmer.id, name=name, quantity=qty, unit="kg",
                    price_per_unit=price, district=farmer.district,
                    harvest_date=today, available_until=today + timedelta(days=days),
                    description=product_description(bn_name, name),
                    image_url=PRODUCT_PHOTOS.get(name, "")))
                new_products += 1
            elif (existing.description or "").endswith(OLD_DEMO_SENTENCE):
                existing.description = product_description(bn_name, name)
                stripped += 1
            if existing is not None and not (existing.image_url or "").strip():
                photo = PRODUCT_PHOTOS.get(name, "")
                if photo:
                    existing.image_url = photo
                    backfilled += 1
        if new_products or stripped or backfilled:
            db.commit()
            logger.info("Seeded %s missing product(s), stripped demo wording from %s, backfilled %s photo(s)",
                        new_products, stripped, backfilled)
        else:
            db.rollback()
    except Exception as exc:  # noqa: BLE001 - startup must never fail on this
        logger.warning("Startup product seeding skipped: %s: %s",
                       type(exc).__name__, exc)
        try:
            db.rollback()
        except Exception:
            pass
    finally:
        db.close()


async def lifespan(app: FastAPI):
    """Startup/shutdown: the in-app scheduler starts here when enabled
    (SCHEDULER_ENABLED=true). The scheduler module itself refuses to start
    under pytest, so tests constructing this app never spawn background jobs."""
    _backfill_price_history()
    _verify_demo_accounts()
    _heal_completed_orders()
    _heal_order_product_identity()
    _heal_duplicate_threads()
    _seed_missing_products()
    _seed_categories()
    start_scheduler()
    yield
    stop_scheduler()


# v7.29: the four built-in categories. They are rows in the `categories`
# table (seeded below), NOT hardcoded — an admin can add more from
# /admin/categories, and the category bar / filters read the live list.
BASE_CATEGORIES = ["সবজি", "ফল", "শস্য", "অন্যান্য"]
# Built-in category name -> frontend bucket key (the same buckets the
# name-based cropCat() produces: veg/fruit/grain/other).
CATEGORY_BUCKETS = {"সবজি": "veg", "ফল": "fruit", "শস্য": "grain", "অন্যান্য": "other"}


def category_for_name(name: str) -> str:
    """Name-based bucket for a product name — the Python mirror of the
    frontend cropCat(). Used only to backfill category_id on rows that
    predate categories; new listings carry their category explicitly."""
    x = (name or "").lower()
    import re
    if re.search(r"banana|কলা|mango|আম|apple|আপেল|grape|আঙুর|orange|কমলা|guava|পেয়ারা|coconut|নারিকেল|fruit|ফল", x):
        return "fruit"
    if re.search(r"rice|চাল|ধান|wheat|গম|maize|ভুট্টা|dal|ডাল|lentil|mustard|সরিষা|grain|শস্য", x):
        return "grain"
    if re.search(r"jute|পাট|ginger|আদা|garlic|রসুন|turmeric|হলুদ", x):
        return "other"
    return "veg"


def _seed_categories():
    """v7.29: seed the four built-in categories and backfill category_id
    on products that have none (by name bucket). Idempotent, additive
    only — a farmer-set category is never overwritten. No migration:
    the `categories` table already exists. Skipped under pytest."""
    if os.getenv("PYTEST_CURRENT_TEST"):
        return
    db = SessionLocal()
    try:
        cats = {c.name: c for c in db.query(models.Category).all()}
        created = 0
        for name in BASE_CATEGORIES:
            if name not in cats:
                c = models.Category(name=name)
                db.add(c)
                cats[name] = c
                created += 1
        db.flush()
        bucket_to_id = {CATEGORY_BUCKETS[name]: cats[name].id for name in BASE_CATEGORIES}
        backfilled = 0
        for p in db.query(models.Product).filter(models.Product.category_id.is_(None)).all():
            p.category_id = bucket_to_id[category_for_name(p.name)]
            backfilled += 1
        if created or backfilled:
            db.commit()
            logger.info("Seeded %s categor(ies), backfilled category on %s product(s)",
                        created, backfilled)
        else:
            db.rollback()
    except Exception as exc:  # noqa: BLE001 - startup must never fail on this
        logger.warning("Startup category seeding skipped: %s: %s",
                       type(exc).__name__, exc)
        try:
            db.rollback()
        except Exception:
            pass
    finally:
        db.close()


_docs = docs_enabled()
app = FastAPI(title="FARMMARKET API", version="1.1.0",
              description="Demand-driven agricultural marketplace.",
              lifespan=lifespan,
              docs_url="/docs" if _docs else None,
              redoc_url="/redoc" if _docs else None,
              openapi_url="/openapi.json" if _docs else None)
app.add_middleware(CORSMiddleware, allow_origins=get_cors_origins(),
                   allow_credentials=True, allow_methods=["*"], allow_headers=["*"])


@app.middleware("http")
async def security_headers(request: Request, call_next):
    """Baseline security headers on every response.

    No Content-Security-Policy is set here: the SPA loads Leaflet tiles from
    *.tile.openstreetmap.org, Google Fonts, and Recharts/Tailwind inline
    styles, so a wrong CSP would break the demo UI — and a CSP cannot be
    proven safe without running the built SPA. Add one (with a Playwright
    smoke pass) as a follow-up, not blind.
    """
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    # microphone=(self): Krishi Bondhu voice input uses the Web Speech API,
    # which needs microphone permission. This middleware also serves the SPA
    # HTML in production, so microphone=() would silently break voice input
    # for every deployed user (dev is unaffected — vite serves the HTML
    # there, without this header). camera stays blocked: no getUserMedia
    # anywhere (image attach is a plain file input, no capture attribute);
    # geolocation is unused.
    response.headers["Permissions-Policy"] = "camera=(), microphone=(self), geolocation=()"
    return response


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    """Last-resort 500: generic detail to the client, full traceback in the
    server log. HTTPException is NOT swallowed — Starlette dispatches it to
    its own handler first, so 404/401/422 shapes are unchanged."""
    logger.exception("Unhandled error on %s %s", request.method, request.url.path)
    return JSONResponse(status_code=500, content={"detail": "Internal server error"})


@app.get("/api/health")
def health(db: Session = Depends(get_db)):
    """Liveness + DB reachability. 200 when the DB answers SELECT 1, else
    503 with status "degraded" so a load balancer stops sending traffic."""
    try:
        db.execute(text("SELECT 1"))
    except Exception:
        logger.warning("Health check: database unreachable")
        return JSONResponse(status_code=503,
                            content={"status": "degraded", "project": "FARMMARKET",
                                     "db": "unreachable"})
    return {"status": "ok", "project": "FARMMARKET", "db": "ok"}

# Dummy bcrypt hash for the login timing defence (see login()): hashing a
# random value once at startup is never a real credential — it only exists
# so an unknown-email login costs the same ~1s bcrypt verify as a real one.
DUMMY_PASSWORD_HASH = hash_password(secrets.token_urlsafe(32))


def _client_ip(request: Request) -> str:
    """Best-effort client IP for rate limiting.

    X-Forwarded-For is client-controlled text: trusting it unconditionally
    lets anyone rotate IPs and defeat the login rate limiter (verified live
    in the P10 audit). It is therefore honoured ONLY when TRUST_PROXY=true
    (the deployment runs behind a proxy that sets the header itself, e.g.
    the Caddy in docker-compose.prod.yml), and even then only the LAST hop
    is used — the one the trusted proxy appended. Caddy >= 2.5 discards a
    client-supplied X-Forwarded-For and writes a single entry, so last ==
    first there; with an appending proxy the last entry is still the real
    peer. Without TRUST_PROXY the direct TCP peer is the only trustworthy
    value, so it is used.
    """
    if os.getenv("TRUST_PROXY", "false").lower() == "true":
        forwarded = request.headers.get("x-forwarded-for", "")
        if forwarded:
            return forwarded.split(",")[-1].strip()
    return request.client.host if request.client else "unknown"


def _queue_verification_email(background_tasks, request, email, token):
    """Queue the registration-confirmation email via the mailer service
    (services/mailer.py).

    The import is lazy and ImportError-tolerant: if the mailer module is
    absent or unconfigured, registration still succeeds — the account is
    created and the user can request a resend later. The background task
    itself never raises: a send failure is logged, never surfaced to the
    caller (the response has already been sent by then anyway).
    Returns True when the send was queued, False otherwise.
    """
    try:
        from .services import mailer
        if not mailer.is_configured():
            raise RuntimeError("mailer not configured")
    except ImportError:
        _log_mailer_unavailable()
        return False
    except Exception:
        _log_mailer_unavailable()
        return False

    def _send():
        try:
            mailer.send_verification_email(email, token, request)
        except Exception:
            logger.warning("Verification email send failed; account still "
                           "created (user can resend from the app).",
                           exc_info=True)

    background_tasks.add_task(_send)
    return True


def _mailer_configured():
    """Whether the SMTP mailer is importable AND configured.

    Mirrors the check inside _queue_verification_email: a missing module
    or an unconfigured mailer both count as unconfigured, so the dev
    token fallback still applies when no email can be sent. Used to
    decide whether the plaintext verification/reset token may be
    returned in a dev response — when a mailer IS configured the inbox
    is the only delivery, exactly like production.
    """
    try:
        from .services import mailer
        return bool(mailer.is_configured())
    except Exception:
        return False


def _log_mailer_unavailable():
    """Warn when a verification email cannot be queued. Loud in production
    (same style as the forgot-password warning); in development the token
    is returned in the register response when no mailer is configured, so
    no mailer is expected there."""
    if os.getenv("ENVIRONMENT", "development").lower() == "production":
        logger.warning(
            "Verification email requested in production: no mailer "
            "configured; verification token generated but NOT delivered "
            "— wire an SMTP mailer (token never logged).")


# Production + no mailer = refuse to start (P2-19): without a mailer the
# dev fallback that returns plaintext reset codes / verification tokens
# in API responses would be the only delivery path. Placed here (after
# _mailer_configured is defined) rather than with the other guards above.
validate_production_mailer()


@app.post("/api/v1/auth/register")
def register(data: schemas.RegisterIn, request: Request, background_tasks: BackgroundTasks, db: Session=Depends(get_db)):
    if not register_limiter.allow(_client_ip(request)):
        raise HTTPException(429, "Too many registrations from this address; please wait a minute and try again")
    if data.role not in ("farmer", "buyer", "transporter"):
        raise HTTPException(400, "Role must be farmer, buyer or transporter")
    if db.query(models.User).filter_by(email=data.email).first():
        raise HTTPException(409, "Email already registered")
    user = models.User(**{k:v for k,v in data.model_dump().items() if k != "password"},
                       password_hash=hash_password(data.password))
    db.add(user); db.commit(); db.refresh(user)
    log_audit(db, user.id, "user_registered", f"role={user.role}")
    # Email verification: issue a 24h token and queue the confirmation
    # email. Registration NEVER fails because email is down — the queue
    # helper swallows mailer errors, and the account is already created.
    token = secrets.token_urlsafe(48)
    db.add(models.EmailVerificationToken(user_id=user.id, token_hash=hash_token(token),
                                         expires_at=utcnow() + timedelta(hours=24)))
    db.commit()
    resp = {"access_token": create_access_token(user.id),
            "refresh_token": issue_refresh_token(db, user.id), "token_type":"bearer",
            "user": {"id":user.id,"name":user.name,"email":user.email,"role":user.role,
                     "district":user.district,"upazila":user.upazila,"phone":user.phone,
                     # v7.31: the session user must carry the admin-set
                     # seller badge — the ListingForm's unverified banner
                     # and the post gate read it from here.
                     "is_verified":user.is_verified,
                     "email_verified":user.email_verified}}
    if (os.getenv("ENVIRONMENT", "development").lower() != "production"
            and not _mailer_configured()):
        # Dev-only fallback (mirrors forgot-password): the plaintext
        # token is returned ONLY when no mailer is configured, so the
        # flow stays testable without email. When a mailer IS
        # configured the inbox is the only delivery — returning the
        # token as well would let anyone verify any account with just
        # its email address. NEVER included in production.
        resp["verification_token"] = token
    _queue_verification_email(background_tasks, request, user.email, token)
    return resp

@app.post("/api/v1/auth/login")
def login(data: schemas.LoginIn, request: Request, db: Session=Depends(get_db)):
    if not login_limiter.allow(_client_ip(request)):
        raise HTTPException(429, "Too many login attempts from this address; please wait a minute and try again")
    user = db.query(models.User).filter_by(email=data.email).first()
    # Always run a bcrypt verify, even for an unknown email, so the
    # response time does not reveal whether the account exists (a dummy
    # hash is verified instead — it can never match a real password).
    ok = verify_password(data.password, user.password_hash if user else DUMMY_PASSWORD_HASH)
    if not user or not ok:
        log_audit(db, user.id if user else None, "login_failed", f"email={data.email}")
        raise HTTPException(401, "Incorrect email or password")
    # SQA D9b: successful logins were never recorded — the audit log
    # showed only login_failed rows. A successful login is audited too.
    log_audit(db, user.id, "login_success", f"email={data.email}")
    return {"access_token":create_access_token(user.id),
            "refresh_token":issue_refresh_token(db, user.id),"token_type":"bearer",
            "user":{"id":user.id,"name":user.name,"email":user.email,"role":user.role,
                    "district":user.district,"upazila":user.upazila,"phone":user.phone,
                    # v7.31: the session user must carry the admin-set
                    # seller badge (see register above).
                    "is_verified":user.is_verified,
                    "email_verified":user.email_verified}}

@app.post("/api/v1/auth/refresh")
def refresh(data: schemas.RefreshIn, db: Session=Depends(get_db)):
    """Rotate a refresh token: the presented token is revoked and a new pair
    is issued. Presenting an already-revoked token is treated as theft: all
    of the user's refresh tokens are revoked and a 401 is returned."""
    rec = db.query(models.RefreshToken).filter_by(token_hash=hash_token(data.refresh_token)).first()
    if not rec:
        raise HTTPException(401, "Invalid refresh token")
    if rec.revoked:
        revoke_all_refresh_tokens(db, rec.user_id)
        raise HTTPException(401, "Invalid refresh token")
    if rec.expires_at < utcnow():
        rec.revoked = True
        db.commit()
        raise HTTPException(401, "Refresh token expired")
    rec.revoked = True
    db.commit()
    new_refresh = issue_refresh_token(db, rec.user_id)
    return {"access_token": create_access_token(rec.user_id),
            "refresh_token": new_refresh, "token_type": "bearer"}

@app.post("/api/v1/auth/logout")
def logout(data: schemas.LogoutIn, db: Session=Depends(get_db)):
    """Revoke one refresh token. Always returns 200, even for unknown tokens."""
    rec = db.query(models.RefreshToken).filter_by(token_hash=hash_token(data.refresh_token)).first()
    if rec and not rec.revoked:
        rec.revoked = True
        db.commit()
    return {"message": "Logged out"}

@app.post("/api/v1/auth/forgot-password")
def forgot_password(data: schemas.ForgotPasswordIn, request: Request, background: BackgroundTasks, db: Session=Depends(get_db)):
    """Request a password reset. Always returns 200 (no user enumeration):
    an attacker cannot tell whether the email is registered.

    Rate-limited per IP (5/min): without it the endpoint can be used to
    flood the reset-code table and, in non-production with no mailer
    configured, to harvest reset codes for arbitrary accounts (the
    code is returned in the response outside production ONLY when no
    mailer is configured, by design, so the flow is testable without a
    mailer — see below).

    The reset is a 6-digit code emailed to the user (valid 10 minutes;
    5 wrong attempts lock that code). The user verifies it at
    /auth/verify-reset-otp, which issues a single-use reset token for
    /auth/reset-password. No reset link is sent any more.

    Demo/testing behaviour: when ENVIRONMENT != production AND no mailer
    is configured, the response ALSO includes the plaintext `reset_code`
    so the flow can be exercised without an email/SMS sender. When a
    mailer IS configured the inbox is the only delivery, exactly like
    production — returning the code as well would let anyone reset any
    account with just its email address. In production the code is
    NEVER included in the response — it must be delivered out-of-band
    (email/SMS). The code is random, stored only as a SHA-256 hash.
    """
    if not forgot_limiter.allow(_client_ip(request)):
        raise HTTPException(429, "Too many password reset requests from this address; please wait a minute and try again")
    user = db.query(models.User).filter_by(email=data.email).first()
    resp = {"message": "If an account exists for this email, a reset code has been sent."}
    if user:
        code = f"{secrets.randbelow(900000) + 100000:06d}"
        # Invalidate any earlier unused reset codes for this user.
        db.query(models.PasswordResetOTP).filter_by(user_id=user.id, used=False).update({"used": True})
        db.add(models.PasswordResetOTP(user_id=user.id, code_hash=hash_token(code),
                                       expires_at=utcnow() + timedelta(minutes=10)))
        db.commit()
        from .services import mailer  # lazy import: keeps this module's import graph light
        if (os.getenv("ENVIRONMENT", "development").lower() != "production"
                and not mailer.is_configured()):
            # Dev-only fallback: the code is returned ONLY when no
            # mailer is configured. With a mailer the inbox is the only
            # delivery (see the docstring above).
            resp["reset_code"] = code
        if mailer.is_configured():
            # BackgroundTasks runs sync callables in a threadpool, so the
            # send never blocks (or fails) the response. Queued in both dev
            # and production whenever a mailer is configured.
            background.add_task(mailer.send_password_reset_otp_email,
                                data.email, code)
        elif os.getenv("ENVIRONMENT", "development").lower() == "production":
            # No mailer is configured: the code is generated and stored but
            # NOT delivered to the user in production. Loud warning so this
            # is wired up (SMTP) before real users depend on password reset.
            logger.warning(
                "Password reset requested in production for a registered "
                "account: no mailer configured; reset code generated but "
                "NOT delivered — wire an SMTP mailer (code never logged).")
    return resp


@app.post("/api/v1/auth/verify-reset-otp")
def verify_reset_otp(data: schemas.VerifyResetOtpIn, request: Request, db: Session=Depends(get_db)):
    """Verify the 6-digit reset code from the forgot-password email and
    exchange it for a single-use reset token (10 minutes) for
    /auth/reset-password. The code itself never resets the password.

    No user enumeration: an unknown email, an expired code, a locked code
    and a wrong code all return the same 400. A wrong code increments the
    code's attempt counter; 5 wrong attempts lock that code (marked
    used). A verified code is consumed (verified + used) and cannot be
    replayed. Rate-limited per IP with its own limiter (10/min), so the
    code cannot be brute-forced at scale.
    """
    if not verify_limiter.allow(_client_ip(request)):
        raise HTTPException(429, "Too many password reset attempts from this address; please wait a minute and try again")
    user = db.query(models.User).filter_by(email=data.email).first()
    rec = None
    if user:
        rec = (db.query(models.PasswordResetOTP)
               .filter_by(user_id=user.id, used=False)
               .order_by(models.PasswordResetOTP.created_at.desc(),
                         models.PasswordResetOTP.id.desc()).first())
    if not rec or rec.expires_at < utcnow():
        raise HTTPException(400, "Invalid or expired reset code")
    if rec.attempts >= 5:
        rec.used = True  # locked: never left half-locked
        db.commit()
        raise HTTPException(400, "Invalid or expired reset code")
    if not hmac.compare_digest(rec.code_hash, hash_token(data.otp)):
        rec.attempts += 1
        if rec.attempts >= 5:
            rec.used = True  # 5 wrong attempts lock this code
        db.commit()
        raise HTTPException(400, "Invalid or expired reset code")
    # Success: consume the code and issue a single-use reset token.
    rec.verified = True
    rec.used = True
    token = secrets.token_urlsafe(48)
    db.add(models.PasswordResetToken(user_id=user.id, token_hash=hash_token(token),
                                     expires_at=utcnow() + timedelta(minutes=10)))
    db.commit()
    return {"reset_token": token}

@app.post("/api/v1/auth/reset-password")
def reset_password(data: schemas.ResetPasswordIn, db: Session=Depends(get_db)):
    rec = db.query(models.PasswordResetToken).filter_by(
        token_hash=hash_token(data.token), used=False).first()
    if not rec or rec.expires_at < utcnow():
        raise HTTPException(400, "Invalid or expired reset token")
    user = db.query(models.User).filter_by(id=rec.user_id).first()
    if not user:
        raise HTTPException(400, "Invalid or expired reset token")
    rec.used = True
    user.password_hash = hash_password(data.new_password)
    db.commit()
    revoke_all_refresh_tokens(db, user.id)
    return {"message": "Password has been reset"}

@app.post("/api/v1/auth/verify-email")
def verify_email(data: schemas.VerifyEmailIn, db: Session=Depends(get_db)):
    """Confirm a registration with the token from the verification email.
    Marks the account's email_verified flag and invalidates the token.
    400 on an invalid, expired or already-used token (same shape as the
    password-reset endpoint)."""
    rec = db.query(models.EmailVerificationToken).filter_by(
        token_hash=hash_token(data.token), used=False).first()
    if not rec or rec.expires_at < utcnow():
        raise HTTPException(400, "Invalid or expired verification token")
    user = db.query(models.User).filter_by(id=rec.user_id).first()
    if not user:
        raise HTTPException(400, "Invalid or expired verification token")
    rec.used = True
    user.email_verified = True
    db.commit()
    log_audit(db, user.id, "email_verified", "")
    return {"verified": True}

@app.post("/api/v1/auth/resend-verification")
def resend_verification(request: Request, background_tasks: BackgroundTasks, db: Session=Depends(get_db), user=Depends(get_current_user)):
    """Send a fresh verification email to the logged-in user. Invalidates
    any earlier unused tokens first. Rate-limited per user (5/min).
    Already-verified users get a harmless success message, not an error."""
    # Lazy import keeps this endpoint's diff localized.
    from .services.rate_limit import resend_limiter
    if not resend_limiter.allow(f"resend:{user.id}"):
        raise HTTPException(429, "Too many verification requests; please wait a minute and try again")
    if user.email_verified:
        return {"message": "Your email is already verified."}
    db.query(models.EmailVerificationToken).filter_by(user_id=user.id, used=False).update({"used": True})
    token = secrets.token_urlsafe(48)
    db.add(models.EmailVerificationToken(user_id=user.id, token_hash=hash_token(token),
                                         expires_at=utcnow() + timedelta(hours=24)))
    db.commit()
    _queue_verification_email(background_tasks, request, user.email, token)
    return {"message": "Verification email sent. Check your inbox."}

@app.get("/api/v1/auth/me")
def me(user=Depends(get_current_user)):
    return {"id":user.id,"name":user.name,"email":user.email,"role":user.role,
            "district":user.district,"upazila":user.upazila,"phone":user.phone,
            # v7.31: the session user must carry the admin-set seller
            # badge (see register above) — the frontend refreshes the
            # session from here on load.
            "is_verified":user.is_verified,
            "email_verified":user.email_verified}

@app.get("/api/v1/categories")
def list_categories(db: Session = Depends(get_db)):
    """v7.29: the live category list — the category bar, hover
    dropdowns, marketplace filters and product forms all read this,
    so an admin-created category shows up everywhere automatically.
    Public: guests need it for the bar too. product_count rides along
    so the admin page can show which categories are empty (deletable)
    without a second call."""
    # Only live ("available") listings count: a soft-deleted ("removed")
    # product must not keep its category undeletable forever, and a
    # sold-out listing is no longer on sale. The delete-block below uses
    # this same count, so "empty" means "nothing left to move".
    counts = {pid: n for pid, n in
              db.query(models.Product.category_id, func.count())
              .filter(models.Product.category_id.is_not(None),
                      models.Product.status == "available")
              .group_by(models.Product.category_id).all()}
    return [{"id": c.id, "name": c.name, "product_count": counts.get(c.id, 0)}
            for c in db.query(models.Category).order_by(models.Category.id).all()]


@app.post("/api/v1/categories", status_code=201)
def create_category(data: schemas.CategoryIn, db: Session = Depends(get_db),
                    user=Depends(require_role("admin"))):
    """v7.29: admin-only. A duplicate name is a clean 409 (Bangla) —
    the admin UI shows it as a toast, not a crash."""
    name = data.name.strip()
    existing = db.query(models.Category).filter_by(name=name).first()
    if existing:
        raise HTTPException(409, "এই নামের ক্যাটাগরি আগেই আছে")
    c = models.Category(name=name)
    db.add(c)
    db.commit()
    db.refresh(c)
    return {"id": c.id, "name": c.name}


def _bn_num(n: int) -> str:
    """Bangla digits for a count inside a Bangla message."""
    return str(n).translate(str.maketrans("0123456789", "০১২৩৪৫৬৭৮৯"))


@app.put("/api/v1/categories/{cid}")
def rename_category(cid: int, data: schemas.CategoryIn, db: Session = Depends(get_db),
                    user=Depends(require_role("admin"))):
    """v7.29: admin-only rename. A duplicate name is a clean 409.
    The four built-in categories (সবজি/ফল/শস্য/অন্যান্য) cannot be
    renamed — the bar buckets and the product backfill are keyed by
    those names, so renaming one would silently uncategorise its
    products. Admin-created categories rename freely."""
    c = db.query(models.Category).filter_by(id=cid).first()
    if not c:
        raise HTTPException(404, "Category not found")
    name = data.name.strip()
    if c.name in BASE_CATEGORIES and name != c.name:
        raise HTTPException(409, "মূল ক্যাটাগরির নাম বদলানো যায় না")
    clash = db.query(models.Category).filter(
        models.Category.name == name, models.Category.id != cid).first()
    if clash:
        raise HTTPException(409, "এই নামের ক্যাটাগরি আগেই আছে")
    c.name = name
    db.commit()
    db.refresh(c)
    return {"id": c.id, "name": c.name}


@app.delete("/api/v1/categories/{cid}")
def delete_category(cid: int, db: Session = Depends(get_db),
                    user=Depends(require_role("admin"))):
    """v7.29: admin-only delete. An empty category deletes freely.
    One that still holds products is BLOCKED with the count — no
    product ever loses its category by surprise. The admin moves
    those products first (product form's live category list), then
    deletes. Built-ins cannot be deleted either (same reason as
    rename: the buckets are keyed by their names)."""
    c = db.query(models.Category).filter_by(id=cid).first()
    if not c:
        raise HTTPException(404, "Category not found")
    if c.name in BASE_CATEGORIES:
        raise HTTPException(409, "মূল ক্যাটাগরি মুছে ফেলা যায় না")
    # Same "live listings only" rule as the list counts: removed
    # products must not keep a category undeletable forever.
    count = db.query(models.Product).filter_by(
        category_id=cid, status="available").count()
    if count:
        raise HTTPException(
            409, f"এই ক্যাটাগরিতে {_bn_num(count)}টি পণ্য আছে — আগে পণ্য সরান")
    db.delete(c)
    db.commit()
    return {"message": "Category deleted"}


@app.get("/api/v1/products")
def products(search:str="", district:str="", db:Session=Depends(get_db)):
    q=db.query(models.Product).filter_by(status="available").outerjoin(
        # v7.29: the category rides along in THIS query (contains_eager)
        # instead of a second "SELECT * FROM categories" — the audit
        # N+1 guard allows at most 3 statements for this list (products
        # + farmer eager load + sold aggregate), and a 4th statement
        # broke test_products_list_has_no_n_plus_1.
        models.Category, models.Product.category_id == models.Category.id
    ).options(selectinload(models.Product.farmer),
              contains_eager(models.Product.category))
    if search: q=q.filter(models.Product.name.ilike(escape_like(search), escape="\\"))
    if district: q=q.filter(models.Product.district.ilike(escape_like(district), escape="\\"))
    # Real sales per product: SUM of ordered quantities over live orders
    # only (pending/accepted/completed). Rejected/cancelled orders release
    # stock, so they never count. Read-only aggregate, no schema change.
    sold=db.query(models.Order.product_id, func.coalesce(func.sum(models.Order.quantity),0)
                 ).filter(models.Order.status.in_(["pending","accepted","completed"])
                 ).group_by(models.Order.product_id).all()
    sold_map={pid: round(float(qty),2) for pid,qty in sold}
    # v7.29: category_id + category_name ride along so the bar /
    # filters / forms can use the live categories without a second call.
    return [{"id":p.id,"farmer_id":p.farmer_id,"farmer_name":p.farmer.name,"name":p.name,
             "quantity":p.quantity,"unit":p.unit,"price_per_unit":p.price_per_unit,
             "district":p.district,"description":p.description,"image_url":p.image_url,
             "created_at":p.created_at,"sold_count":sold_map.get(p.id,0),
             "category_id":p.category_id,
             "category_name":p.category.name if p.category else None}
            for p in q.order_by(models.Product.created_at.desc(),
                               # SQA D2: created_at ties (seed stamps all
                               # products in one batch) left the order to
                               # the DB — on MySQL it shuffled between
                               # fetches. The id tiebreak makes it total.
                               models.Product.id.desc()).all()]

@app.post("/api/v1/products")
def add_product(data:schemas.ProductIn, db:Session=Depends(get_db), user=Depends(require_role("farmer"))):
    # v7.31 (Maruf, 8 Dec): verification gate — a farmer the admin has
    # not verified yet cannot post at all. The check is server-side;
    # the form also shows the same message, but the 403 is the real gate.
    if not user.is_verified:
        raise HTTPException(
            403, "যাচাই না হওয়া পর্যন্ত পণ্য পোস্ট করা যাবে না — অ্যাডমিন যাচাইয়ের অপেক্ষায় থাকুন।")
    if data.category_id is not None and not db.query(models.Category).filter_by(id=data.category_id).first():
        raise HTTPException(404, "Category not found")
    if data.farm_id is not None:
        farm=db.query(models.Farm).filter_by(id=data.farm_id).first()
        if not farm: raise HTTPException(404,"Farm not found")
        if farm.farmer_id != user.id: raise HTTPException(403,"Not your farm")
    # v7.31: even a verified farmer's new post starts as "pending" —
    # it reaches buyers only after an admin approves it (a post may
    # contain vulgar content). The public list/detail/matches all filter
    # status="available", so a pending post is invisible until then.
    p=models.Product(farmer_id=user.id, status="pending", **data.model_dump())
    db.add(p); db.commit(); db.refresh(p)
    return {"message":"Product submitted for review","id":p.id,"status":"pending"}

@app.put("/api/v1/products/{pid}")
def edit_product(pid:int,data:schemas.ProductIn,db:Session=Depends(get_db),user=Depends(require_role("farmer"))):
    p=db.query(models.Product).filter_by(id=pid).first()
    if not p: raise HTTPException(404,"Product not found")
    if p.farmer_id != user.id: raise HTTPException(403,"Not your product")
    # v7.31: a soft-deleted post is gone — it cannot be edited back.
    if p.status == "removed": raise HTTPException(404,"Product not found")
    if data.category_id is not None and not db.query(models.Category).filter_by(id=data.category_id).first():
        raise HTTPException(404, "Category not found")
    if data.farm_id is not None:
        farm=db.query(models.Farm).filter_by(id=data.farm_id).first()
        if not farm: raise HTTPException(404,"Farm not found")
        if farm.farmer_id != user.id: raise HTTPException(403,"Not your farm")
    for k,v in data.model_dump().items():
        # v7.29: an omitted category_id (None) means "keep the current
        # category" — the QuickEdit form does not send one, and wiping
        # it on every price/stock edit would silently uncategorise the
        # listing. There is no UI to clear a category.
        if k == "category_id" and v is None:
            continue
        setattr(p,k,v)
    # v7.31: a farmer cannot edit their way around a rejection or a
    # restriction — saving a rejected/restricted post re-submits it as
    # "pending" for a fresh admin review. The old moderation_note stays
    # until the next admin decision, so the farmer keeps seeing the
    # feedback they were asked to fix. Editing a live (available),
    # pending or hidden post keeps its status.
    resubmitted = False
    if p.status in ("rejected", "restricted"):
        p.status = "pending"
        resubmitted = True
    db.commit()
    return {"message":"Updated","resubmitted":resubmitted}

@app.delete("/api/v1/products/{pid}")
def remove_product(pid:int,db:Session=Depends(get_db),user=Depends(require_role("farmer"))):
    p=db.query(models.Product).filter_by(id=pid).first()
    if not p: raise HTTPException(404,"Product not found")
    if p.farmer_id != user.id: raise HTTPException(403,"Not your product")
    p.status="removed"; db.commit()
    return {"message":"Removed"}

@app.get("/api/v1/demands")
def demands(db:Session=Depends(get_db),user=Depends(get_current_user)):
    q=db.query(models.Demand).filter_by(status="open").options(selectinload(models.Demand.buyer))
    if user.role=="buyer": q=q.filter_by(buyer_id=user.id)
    return [{"id":d.id,"buyer_id":d.buyer_id,"buyer_name":d.buyer.name,
             "product_name":d.product_name,"required_quantity":d.required_quantity,
             "unit":d.unit,"target_price":d.target_price,"district":d.district,
             "required_date":d.required_date,"notes":d.notes} for d in q.all()]

@app.post("/api/v1/demands")
def add_demand(data:schemas.DemandIn,db:Session=Depends(get_db),user=Depends(require_role("buyer"))):
    d=models.Demand(buyer_id=user.id,**data.model_dump())
    db.add(d); db.commit(); db.refresh(d)
    return {"message":"Demand published","id":d.id}

@app.get("/api/v1/matches")
def matches(db:Session=Depends(get_db),user=Depends(get_current_user)):
    ds=db.query(models.Demand).filter_by(status="open").options(selectinload(models.Demand.buyer)).all()
    ps=db.query(models.Product).filter_by(status="available").options(selectinload(models.Product.farmer)).all()
    result=[]
    for d in ds:
        if user.role=="buyer" and d.buyer_id!=user.id: continue
        for p in ps:
            if user.role=="farmer" and p.farmer_id!=user.id: continue
            m=calculate_match(d,p)
            if m and m["score"]>=50:
                result.append({"demand_id":d.id,"buyer_id":d.buyer_id,"buyer_name":d.buyer.name,"product_id":p.id,
                    "product_name":p.name,"farmer_id":p.farmer_id,"farmer_name":p.farmer.name,
                    "quantity":p.quantity,"required_quantity":d.required_quantity,"unit":p.unit,
                    "farmer_price":p.price_per_unit,"target_price":d.target_price,
                    "district":p.district,**m})
    return sorted(result,key=lambda x:x["score"],reverse=True)

@app.get("/api/v1/prices")
def prices(product_name:str="",district:str="",db:Session=Depends(get_db)):
    q=db.query(models.PriceRecord)
    if product_name:q=q.filter(models.PriceRecord.product_name.ilike(escape_like(product_name), escape="\\"))
    if district:q=q.filter(models.PriceRecord.district.ilike(escape_like(district), escape="\\"))
    out=[]
    for r in q.all():
        label=_price_labels.record_label(r.source)
        out.append({"id":r.id,"product_name":r.product_name,"district":r.district,
             "market_name":r.market_name,"price_per_unit":r.price_per_unit,
             "unit":r.unit,"source":r.source,"recorded_at":r.recorded_at,
             "label":label,
             "stale":_price_labels.is_stale(r.recorded_at, label=="demo")})
    return out

@app.get("/api/v1/delivery-fee")
def delivery_fee_quote(zone: str = "dhaka", weight_kg: float = 0):
    """Public delivery-charge quote (Maruf's rule): Dhaka 70 / outside
    120 up to 5 kg, +5 per extra kg. Display only — checkout always
    recomputes the fee server-side from the live cart, so a client
    can never smuggle a cheaper fee into an order."""
    if zone not in ("dhaka", "outside"):
        raise HTTPException(422, "delivery zone must be 'dhaka' or 'outside'")
    if weight_kg < 0:
        raise HTTPException(422, "weight_kg must be >= 0")
    return {"zone": zone, "weight_kg": weight_kg,
            "delivery_fee": delivery_fee_for(zone, weight_kg)}


@app.post("/api/v1/orders")
def place_order(data:schemas.OrderIn,db:Session=Depends(get_db),user=Depends(require_role("buyer"))):
    p=db.query(models.Product).filter_by(id=data.product_id).with_for_update().first()
    if not p or p.status!="available": raise HTTPException(404,"Product unavailable")
    if p.farmer_id==user.id: raise HTTPException(400,"Cannot buy your own product")
    # Atomic conditional stock decrement prevents two buyers from reserving
    # the same remaining quantity concurrently (including on SQLite).
    stock_update=db.execute(
        update(models.Product)
        .where(models.Product.id==p.id,
               models.Product.status=="available",
               models.Product.quantity>=data.quantity)
        .values(
            quantity=models.Product.quantity-data.quantity,
            status=case(
                (models.Product.quantity-data.quantity<=0, "sold"),
                else_="available"
            )
        )
    )
    if stock_update.rowcount != 1:
        db.rollback()
        raise HTTPException(409,"Insufficient stock; refresh the listing and try again")
    db.refresh(p)
    order=models.Order(buyer_id=user.id,farmer_id=p.farmer_id,product_id=p.id,
        quantity=data.quantity,unit_price=p.price_per_unit,
        total_amount=round(data.quantity*p.price_per_unit,2),delivery_address=data.delivery_address,
        payment_method=data.payment_method,phone=data.phone)
    db.add(order)
    # v7.21 (live proof, 5 Dec): the farmer's "নতুন অর্ডার" had no order
    # number, unlike the buyer's confirmation — flush first so the id
    # exists, then name the order in the message.
    db.flush()
    db.add(models.Notification(user_id=p.farmer_id, title="নতুন অর্ডার",
        message=f"অর্ডার #{order.id}: {user.name} {qty_bn(data.quantity)} {unit_bn(p.unit)} {p.name} অর্ডার করেছেন।"))
    # v7.20 (SQA, 5 Dec — D10): placing an order notified only the
    # farmer, so the buyer saw NO notification for their own order (live
    # order #10: newest buyer notification stayed 4 Dec) and a fresh
    # event was invisible from the buyer side. The buyer gets a Bangla
    # placement confirmation too — the same transaction, so the order
    # and both notifications always land together.
    db.add(models.Notification(user_id=user.id, title="অর্ডার সফল হয়েছে",
        message=f"অর্ডার #{order.id}: {qty_bn(data.quantity)} {unit_bn(p.unit)} {p.name} অর্ডার করা হয়েছে।"))
    db.commit(); db.refresh(order)
    return {"message":"Order placed","order_id":order.id,"total_amount":order.total_amount}

@app.post("/api/v1/orders/checkout")
def checkout(data: schemas.CheckoutIn, request: Request, db: Session = Depends(get_db), user=Depends(get_optional_user)):
    """One cart checkout: one order per line, one delivery fee.

    The fee is computed HERE from delivery_zone + the LIVE cart weight
    (kg-unit lines sum their quantity; any other unit counts 1 kg per
    unit) — the client never sends a fee. All orders share a
    checkout_id; the fee is stored on the FIRST order only, so the
    customer-facing total is subtotal + one fee, never one fee per
    line. Prices and stock are the live values at checkout time, and
    the whole checkout is atomic: any line failing (sold out, own
    product) rolls every line back.
    """
    # v7.43 guest checkout: no JWT = guest order (name + phone identify
    # the buyer; /track works with order id + phone). A signed-in user
    # must still be a buyer — other roles keep the old 403.
    guest_name = (data.guest_name or "").strip()
    if user is not None and user.role != "buyer":
        raise HTTPException(403, "Only buyers can place orders")
    if user is None:
        if len(guest_name) < 2:
            raise HTTPException(422, "Guest name is required")
        if not guest_checkout_limiter.allow(f"{_client_ip(request)}:{data.phone}"):
            raise HTTPException(429, "Too many guest orders; please wait a minute and try again")
    buyer_name = user.name if user else guest_name
    # Merge duplicate lines for the same product (the cart never sends
    # them, but a hand-built request could double-decrement stock).
    merged: dict[int, float] = {}
    for line in data.lines:
        merged[line.product_id] = merged.get(line.product_id, 0.0) + line.quantity
    checkout_id = str(uuid.uuid4())
    orders = []
    subtotal = 0.0
    weight_lines = []
    try:
        for product_id, quantity in merged.items():
            p = db.query(models.Product).filter_by(id=product_id).with_for_update().first()
            if not p or p.status != "available":
                raise HTTPException(404, "Product unavailable")
            if user is not None and p.farmer_id == user.id:
                raise HTTPException(400, "Cannot buy your own product")
            stock_update = db.execute(
                update(models.Product)
                .where(models.Product.id == p.id,
                       models.Product.status == "available",
                       models.Product.quantity >= quantity)
                .values(
                    quantity=models.Product.quantity - quantity,
                    status=case(
                        (models.Product.quantity - quantity <= 0, "sold"),
                        else_="available"
                    )
                )
            )
            if stock_update.rowcount != 1:
                raise HTTPException(409, "Insufficient stock; refresh the listing and try again")
            db.refresh(p)
            line_total = round(quantity * p.price_per_unit, 2)
            subtotal += line_total
            weight_lines.append((quantity, p.unit))
            order = models.Order(
                buyer_id=user.id if user else None,
                guest_name=None if user else guest_name,
                farmer_id=p.farmer_id, product_id=p.id,
                quantity=quantity, unit_price=p.price_per_unit,
                total_amount=line_total, delivery_address=data.delivery_address,
                payment_method="cod", phone=data.phone,
                delivery_zone=data.delivery_zone, checkout_id=checkout_id)
            db.add(order)
            orders.append(order)
        weight_kg = cart_weight_kg(weight_lines)
        fee = delivery_fee_for(data.delivery_zone, weight_kg)
        orders[0].delivery_fee = fee
        # v7.20 (SQA, 5 Dec — D10): same buyer confirmation as the
        # single-order path — one Bangla notification per line, in the
        # same transaction as the orders. v7.21: the farmer notification
        # is created here too (after the flush, so the order id exists)
        # — the live proof showed it carried no order number.
        db.flush()
        for o in orders:
            p = db.query(models.Product).filter_by(id=o.product_id).first()
            db.add(models.Notification(user_id=o.farmer_id, title="নতুন অর্ডার",
                message=f"অর্ডার #{o.id}: {buyer_name} {qty_bn(o.quantity)} {unit_bn(p.unit)} {p.name} অর্ডার করেছেন।"))
            if user is not None:
                db.add(models.Notification(user_id=user.id, title="অর্ডার সফল হয়েছে",
                    message=f"অর্ডার #{o.id}: {qty_bn(o.quantity)} {unit_bn(p.unit)} {p.name} অর্ডার করা হয়েছে।"))
        db.commit()
    except HTTPException:
        db.rollback()
        raise
    for o in orders:
        db.refresh(o)
    total = round(subtotal + fee, 2)
    return {"message": "Order placed", "checkout_id": checkout_id,
            "order_ids": [o.id for o in orders],
            "subtotal": round(subtotal, 2), "delivery_fee": fee,
            "total": total, "delivery_zone": data.delivery_zone,
            "weight_kg": round(weight_kg, 2)}

@app.get("/api/v1/orders/track")
def track_order(order_id: int, request: Request, db: Session = Depends(get_db),
                user=Depends(get_optional_user), phone: str = ""):
    """Guest order lookup: order id + the mobile given at checkout.
    No login needed. A wrong id OR a wrong phone returns the same
    generic 404 — the endpoint never reveals whether an order exists
    or whose phone it carries (no enumeration of other people's
    orders). The reply carries no phone number and no address.
    Rate-limited per IP: without it a known phone number could be
    swept across sequential order ids.

    Defect 1 (SQA, 5 Dec): a signed-in buyer tracking their OWN order
    got the same 404 — the UI prefills the phone from their profile,
    but the order carries the number typed at checkout, and the two
    often differ. An authenticated owner therefore skips the phone
    match (they can only ever see their own orders, so nothing is
    enumerated); guests still need id + the checkout phone.
    """
    if not track_limiter.allow(_client_ip(request)):
        raise HTTPException(429, "Too many tracking attempts from this address; please wait a minute and try again")
    from app.services.delivery_fee import valid_phone

    normalized = valid_phone(phone) if phone else None
    o = db.query(models.Order).filter_by(id=order_id).first()
    if not o:
        raise HTTPException(404, "Order not found")
    # v7.22 (SQA, 5 Dec): the buyer-only skip was too narrow — the
    # checkout phone belongs to the BUYER, so a farmer or the assigned
    # transporter looking their own order up with their own (prefilled)
    # phone got the same false 404. Any signed-in PARTY to the order
    # (buyer, farmer, assigned transporter, admin) now skips the phone
    # match; the phone is optional for them and still required for
    # guests (a signed-in non-party still needs id + checkout phone,
    # same generic 404 otherwise — no enumeration).
    is_party = user is not None and (
        o.buyer_id == user.id or o.farmer_id == user.id
        or o.transporter_id == user.id or user.role == "admin")
    if is_party:
        pass  # party: the checkout phone is not required
    elif normalized is None or (o.phone or "") != normalized:
        raise HTTPException(404, "Order not found")
    partner = db.query(models.DeliveryPartner).filter_by(id=o.delivery_partner_id).first() if o.delivery_partner_id else None
    return {"id": o.id, "product_name": o.product.name,
            "quantity": o.quantity, "unit": o.product.unit,
            "unit_price": o.unit_price, "total_amount": o.total_amount,
            "delivery_fee": o.delivery_fee, "status": o.status,
            "delivery_status": o.delivery_status,
            "delivery_partner": {"id": partner.id, "name": partner.name,
                                 "slug": partner.slug, "website": partner.website} if partner else None,
            "tracking_id": o.tracking_id, "created_at": o.created_at}

@app.get("/api/v1/orders/my")
def my_orders(db:Session=Depends(get_db),user=Depends(get_current_user)):
    q=db.query(models.Order).options(selectinload(models.Order.product),
                                     selectinload(models.Order.delivery_partner))
    if user.role=="farmer":q=q.filter_by(farmer_id=user.id)
    elif user.role=="buyer":q=q.filter_by(buyer_id=user.id)
    elif user.role=="transporter":q=q.filter_by(transporter_id=user.id)
    # Admins see every order (platform oversight); every other role is
    # scoped above. Previously transporters fell through unfiltered and
    # could list all orders (P10 audit finding).
    rows=q.order_by(models.Order.created_at.desc()).all()
    return [{"id":o.id,"product_name":o.product.name,"quantity":o.quantity,"unit":o.product.unit,
        "unit_price":o.unit_price,"total_amount":o.total_amount,"status":o.status,
        "delivery_status":o.delivery_status,
        "payment_method":o.payment_method,
        "delivery_partner":{"id":o.delivery_partner.id,"name":o.delivery_partner.name,"slug":o.delivery_partner.slug,"website":o.delivery_partner.website} if o.delivery_partner else None,
        "tracking_id":o.tracking_id,"delivery_fee":o.delivery_fee,
        "delivery_zone":o.delivery_zone,"checkout_id":o.checkout_id,
        "created_at":o.created_at} for o in rows]

@app.patch("/api/v1/orders/{oid}/status")
def order_status(oid:int,data:schemas.StatusIn,db:Session=Depends(get_db),user=Depends(get_current_user)):
    o=db.query(models.Order).filter_by(id=oid).with_for_update().first()
    if not o: raise HTTPException(404,"Order not found")

    # Explicit state machine: only pending orders may be accepted/rejected/cancelled;
    # accepted orders may be marked completed by their farmer.
    if user.role=="farmer" and o.farmer_id==user.id:
        if o.status=="pending" and data.status in ("accepted","rejected"):
            pass
        elif o.status=="accepted" and data.status=="completed":
            # ND-5 (SQA, 4 Dec): completing an order while a delivery is
            # merely assigned lets the delivery advance afterwards, so the
            # order reads "সম্পন্ন" while its delivery is still "পথে আছে".
            # An order with an active delivery completes only when the
            # transporter/admin marks it delivered (see deliveries.py);
            # the farmer's button is for orders with no delivery (buyer
            # collects) or an already-delivered one.
            if o.delivery_status in ("assigned", "picked_up", "in_transit"):
                raise HTTPException(400,"Delivery is in progress; the order completes when it is delivered")
            pass
        else:
            raise HTTPException(400,"Invalid order status transition")
    elif user.role=="buyer" and o.buyer_id==user.id:
        if o.status=="pending" and data.status=="cancelled":
            pass
        else:
            raise HTTPException(400,"Buyer can only cancel a pending order")
    else:
        raise HTTPException(403,"Not allowed")

    # Stock is reserved when an order is placed. Release it exactly once if
    # the pending order is rejected or cancelled.
    if data.status in ("rejected","cancelled"):
        product=db.query(models.Product).filter_by(id=o.product_id).with_for_update().first()
        if product:
            product.quantity=round(product.quantity+o.quantity, 4)
            if product.status=="sold":
                product.status="available"
    o.status=data.status
    recipient_id=o.buyer_id if user.role=="farmer" else o.farmer_id
    db.add(models.Notification(user_id=recipient_id, title="অর্ডার আপডেট",
        message=f"অর্ডার #{o.id}: {order_status_bn(data.status)}"))
    db.commit()
    return {"message":"Order updated","status":o.status}

@app.get("/api/v1/transporters")
def transporters(db:Session=Depends(get_db)):
    """Public transporter directory (no contact details) so farmers can pick
    a transporter when assigning a delivery."""
    users=db.query(models.User).filter_by(role="transporter").order_by(models.User.name).all()
    # One grouped count for all transporters (P12: was one COUNT query per
    # transporter — an N+1).
    counts = dict(db.query(models.Vehicle.transporter_id, func.count(models.Vehicle.id))
                  .group_by(models.Vehicle.transporter_id).all())
    return [{"id":u.id,"name":u.name,"business_name":u.business_name,"district":u.district,
             "is_verified":u.is_verified,
             "vehicle_count":counts.get(u.id, 0)}
            for u in users]

@app.get("/api/v1/delivery-partners")
def delivery_partners(db:Session=Depends(get_db)):
    """Public directory of active third-party courier partners so farmers
    can pick a courier when assigning a delivery. Phase 1 is manual —
    no live courier API; fees show only when the admin has set them."""
    rows=db.query(models.DeliveryPartner).filter_by(is_active=True).order_by(models.DeliveryPartner.name).all()
    return [{"id":p.id,"name":p.name,"slug":p.slug,"website":p.website,
             "coverage":p.coverage,"base_fee":p.base_fee,"per_kg_fee":p.per_kg_fee,
             "cod_fee":p.cod_fee,"cod_supported":p.cod_supported}
            for p in rows]

@app.get("/api/v1/orders/{oid}")
def order_detail(oid:int, db:Session=Depends(get_db), user=Depends(get_current_user)):
    o=db.query(models.Order).filter_by(id=oid).first()
    if not o: raise HTTPException(404,"Order not found")
    if user.role != "admin" and user.id not in (o.buyer_id, o.farmer_id, o.transporter_id):
        raise HTTPException(403,"Not your order")
    buyer=db.query(models.User).filter_by(id=o.buyer_id).first()
    farmer=db.query(models.User).filter_by(id=o.farmer_id).first()
    transporter=db.query(models.User).filter_by(id=o.transporter_id).first() if o.transporter_id else None
    partner=db.query(models.DeliveryPartner).filter_by(id=o.delivery_partner_id).first() if o.delivery_partner_id else None
    return {"id":o.id,"product_id":o.product_id,"product_name":o.product.name,
        "quantity":o.quantity,"unit":o.product.unit,"unit_price":o.unit_price,
        "total_amount":o.total_amount,"status":o.status,
        "delivery_status":o.delivery_status,"delivery_address":o.delivery_address,
        "payment_method":o.payment_method,
        "offer_id":o.offer_id,"proof_note":o.proof_note,"created_at":o.created_at,
        "delivery_partner":{"id":partner.id,"name":partner.name,"slug":partner.slug,"website":partner.website} if partner else None,
        "tracking_id":o.tracking_id,"delivery_fee":o.delivery_fee,
        "delivery_zone":o.delivery_zone,"checkout_id":o.checkout_id,"phone":o.phone,
        "buyer":{"id":buyer.id,"name":buyer.name} if buyer else None,
        "farmer":{"id":farmer.id,"name":farmer.name,"district":farmer.district} if farmer else None,
        "transporter":{"id":transporter.id,"name":transporter.name} if transporter else None}

@app.patch("/api/v1/notifications/{nid}/read")
def notification_read(nid:int, db:Session=Depends(get_db), user=Depends(get_current_user)):
    n=db.query(models.Notification).filter_by(id=nid, user_id=user.id).first()
    if not n: raise HTTPException(404,"Notification not found")
    n.is_read=True; db.commit()
    return {"message":"Marked read","id":n.id}

@app.post("/api/v1/notifications/read-all")
def notifications_read_all(db:Session=Depends(get_db), user=Depends(get_current_user)):
    count=db.query(models.Notification).filter_by(user_id=user.id, is_read=False).update({"is_read":True})
    db.commit()
    return {"message":"All marked read","updated":count}

@app.get("/api/v1/notifications")
def notifications(db:Session=Depends(get_db),user=Depends(get_current_user)):
    rows=db.query(models.Notification).filter_by(user_id=user.id).order_by(models.Notification.created_at.desc()).limit(30).all()
    return [{"id":n.id,"title":n.title,"message":n.message,"is_read":n.is_read,"created_at":n.created_at} for n in rows]

@app.get("/api/v1/dashboard")
def dashboard(db:Session=Depends(get_db),user=Depends(get_current_user)):
    if user.role=="farmer":
        ps=db.query(models.Product).filter_by(farmer_id=user.id).all()
        os_=db.query(models.Order).filter_by(farmer_id=user.id).all()
        return {"role":"farmer","total_products":len(ps),
            "available_quantity":round(sum(p.quantity for p in ps if p.status=="available"),2),
            "active_orders":sum(o.status in ("pending","accepted") for o in os_),
            "total_sales":round(sum(o.total_amount for o in os_ if o.status in ("accepted","completed")),2)}
    if user.role=="transporter":
        os_=db.query(models.Order).filter_by(transporter_id=user.id).all()
        return {"role":"transporter","assigned_deliveries":len(os_),
            "in_transit":sum(o.delivery_status=="in_transit" for o in os_),
            "delivered":sum(o.delivery_status=="delivered" for o in os_)}
    if user.role=="admin":
        os_=db.query(models.Order).all()
        return {"role":"admin","users_total":db.query(models.User).count(),
            "products":db.query(models.Product).count(),"orders":len(os_),
            "total_sales":round(sum(o.total_amount for o in os_ if o.status in ("accepted","completed")),2)}
    os_=db.query(models.Order).filter_by(buyer_id=user.id).all()
    ds=db.query(models.Demand).filter_by(buyer_id=user.id,status="open").all()
    return {"role":"buyer","total_orders":len(os_),"open_demands":len(ds),
            # v7.21 (live proof, 5 Dec): the buyer PAYS items + delivery
            # fee, so "total spent" must include the recorded fee — the
            # old sum(total_amount) understated it (৳76 for two ৳38
            # orders when the buyer actually paid ৳76 + fees). Farmer
            # total_sales stays items-only: the fee goes to the delivery
            # side, not the farmer.
            "total_spent":round(sum(o.total_amount + (o.delivery_fee or 0) for o in os_),2),"delivered_orders":sum(1 for o in os_ if o.delivery_status == "delivered")}

# --- Router auto-discovery -------------------------------------------------
# Every module in app/routers with a `router` attribute is included, sorted
# by module name. Later phases add routers by dropping a module in the
# package — no edit to main.py is needed.
for _info in sorted(pkgutil.iter_modules(routers_pkg.__path__), key=lambda m: m.name):
    _mod = importlib.import_module(f"{routers_pkg.__name__}.{_info.name}")
    _router = getattr(_mod, "router", None)
    if _router is not None:
        app.include_router(_router)

# --- Uploaded listing images (served at /uploads/...) ----------------------
UPLOAD_ROOT = upload_dir()
UPLOAD_ROOT.mkdir(parents=True, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=str(UPLOAD_ROOT)), name="uploads")

# --- React SPA --------------------------------------------------------------
# Serve frontend/dist when a production build exists; otherwise run API-only.
# The catch-all is registered AFTER all API routes, so /api/*, /docs,
# /openapi.json and /uploads always win. frontend-legacy/ is never served.
DIST = Path(__file__).resolve().parents[2] / "frontend" / "dist"
if DIST.is_dir() and (DIST / "index.html").exists():
    _assets = DIST / "assets"
    if _assets.is_dir():
        app.mount("/assets", StaticFiles(directory=str(_assets)), name="assets")

    @app.get("/{full_path:path}")
    def spa_fallback(full_path: str):
        if full_path.startswith(("api/", "docs", "openapi.json", "uploads")) or full_path == "api":
            raise HTTPException(404, "Not found")
        # Serve real files from dist/ (manifest, sw.js, icons, favicon) so the
        # PWA works; anything else falls back to index.html for client routing.
        candidate = (DIST / full_path).resolve()
        try:
            candidate.relative_to(DIST.resolve())
        except ValueError:
            raise HTTPException(404, "Not found")
        if candidate.is_file():
            return FileResponse(str(candidate))
        return FileResponse(str(DIST / "index.html"))
else:
    logger.warning("frontend/dist not found; running in API-only mode (no SPA served)")
