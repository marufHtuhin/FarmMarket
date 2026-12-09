"""Admin-only endpoints: platform stats, user management, audit logs."""
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import or_
from sqlalchemy.orm import Session

from .. import models, schemas
from ..database import get_db, escape_like
from ..security import require_role
from ..services.audit import log_audit

router = APIRouter(prefix="/api/v1/admin", tags=["admin"])
admin = require_role("admin")


def _recent_activity(db: Session, limit: int = 8) -> list[dict]:
    """Latest platform activity across users, orders and products, newest
    first: the admin dashboard's Recent activity feed. Each item carries a
    kind + title + creation timestamp. ND-2 (SQA, 4 Dec): the old `detail`
    was a pre-formatted English string (role code, "Tomato · 1 kg",
    district), so the Bangla UI showed raw English. The parts are now
    sent structured (detail_role / detail_product / detail_quantity /
    detail_unit / detail_district) and the frontend translates each one;
    `detail` stays as a plain-text fallback for older clients."""
    items: list[dict] = []
    for u in (db.query(models.User).order_by(models.User.created_at.desc(),
                                             models.User.id.desc()).limit(5).all()):
        items.append({"kind": "user", "title": u.name, "detail": u.role,
                      "detail_role": u.role,
                      "created_at": u.created_at})
    for o in (db.query(models.Order).order_by(models.Order.created_at.desc(),
                                              models.Order.id.desc()).limit(5).all()):
        product = getattr(o, "product", None)
        detail = (f"{product.name} · {o.quantity:g} {product.unit}"
                  if product else f"{o.quantity:g}")
        items.append({"kind": "order", "title": f"#{o.id}", "detail": detail,
                      "detail_product": product.name if product else None,
                      "detail_quantity": o.quantity,
                      "detail_unit": product.unit if product else None,
                      "created_at": o.created_at})
    for p in (db.query(models.Product).order_by(models.Product.created_at.desc(),
                                                models.Product.id.desc()).limit(5).all()):
        items.append({"kind": "product", "title": p.name, "detail": p.district,
                      "detail_district": p.district,
                      "created_at": p.created_at})
    # created_at is a naive UTC datetime everywhere in this app; fall back
    # to datetime.min (also naive) for any row that lacks one.
    items.sort(key=lambda i: i["created_at"] or datetime.min, reverse=True)
    return items[:limit]


@router.get("/stats")
def stats(db: Session = Depends(get_db), user=Depends(admin)):
    """Platform counts for the admin dashboard. Field names match the
    frontend's AdminStats contract (total_users / total_products /
    total_orders / total_revenue / users_by_role) — a mismatch here used
    to render every counter as 0 even with data present (found in the
    19 Nov 2026 live QA). total_revenue counts accepted + completed
    orders only; recent_activity is the newest users/orders/products."""
    users = db.query(models.User).all()
    orders = db.query(models.Order).all()
    by_role: dict[str, int] = {}
    for u in users:
        by_role[u.role] = by_role.get(u.role, 0) + 1
    return {"total_users": len(users),
            "total_products": db.query(models.Product).count(),
            "total_orders": len(orders),
            "total_revenue": round(sum(o.total_amount for o in orders
                                       if o.status in ("accepted", "completed")), 2),
            "pending_orders": sum(o.status == "pending" for o in orders),
            "users_by_role": by_role,
            "recent_activity": _recent_activity(db)}


@router.get("/users")
def list_users(search: str = Query(""), role: str = Query(""),
               page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=100),
               db: Session = Depends(get_db), user=Depends(admin)):
    q = db.query(models.User)
    if role:
        q = q.filter_by(role=role)
    if search:
        like = escape_like(search)
        q = q.filter(or_(models.User.name.ilike(like, escape="\\"),
                         models.User.email.ilike(like, escape="\\")))
    total = q.count()
    rows = (q.order_by(models.User.created_at.desc(), models.User.id.desc())
            .offset((page - 1) * page_size).limit(page_size).all())
    return {"items": [{"id": u.id, "name": u.name, "email": u.email, "role": u.role,
                       "district": u.district, "is_verified": u.is_verified,
                       "country_code": u.country_code, "created_at": u.created_at}
                      for u in rows],
            "total": total, "page": page, "page_size": page_size}


