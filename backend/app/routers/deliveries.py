"""Deliveries: assigning orders to transporters and tracking delivery status.

Delivery state machine: not_assigned -> assigned -> picked_up -> in_transit
-> delivered. "delivered" is only reachable from picked_up or in_transit;
delivering an accepted order also completes it.
"""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session, selectinload

from .. import models, schemas
from ..database import get_db
from ..security import get_current_user, require_role

router = APIRouter(prefix="/api/v1", tags=["deliveries"])

# delivery_status -> set of statuses it may transition from
ALLOWED_TRANSITIONS = {
    "picked_up": {"assigned"},
    "in_transit": {"picked_up"},
    "delivered": {"picked_up", "in_transit"},
}


@router.patch("/orders/{oid}/assign")
def assign_order(oid: int, data: schemas.AssignIn, db: Session = Depends(get_db),
                 user=Depends(get_current_user)):
    o = db.query(models.Order).filter_by(id=oid).first()
    if not o:
        raise HTTPException(404, "Order not found")
    if not (user.role == "admin" or (user.role == "farmer" and o.farmer_id == user.id)):
        raise HTTPException(403, "Only the farmer or an admin can assign a delivery")
    # Only an accepted order can be handed to a transporter: assigning a
    # pending/rejected/cancelled order would dispatch goods that were never
    # agreed (audit P5 finding — the UI only shows the picker for accepted
    # orders, but the API did not enforce it).
    if o.status != "accepted":
        raise HTTPException(400, "Only accepted orders can be assigned a delivery")
    # Re-assigning is fine while the parcel still waits (assigned), but once
    # a transporter has picked it up, re-assignment would orphan them and
    # rewind the delivery state machine.
    if o.delivery_status in ("picked_up", "in_transit", "delivered"):
        raise HTTPException(400, "Delivery already in progress; cannot re-assign")
    # NEW DEFECT 2 (SQA, 5 Dec): re-assigning used to drop the previous
    # transporter silently — their "ডেলিভারি নিয়োগ হয়েছে" notification
    # stayed, but the delivery vanished from their list (live order #5:
    # transporter-assigned 3 Dec, then re-assigned to Steadfast Courier).
    prev_transporter_id = o.transporter_id
    if data.transporter_id is not None:
        t = db.query(models.User).filter_by(id=data.transporter_id).first()
        if not t:
            raise HTTPException(404, "Transporter not found")
        if t.role != "transporter":
            raise HTTPException(400, "User is not a transporter")
        o.transporter_id = t.id
        # Assigning a transporter clears any courier assignment (and vice
        # versa): exactly one delivery channel is active at a time.
        # The buyer-paid checkout fee (v7, orders with a checkout_id) is
        # NEVER cleared here: it is what the buyer already paid, not the
        # transporter's charge. A courier-assigned fee on a non-checkout
        # order (e.g. an accepted offer) clears with the courier channel.
        o.delivery_partner_id = None
        o.tracking_id = None
        if o.checkout_id is None:
            o.delivery_fee = None
        o.delivery_status = "assigned"
        db.add(models.Notification(user_id=t.id, title="ডেলিভারি নিয়োগ হয়েছে",
                 message=f"অর্ডার #{o.id}: {o.product.name} এর ডেলিভারি আপনাকে দেওয়া হয়েছে।"))
        if prev_transporter_id is not None and prev_transporter_id != t.id:
            db.add(models.Notification(user_id=prev_transporter_id, title="ডেলিভারি পুনঃনিয়োগ হয়েছে",
                     message=f"অর্ডার #{o.id}: {o.product.name} এর ডেলিভারি অন্য ট্রান্সপোর্টারকে দেওয়া হয়েছে।"))
        db.commit()
        return {"message": "Delivery assigned", "order_id": o.id,
                "transporter_id": t.id, "delivery_status": o.delivery_status}
    # Third-party courier assignment (Phase 1, manual): record the partner
    # + tracking ID; no live courier API is called.
    p = db.query(models.DeliveryPartner).filter_by(id=data.partner_id).first()
    if not p:
        raise HTTPException(404, "Delivery partner not found")
    if not p.is_active:
        raise HTTPException(400, "Delivery partner is not active")
    if prev_transporter_id is not None:
        # NEW DEFECT 2 (SQA, 5 Dec): the delivery moves from the
        # transporter to a courier — tell the displaced transporter
        # instead of leaving their stale "assigned to you" notification.
        db.add(models.Notification(user_id=prev_transporter_id, title="ডেলিভারি পুনঃনিয়োগ হয়েছে",
                 message=f"অর্ডার #{o.id}: {o.product.name} এর ডেলিভারি কুরিয়ার পার্টনারের মাধ্যমে পাঠানো হচ্ছে।"))
    o.transporter_id = None
    o.delivery_partner_id = p.id
    o.tracking_id = data.tracking_id
    # Prefill the fee from the partner's base fee; an explicit fee wins.
    # NULL stays NULL when neither is set (admin sets fees later).
    # BUT: a buyer-paid checkout fee (v7, orders with a checkout_id) is
    # never overwritten — the partner fee is the courier's charge, not a
    # second charge to the buyer. Orders without a checkout fee (e.g.
    # accepted offers) still record the partner fee here.
    if o.checkout_id is None:
        o.delivery_fee = data.delivery_fee if data.delivery_fee is not None else p.base_fee
    o.delivery_status = "assigned"
    db.commit()
    return {"message": "Delivery assigned", "order_id": o.id,
            "delivery_partner_id": p.id, "delivery_status": o.delivery_status,
            "delivery_fee": o.delivery_fee, "tracking_id": o.tracking_id}


