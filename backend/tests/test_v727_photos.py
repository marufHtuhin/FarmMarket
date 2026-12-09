"""v7.27 (Part B) tests: product photos.

- Every seed product has a PRODUCT_PHOTOS entry pointing at a real
  local JPEG file under frontend/public/images/crops/.
- The startup seeder backfills image_url onto already-seeded rows
  whose image is still empty (the v7.26 rows), never overwrites a
  farmer-set photo, and stamps the photo onto newly inserted rows.
"""
from pathlib import Path

from app import models
from app.seed_products import PRODUCTS, PRODUCT_PHOTOS
from tests.conftest import register

CROPS_DIR = Path(__file__).resolve().parents[2] / "frontend" / "public" / "images" / "crops"


def test_every_seed_product_has_a_real_local_photo():
    names = [name for _email, name, _bn, _price, _qty, _days in PRODUCTS]
    assert len(names) == 28, "seed catalogue is 10 originals + 18 v7.26 products"
    assert set(PRODUCT_PHOTOS) == set(names)
    for name in names:
        rel = PRODUCT_PHOTOS[name]
        assert rel.startswith("/images/crops/") and not rel.startswith("http"), name
        path = CROPS_DIR / rel.rsplit("/", 1)[-1]
        assert path.is_file(), f"missing photo file for {name}: {path}"
        # Real JPEG, not an HTML error page or placeholder text.
        assert path.read_bytes()[:2] == b"\xff\xd8", f"not a JPEG: {path}"
        assert path.stat().st_size > 5_000, f"suspiciously small: {path}"


def test_startup_seeder_backfills_photos_without_overwriting(client, db, monkeypatch):
    from app.main import _seed_missing_products

    register(client, "farmer@farmmarket.demo", "farmer")
    farmer = db.query(models.User).filter_by(email="farmer@farmmarket.demo").first()
    # A v7.26 row seeded without an image (the reported defect) …
    db.add(models.Product(
        farmer_id=farmer.id, name="টমেটো", quantity=600, unit="kg",
        price_per_unit=38, district=farmer.district, image_url="",
        description="তাজা টমেটো।"))
    # … and a row whose farmer already set a custom photo.
    db.add(models.Product(
        farmer_id=farmer.id, name="ঢেঁড়স", quantity=350, unit="kg",
        price_per_unit=55, district=farmer.district, image_url="/uploads/custom.jpg",
        description="কচি ঢেঁড়স।"))
    db.commit()

    monkeypatch.delenv("PYTEST_CURRENT_TEST", raising=False)
    _seed_missing_products()
    db.expire_all()

    tomato = db.query(models.Product).filter_by(farmer_id=farmer.id, name="টমেটো").first()
    assert tomato.image_url == "/images/crops/tomato.jpg"
    okra = db.query(models.Product).filter_by(farmer_id=farmer.id, name="ঢেঁড়স").first()
    assert okra.image_url == "/uploads/custom.jpg", "farmer-set photo must survive"
    # A missing seed product is inserted WITH its photo.
    maize = db.query(models.Product).filter_by(farmer_id=farmer.id, name="ভুট্টা").first()
    assert maize is not None and maize.image_url == "/images/crops/maize.jpg"
    # Second run changes nothing.
    _seed_missing_products()
    db.expire_all()
    assert db.query(models.Product).filter_by(farmer_id=farmer.id, name="টমেটো").first().image_url == "/images/crops/tomato.jpg"