@router.patch("/users/{uid}/verify")
def verify_user(uid: int, data: schemas.VerifyIn, db: Session = Depends(get_db),
                user=Depends(admin)):
    target = db.query(models.User).filter_by(id=uid).first()
    if not target:
        raise HTTPException(404, "User not found")
    target.is_verified = data.is_verified
    db.commit()
    log_audit(db, user.id, "user_verified" if data.is_verified else "user_unverified",
              f"user_id={uid}")
    return {"id": target.id, "is_verified": target.is_verified}


# --- Post moderation (v7.31) ------------------------------------------------
# Maruf, 8 Dec: a farmer posts only after the admin verifies them, and
# even then every new post waits for admin approval (a post may contain
# vulgar content). The admin approves/rejects with feedback, and can
# hide, restrict or delete any post. Statuses live on products.status:
# available (live) / pending (waiting) / rejected / hidden / restricted
# / removed (soft-deleted). "Restricted" is a policy hold, stronger than
# hidden: the post is invisible to buyers, it carries a mandatory reason
# note, and a farmer edit re-submits it as pending (it can never come
# back by editing alone). "Hidden" is a plain visibility toggle with an
# optional note; the admin lifts it straight back to available.
def _product_out(p) -> dict:
    farmer = p.farmer
    return {"id": p.id, "name": p.name, "farmer_id": p.farmer_id,
            "farmer_name": farmer.name if farmer else None,
            "farmer_email": farmer.email if farmer else None,
            "farmer_verified": bool(farmer.is_verified) if farmer else False,
            "quantity": p.quantity, "unit": p.unit,
            "price_per_unit": p.price_per_unit, "district": p.district,
            "description": p.description, "image_url": p.image_url,
            "category_name": p.category.name if p.category else None,
            "status": p.status, "moderation_note": p.moderation_note,
            "created_at": p.created_at}


@router.get("/products")
def list_products_admin(status: str = Query(""),
                        search: str = Query(""),
                        db: Session = Depends(get_db), user=Depends(admin)):
    """All farmer posts for the approvals/moderation view, newest first.
    `status` filters to one status (e.g. pending = the approval queue);
    empty means every status except soft-deleted ones."""
    q = db.query(models.Product)
    if status:
        if status not in ("available", "pending", "rejected", "hidden",
                          "restricted", "removed"):
            raise HTTPException(400, "Unknown product status")
        q = q.filter_by(status=status)
    else:
        q = q.filter(models.Product.status != "removed")
    if search:
        like = escape_like(search)
        q = q.filter(models.Product.name.ilike(like, escape="\\"))
    rows = (q.order_by(models.Product.created_at.desc(),
                       models.Product.id.desc()).limit(200).all())
    return {"items": [_product_out(p) for p in rows], "total": len(rows)}


@router.patch("/products/{pid}/moderation")
def moderate_product(pid: int, data: schemas.ModerationIn,
                     db: Session = Depends(get_db), user=Depends(admin)):
    """One admin decision on a post: approve (available), reject or
    restrict (both need a written reason the farmer will see), hide
    (optional reason), or soft-delete (removed). Approving clears any
    old moderation note; every other decision stores the given note.
    Each decision is audit-logged."""
    p = db.query(models.Product).filter_by(id=pid).first()
    if not p:
        raise HTTPException(404, "Product not found")
    if data.status in ("rejected", "restricted") and not (data.note or "").strip():
        raise HTTPException(
            400, "প্রত্যাখ্যান বা সীমিত করার কারণ লিখুন — বিক্রেতাকে জানাতে হবে।")
    old = p.status
    p.status = data.status
    p.moderation_note = None if data.status == "available" else (data.note or None)
    db.commit()
    db.refresh(p)
    log_audit(db, user.id, "product_moderated",
              f"product_id={pid} status={old}->{data.status}")
    return _product_out(p)