@router.get("/deliveries")
def my_deliveries(db: Session = Depends(get_db), user=Depends(require_role("transporter"))):
    rows = (db.query(models.Order).filter_by(transporter_id=user.id)
            .options(selectinload(models.Order.product),
                     selectinload(models.Order.buyer),
                     selectinload(models.Order.farmer))
            .order_by(models.Order.created_at.desc()).all())
    return [{"order_id": o.id, "product_id": o.product_id, "product_name": o.product.name,
             "buyer_id": o.buyer_id, "buyer_name": o.buyer.name if o.buyer else (o.guest_name or "Guest"),
             "farmer_id": o.farmer_id, "farmer_name": o.farmer.name,
             "district": o.product.district, "quantity": o.quantity,
             "unit": o.product.unit, "status": o.status,
             "delivery_status": o.delivery_status, "proof_note": o.proof_note,
             "delivery_address": o.delivery_address,
             "created_at": o.created_at} for o in rows]


@router.patch("/deliveries/{order_id}")
def update_delivery(order_id: int, data: schemas.DeliveryUpdateIn,
                    db: Session = Depends(get_db), user=Depends(get_current_user)):
    # v7.12 (Maruf, 4 Dec): admins may advance delivery status too —
    # interim manual step until courier APIs arrive (Maruf will arrange
    # API keys later). A courier-assigned order has no transporter, so
    # without this its timeline stalled at "assigned" forever. The
    # state-machine rules are the same for both roles; only the
    # ownership check differs (a transporter may only touch their own
    # deliveries, an admin may touch any order).
    if user.role not in ("transporter", "admin"):
        raise HTTPException(403, "Only the assigned transporter or an admin can update a delivery")
    if data.delivery_status not in ALLOWED_TRANSITIONS:
        raise HTTPException(400, "delivery_status must be picked_up, in_transit or delivered")
    o = db.query(models.Order).filter_by(id=order_id).first()
    if not o:
        raise HTTPException(404, "Order not found")
    if user.role == "transporter" and o.transporter_id != user.id:
        raise HTTPException(403, "Delivery not assigned to you")
    if o.delivery_status not in ALLOWED_TRANSITIONS[data.delivery_status]:
        raise HTTPException(400,
            f"Cannot move delivery from {o.delivery_status} to {data.delivery_status}")
    o.delivery_status = data.delivery_status
    if data.proof_note is not None:
        o.proof_note = data.proof_note
    # v7.26 (9a — order #5, single source of truth): a legacy order the
    # farmer completed while its delivery was merely assigned goes back
    # to accepted the moment the delivery actually moves — the goods are
    # still in transit, so the order is not complete. Same rule as the
    # startup heal (_heal_completed_orders), enforced here at write time
    # so the two can never diverge again. (The G4 guard already blocks
    # NEW completions while a delivery is assigned/picked_up/in_transit,
    # so this only ever fires for pre-v7.23 rows.)
    if data.delivery_status in ("picked_up", "in_transit") and o.status == "completed":
        o.status = "accepted"
    if data.delivery_status == "delivered":
        if o.status == "accepted":
            o.status = "completed"
        # D10 (SQA, 5 Dec): completing a delivery created NO notification
        # at all — the live SQA completed order #9's delivery and no
        # 5 Dec notification appeared for anyone. The buyer waiting for
        # the parcel and the farmer closing the sale both hear it, in
        # Bangla like every other notification template.
        if o.buyer_id is not None:  # guest orders have no account to notify
            db.add(models.Notification(user_id=o.buyer_id, title="ডেলিভারি সম্পন্ন হয়েছে",
                     message=f"অর্ডার #{o.id}: {o.product.name} এর ডেলিভারি সম্পন্ন হয়েছে।"))
        db.add(models.Notification(user_id=o.farmer_id, title="ডেলিভারি সম্পন্ন হয়েছে",
                 message=f"অর্ডার #{o.id}: {o.product.name} এর ডেলিভারি সম্পন্ন হয়েছে।"))
    db.commit()
    return {"message": "Delivery updated", "order_id": o.id,
            "delivery_status": o.delivery_status, "status": o.status}
