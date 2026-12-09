"""Product detail and listing-image uploads.

Images are stored under <UPLOAD_DIR>/products/{id}/<uuid>.<ext> and served
by the /uploads StaticFiles mount in main.py.
"""
import io
import uuid

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from PIL import Image
from sqlalchemy import func
from sqlalchemy.orm import Session

from .. import models
from ..config import upload_dir
from ..database import get_db
from ..security import get_optional_user, require_role

router = APIRouter(prefix="/api/v1/products", tags=["products"])

MAX_IMAGES_PER_PRODUCT = 5
MAX_IMAGE_BYTES = 5 * 1024 * 1024  # 5 MB
ALLOWED_TYPES = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp"}


@router.get("/mine")
def my_products(db: Session = Depends(get_db), user=Depends(require_role("farmer"))):
    """v7.31: the farmer's OWN posts, every status except soft-deleted
    ones — pending / available / rejected / hidden / restricted — with
    the admin's moderation note, so the "আমার পণ্য" page can show each
    post's state and, for rejected/restricted ones, the feedback. The
    public list (GET /api/v1/products) is available-only and never
    carries a note, so the farmer's view needs this endpoint. Defined
    ABOVE /{pid} so "mine" is not swallowed as a product id."""
    rows = (db.query(models.Product).filter_by(farmer_id=user.id)
            .filter(models.Product.status != "removed")
            .order_by(models.Product.created_at.desc(), models.Product.id.desc()).all())
    return [{"id": p.id, "farmer_id": p.farmer_id, "name": p.name,
             "quantity": p.quantity, "unit": p.unit,
             "price_per_unit": p.price_per_unit, "district": p.district,
             "description": p.description, "image_url": p.image_url,
             "status": p.status, "moderation_note": p.moderation_note,
             "category_id": p.category_id,
             "category_name": p.category.name if p.category else None,
             "created_at": p.created_at} for p in rows]


@router.get("/{pid}")
def product_detail(pid: int, db: Session = Depends(get_db),
                   user=Depends(get_optional_user)):
    p = db.query(models.Product).filter_by(id=pid).first()
    if not p:
        raise HTTPException(404, "Product not found")
    # v7.31: a post that is not live yet (pending / rejected / hidden /
    # restricted) is visible only to its owner farmer and to an admin —
    # a buyer or guest probing the direct URL gets a 404, exactly as if
    # the post did not exist. A soft-deleted (removed) post 404s for
    # everyone, owner included. "sold" is NOT a moderation state — a
    # sold-out post stays publicly visible (its detail page is how the
    # tests and buyers see that it sold out), so it is not gated here.
    # The public list, search, matches and related products already
    # filter status="available".
    if p.status == "removed":
        raise HTTPException(404, "Product not found")
    if p.status in ("pending", "rejected", "hidden", "restricted") and not (
            user and (user.role == "admin" or p.farmer_id == user.id)):
        raise HTTPException(404, "Product not found")
    # Real sales: SUM of ordered quantities over live orders only
    # (pending/accepted/completed) — rejected/cancelled release stock.
    sold = db.query(func.coalesce(func.sum(models.Order.quantity), 0)).filter(
        models.Order.product_id == pid,
        models.Order.status.in_(["pending", "accepted", "completed"])).scalar()
    return {"id": p.id, "farmer_id": p.farmer_id,
            "farmer": {"id": p.farmer.id, "name": p.farmer.name,
                       "district": p.farmer.district, "is_verified": p.farmer.is_verified},
            "name": p.name, "quantity": p.quantity, "unit": p.unit,
            "price_per_unit": p.price_per_unit, "currency": p.currency,
            "district": p.district, "description": p.description,
            "image_url": p.image_url, "status": p.status,
            "created_at": p.created_at, "sold_count": round(float(sold or 0), 2),
            "images": [{"id": i.id, "url": i.url} for i in p.images],
            "farm": {"id": p.farm.id, "name": p.farm.name} if p.farm else None}


@router.post("/{pid}/images")
def upload_images(pid: int, files: list[UploadFile] = File(...),
                  db: Session = Depends(get_db), user=Depends(require_role("farmer"))):
    p = db.query(models.Product).filter_by(id=pid).first()
    if not p:
        raise HTTPException(404, "Product not found")
    if p.farmer_id != user.id:
        raise HTTPException(403, "Not your product")
    existing = db.query(models.ListingImage).filter_by(product_id=pid).count()
    if existing + len(files) > MAX_IMAGES_PER_PRODUCT:
        raise HTTPException(400, f"At most {MAX_IMAGES_PER_PRODUCT} images per product")
    # Validate every file before writing anything, so a bad file in the
    # batch leaves no orphan files on disk.
    validated: list[tuple[str, bytes]] = []
    for f in files:
        ext = ALLOWED_TYPES.get((f.content_type or "").lower())
        if not ext:
            raise HTTPException(400, f"Unsupported image type: {f.content_type} (jpeg/png/webp only)")
        # Read at most one byte over the limit: an unbounded read() lets a
        # single huge upload exhaust server memory before the size check
        # runs (P10 audit finding). Same bounded-read pattern as vision.
        data = f.file.read(MAX_IMAGE_BYTES + 1)
        if len(data) > MAX_IMAGE_BYTES:
            raise HTTPException(400, "Image larger than 5MB")
        try:
            with Image.open(io.BytesIO(data)) as im:
                im.load()
        except Exception:
            raise HTTPException(400, "Unreadable image file")
        validated.append((ext, data))
    dest_dir = upload_dir() / "products" / str(pid)
    dest_dir.mkdir(parents=True, exist_ok=True)
    saved = []
    for ext, data in validated:
        name = f"{uuid.uuid4().hex}{ext}"
        (dest_dir / name).write_bytes(data)
        img = models.ListingImage(product_id=pid, filename=name,
                                  url=f"/uploads/products/{pid}/{name}")
        db.add(img)
        saved.append(img)
    db.commit()
    for img in saved:
        db.refresh(img)
    return {"images": [{"id": i.id, "url": i.url} for i in saved]}
