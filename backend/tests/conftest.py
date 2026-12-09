import atexit
import os, shutil, tempfile
# conftest is executed TWICE per pytest process: once as top-level
# `conftest` (pytest's own import) and once as `tests.conftest` (test
# files do `from tests.conftest import ...`), because tests/ has no
# __init__.py. Without this guard the second execution makes a NEW tmp
# dir and re-points UPLOAD_DIR/DATABASE_URL at it — while the app (if
# already imported, e.g. by a test file's module-level
# `from app.main import ...`) still serves/mounts the FIRST dir. That
# mismatch made test_product_image_upload_and_validation 404: the file
# landed in the second tmp dir while /uploads served the first. The
# sentinel env var makes the second execution a no-op.
#
# The sentinel MUST be per-process (audit v6 P1-11): FM_TEST_TMP is
# inherited by child processes, so two concurrent pytest runs (or a run
# next to a dev server started from a shell that exported it) shared ONE
# SQLite file — each run's `db` fixture dropped/created the other's
# tables mid-test, producing "database is locked" fixture errors (51 in
# one audit run) and cross-test failures. The PID check keeps the
# double-import guard (same process, same PID) while giving every new
# process its own tmp dir.
if os.environ.get("FM_TEST_PID") != str(os.getpid()):
    _tmp = tempfile.mkdtemp(prefix="fm_test_")
    os.environ["FM_TEST_TMP"] = _tmp
    os.environ["FM_TEST_PID"] = str(os.getpid())
    # Any process that imports conftest creates a dir — including child
    # `python -c "import tests.conftest"` snippets (see
    # test_conftest_isolation.py), which never run pytest fixtures. The
    # session-fixture teardown below only covers the main process, so
    # also remove the dir at interpreter exit (verify v6 Low #3).
    atexit.register(shutil.rmtree, _tmp, True)
    os.environ["DATABASE_URL"] = f"sqlite:///{_tmp}/test.db"
    os.environ["MODEL_DIR"] = f"{_tmp}/models"
    os.environ["UPLOAD_DIR"] = f"{_tmp}/uploads"
    os.environ["SECRET_KEY"] = "test-secret-key-test-secret-key-0123"
    os.environ["ENVIRONMENT"] = "development"
    os.environ.pop("ANTHROPIC_API_KEY", None)
    os.environ.pop("OPENWEATHER_API_KEY", None)

import io
import numpy as np
import pytest
from PIL import Image, ImageDraw


@pytest.fixture(scope="session")
def app_module():
    from app.main import app
    return app


@pytest.fixture(scope="session", autouse=True)
def _cleanup_test_tmp():
    # v6 per-process test DBs (P1-11) leak one mkdtemp dir per pytest
    # process (verify v6 Low #3). Remove it at session end.
    yield
    _tmp = os.environ.get("FM_TEST_TMP")
    if _tmp:
        try:
            from app.database import engine

            engine.dispose()
        except Exception:
            pass
        shutil.rmtree(_tmp, ignore_errors=True)


@pytest.fixture()
def db():
    from app.database import Base, engine, SessionLocal
    from app.services.rate_limit import reset_auth_limiters
    reset_auth_limiters()  # module-level auth limiters must not leak between tests
    # Dispose pooled connections first: a connection the app engine still
    # holds (e.g. from the previous test's request) keeps SQLite locked
    # and makes drop_all fail with "database table is locked" (audit v6
    # P1-11 fixture errors). Disposing is cheap and makes the reset
    # deterministic.
    engine.dispose()
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    s = SessionLocal()
    yield s
    s.close()


@pytest.fixture()
def client(app_module, db):
    from fastapi.testclient import TestClient
    return TestClient(app_module)


def register(client, email, role, district="Gazipur", verify=True):
    r = client.post("/api/v1/auth/register", json={"name": "User " + email.split("@")[0], "email": email,
                    "password": "Passw0rd!", "role": role, "district": district})
    assert r.status_code == 200, r.text
    if verify and role == "farmer":
        # v7.31: a farmer cannot post until an admin verifies them
        # (is_verified). The shared test farmer is a VERIFIED seller by
        # default, so the existing tests that post products keep working
        # without touching every setup helper. Tests that probe the
        # unverified state pass verify=False — see
        # test_v731_moderation.py, and the two test_foundation tests
        # that assert the fresh-registration default (False).
        from app import models
        from app.database import SessionLocal
        s = SessionLocal()
        try:
            u = s.query(models.User).filter_by(email=email).first()
            if u is not None:
                u.is_verified = True
                s.commit()
        finally:
            s.close()
    return {"Authorization": "Bearer " + r.json()["access_token"]}


def approve_product(pid):
    """v7.31: flip a pending post to live (status "available") directly
    in the test DB — the admin-approval step, without needing admin auth.
    Test helpers that create products via the API call this right after
    the POST, so the product is usable by buyers downstream
    (offers/orders/matches all require a live post). Without it, the
    pre-v7.31 tests that post-then-use a product see a pending post and
    fail with 404s — that is the feature working, not a bug."""
    from app import models
    from app.database import SessionLocal
    s = SessionLocal()
    try:
        p = s.query(models.Product).filter_by(id=pid).first()
        if p is not None:
            p.status = "available"
            s.commit()
    finally:
        s.close()


def fruit_image(kind: str, rng, spots: bool = False) -> bytes:
    """Crude synthetic 'fruit' used ONLY to exercise the training/inference plumbing."""
    bg = tuple(int(x) for x in rng.integers(200, 255, 3))
    img = Image.new("RGB", (160, 160), bg)
    d = ImageDraw.Draw(img)
    col = {"unripe": (70, 150, 60), "ripe": (200, 40, 35), "overripe": (110, 35, 30)}[kind]
    col = tuple(int(np.clip(c + rng.integers(-20, 20), 0, 255)) for c in col)
    d.ellipse((30, 30, 130, 130), fill=col)
    if spots:
        for _ in range(25):
            x, y = rng.integers(40, 115, 2)
            d.ellipse((x, y, x + 12, y + 12), fill=(55, 30, 15))
    arr = np.asarray(img).astype(int) + rng.integers(-8, 8, (160, 160, 3))
    out = io.BytesIO()
    Image.fromarray(np.clip(arr, 0, 255).astype("uint8")).save(out, "PNG")
    return out.getvalue()