@router.get("/audit-logs")
def audit_logs(page: int = Query(1, ge=1),
               page_size: int = Query(10, ge=1, le=100),
               db: Session = Depends(get_db), user=Depends(admin)):
    """v7.33 (Maruf, 8 Dec): proper server-side pagination — the page
    used to render the latest 100 rows as one long table. Newest
    first, with id as the stable tiebreak for same-second rows."""
    q = db.query(models.AuditLog)
    total = q.count()
    rows = (q.order_by(models.AuditLog.created_at.desc(),
                       models.AuditLog.id.desc())
            .offset((page - 1) * page_size).limit(page_size).all())
    # D9 follow-up (v7.16): the page reads actor_id/actor_name, but the
    # endpoint only returned user_id — so the actor column was always "—".
    # The names are joined here; user_id stays for compatibility.
    # v7.24: the actor column also needs the role — a stored name that IS
    # the role word ("Transporter", "Admin") renders as the Bangla role
    # label in the UI, and the frontend cannot know the role from the
    # name alone.
    ids = {a.user_id for a in rows if a.user_id is not None}
    users = ({u.id: u for u in db.query(models.User)
              .filter(models.User.id.in_(ids)).all()} if ids else {})
    names = {u.id: u.name for u in users.values()}
    roles = {u.id: u.role for u in users.values()}
    items = [{"id": a.id, "user_id": a.user_id, "actor_id": a.user_id,
              "actor_name": names.get(a.user_id) if a.user_id is not None else None,
              "actor_role": roles.get(a.user_id) if a.user_id is not None else None,
              "action": a.action,
              "details": a.details, "created_at": a.created_at} for a in rows]
    return {"items": items, "total": total, "page": page,
            "page_size": page_size}


# --- Third-party courier partners (Phase 1, manual) -----------------------
def _partner_out(p) -> dict:
    return {"id": p.id, "name": p.name, "slug": p.slug, "website": p.website,
            "coverage": p.coverage, "base_fee": p.base_fee,
            "per_kg_fee": p.per_kg_fee, "cod_fee": p.cod_fee,
            "cod_supported": p.cod_supported, "is_active": p.is_active,
            "created_at": p.created_at}


@router.get("/delivery-partners")
def list_delivery_partners(db: Session = Depends(get_db), user=Depends(admin)):
    """All partners, including inactive ones (the public list shows active
    only). Fees are admin-set; NULL means not set yet."""
    rows = (db.query(models.DeliveryPartner)
            .order_by(models.DeliveryPartner.name).all())
    return [_partner_out(p) for p in rows]


@router.post("/delivery-partners")
def create_delivery_partner(data: schemas.DeliveryPartnerIn,
                            db: Session = Depends(get_db), user=Depends(admin)):
    if db.query(models.DeliveryPartner).filter_by(slug=data.slug).first():
        raise HTTPException(409, "A delivery partner with this slug already exists")
    p = models.DeliveryPartner(**data.model_dump())
    db.add(p)
    db.commit()
    db.refresh(p)
    log_audit(db, user.id, "delivery_partner_created", f"partner_id={p.id} slug={p.slug}")
    return _partner_out(p)


@router.patch("/delivery-partners/{pid}")
def update_delivery_partner(pid: int, data: schemas.DeliveryPartnerPatch,
                            db: Session = Depends(get_db), user=Depends(admin)):
    p = db.query(models.DeliveryPartner).filter_by(id=pid).first()
    if not p:
        raise HTTPException(404, "Delivery partner not found")
    changes = data.model_dump(exclude_unset=True)
    if "slug" in changes and changes["slug"] != p.slug:
        clash = db.query(models.DeliveryPartner).filter_by(slug=changes["slug"]).first()
        if clash:
            raise HTTPException(409, "A delivery partner with this slug already exists")
    for k, v in changes.items():
        setattr(p, k, v)
    db.commit()
    db.refresh(p)
    return _partner_out(p)


@router.delete("/delivery-partners/{pid}")
def delete_delivery_partner(pid: int, db: Session = Depends(get_db),
                            user=Depends(admin)):
    p = db.query(models.DeliveryPartner).filter_by(id=pid).first()
    if not p:
        raise HTTPException(404, "Delivery partner not found")
    if db.query(models.Order).filter_by(delivery_partner_id=pid).first():
        raise HTTPException(400, "Cannot delete: orders reference this delivery partner")
    db.delete(p)
    db.commit()
    log_audit(db, user.id, "delivery_partner_deleted", f"partner_id={pid} slug={p.slug}")
    return {"message": "Delivery partner deleted", "id": pid}
