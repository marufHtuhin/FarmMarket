"""In-app messaging.

One thread per (farmer, buyer, product) — created-or-found by
POST /conversations. Only the participants can read or send in a thread
(403 otherwise). Every new message also creates a Notification for the
recipient, following the pattern in routers/offers.py and main.py.

Transporter threads (v7.21): a transporter may message the buyer or the
farmer of a delivery assigned to them, anchored to the order
(order_id) — the router enforces that scope on create, so a
transporter can never open a thread about somebody else's order.
Exactly two of (farmer_id, buyer_id, transporter_id) are set per row.

Privacy: this is in-app chat only. Responses expose the other participant's
id, name, role and district — never a phone number or email address.
"""
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session, selectinload

from .. import models, schemas
from ..database import get_db
from ..security import get_current_user
from ..services.bn_text import display_name
from ..services.rate_limit import message_limiter

router = APIRouter(prefix="/api/v1/conversations", tags=["conversations"])

PREVIEW_LEN = 120

_MISSING = object()  # _serialize sentinel: "not precomputed" vs None (no messages)


def _participants(conv: models.ChatConversation) -> list:
    """The (exactly two) participants of a thread, in role order."""
    return [u for u in (conv.farmer, conv.buyer, conv.transporter)
            if u is not None]


def _other_user(conv: models.ChatConversation, user) -> models.User:
    for u in _participants(conv):
        if u.id != user.id:
            return u
    raise HTTPException(403, "Not a participant in this conversation")


def _unread_count(db: Session, conv_id: int, user_id: int) -> int:
    return (
        db.query(models.ChatMessage)
        .filter_by(conversation_id=conv_id, read_at=None)
        .filter(models.ChatMessage.sender_id != user_id,
                models.ChatMessage.deleted_at.is_(None))
        .count()
    )


def _serialize(db: Session, conv: models.ChatConversation, user, unread=_MISSING, last=_MISSING) -> dict:
    """Serialize one conversation. `unread`/`last` are precomputed batch
    values from list_mine (P12 N+1 fix); when _MISSING (single-conversation
    paths like create_or_find) they are queried for this conversation."""
    other = _other_user(conv, user)
    if last is _MISSING:
        last = (
            db.query(models.ChatMessage)
            .filter_by(conversation_id=conv.id)
            .order_by(models.ChatMessage.id.desc())
            .first()
        )
    if unread is _MISSING:
        unread = _unread_count(db, conv.id, user.id)
    return {
        "id": conv.id,
        "farmer_id": conv.farmer_id,
        "buyer_id": conv.buyer_id,
        # v7.21: transporter threads carry the transporter and the order
        # they are about; farmer↔buyer threads leave both NULL.
        "transporter_id": conv.transporter_id,
        "order_id": conv.order_id,
        # v7.22 (SQA, 5 Dec): an order-anchored thread's subject is the
        # thread's OWN order's product — same single source of truth as
        # every order view — so the thread can never be titled with
        # another order's product (the "বিষয় পেঁয়াজ" seen on a মরিচ
        # thread was the neighbouring listing thread's subject being
        # read against the wrong row). None for listing threads.
        "order_product_name": (
            conv.order.product.name
            if conv.order_id and conv.order and conv.order.product else None
        ),
        # No phone/email: in-app chat only.
        "other": {"id": other.id, "name": other.name, "role": other.role,
                  "district": other.district},
        "listing_id": conv.listing_id,
        "listing_name": conv.listing.name if conv.listing else None,
        "offer_id": conv.offer_id,
        "unread_count": unread,
        "last_message": (
            {"body": ("" if last.deleted_at else last.body[:PREVIEW_LEN]),
             "sender_id": last.sender_id, "created_at": last.created_at,
             "deleted": last.deleted_at is not None}
            if last else None
        ),
        "created_at": conv.created_at,
        "updated_at": conv.updated_at,
    }


def _get_participant_conversation(db: Session, conv_id: int, user) -> models.ChatConversation:
    conv = db.query(models.ChatConversation).filter_by(id=conv_id).first()
    if not conv:
        raise HTTPException(404, "Conversation not found")
    if user.id not in (conv.farmer_id, conv.buyer_id):
        raise HTTPException(403, "Not a participant in this conversation")
    return conv


def _get_participant_conversation(db: Session, conv_id: int, user) -> models.ChatConversation:
    conv = db.query(models.ChatConversation).filter_by(id=conv_id).first()
    if not conv:
        raise HTTPException(404, "Conversation not found")
    if user.id not in (conv.farmer_id, conv.buyer_id, conv.transporter_id):
        raise HTTPException(403, "Not a participant in this conversation")
    return conv


def _null_eq(column, value):
    """NULL-safe equality for the create-or-find lookup: `== None` never
    matches, so the unset side needs IS NULL (same pattern as the
    listing/offer filters below)."""
    return column.is_(None) if value is None else column == value


@router.post("")
def create_or_find(data: schemas.ConversationIn, db: Session = Depends(get_db),
                   user=Depends(get_current_user)):
    other = db.query(models.User).filter_by(id=data.other_user_id).first()
    if not other:
        raise HTTPException(404, "User not found")
    if other.id == user.id:
        raise HTTPException(400, "Cannot message yourself")

    # Transporter threads (v7.21): one side is the transporter, the other
    # is the buyer or the farmer of an order assigned to that transporter.
    # The order anchors the thread, and the assignment is checked here —
    # a transporter can never open a thread about somebody else's order,
    # and a buyer/farmer can only reach the transporter of their own
    # order. Listing/offer scoping does not apply to these threads.
    if user.role == "transporter" or other.role == "transporter":
        if data.listing_id is not None or data.offer_id is not None:
            raise HTTPException(400, "Transporter messages are about a delivery order, not a listing or offer")
        if data.order_id is None:
            raise HTTPException(400, "A delivery order is required to message a transporter")
        order = db.query(models.Order).filter_by(id=data.order_id).first()
        if not order:
            raise HTTPException(404, "Order not found")
        transporter = user if user.role == "transporter" else other
        peer = other if user.role == "transporter" else user
        if order.transporter_id != transporter.id:
            raise HTTPException(403, "This order is not assigned to that transporter")
        if peer.id not in (order.buyer_id, order.farmer_id):
            raise HTTPException(403, "Only the buyer or farmer of the order can message its transporter")
        farmer_id = peer.id if peer.role == "farmer" else None
        buyer_id = peer.id if peer.role == "buyer" else None
        conv = (
            db.query(models.ChatConversation)
            .filter_by(transporter_id=transporter.id, order_id=order.id)
            .filter(_null_eq(models.ChatConversation.farmer_id, farmer_id))
            .filter(_null_eq(models.ChatConversation.buyer_id, buyer_id))
            .first()
        )
        if conv:
            return _serialize(db, conv, user)
        conv = models.ChatConversation(
            farmer_id=farmer_id, buyer_id=buyer_id,
            transporter_id=transporter.id, order_id=order.id)
        db.add(conv)
        db.commit()
        db.refresh(conv)
        return _serialize(db, conv, user)

    roles = {user.role, other.role}
    if roles != {"farmer", "buyer"}:
        raise HTTPException(400, "Messaging is only available between a farmer and a buyer")
    farmer_id = user.id if user.role == "farmer" else other.id
    buyer_id = other.id if user.role == "farmer" else user.id

    listing = None
    if data.listing_id is not None:
        listing = db.query(models.Product).filter_by(id=data.listing_id).first()
        if not listing:
            raise HTTPException(404, "Listing not found")
        if listing.farmer_id != farmer_id:
            raise HTTPException(400, "Listing does not belong to this farmer")
    if data.offer_id is not None:
        offer = db.query(models.Offer).filter_by(id=data.offer_id).first()
        if not offer:
            raise HTTPException(404, "Offer not found")
        if offer.farmer_id != farmer_id or offer.buyer_id != buyer_id:
            raise HTTPException(400, "Offer does not belong to these participants")
    else:
        offer = None

    # v7.25 (SQA, 6 Dec — duplicate threads): one thread per
    # (farmer, buyer, PRODUCT), not per (listing, offer) tuple. The
    # inbox shows the product name, so a (listing=1, offer=None) thread
    # and a (listing=1, offer=5) thread both read "Rahim Uddin ·
    # টমেটো" — the user sees two identical threads for one
    # conversation. A listing IS a product, so the product is the
    # identity: reuse the existing thread for the same pair + product
    # whatever entry point opened it (product page, matches, offers,
    # order detail). Different products from the same farmer stay
    # separate threads, as before.
    product_id = (listing.id if listing is not None
                  else (offer.product_id if offer is not None else None))
    existing = (
        db.query(models.ChatConversation)
        .filter_by(farmer_id=farmer_id, buyer_id=buyer_id)
        .options(selectinload(models.ChatConversation.listing))
        .all()
    )
    offer_ids = [c.offer_id for c in existing if c.offer_id is not None]
    offers_by_id = (
        {o.id: o for o in db.query(models.Offer)
         .filter(models.Offer.id.in_(offer_ids)).all()}
        if offer_ids else {}
    )
    for c in existing:
        if c.listing_id is not None:
            c_product = c.listing_id
        elif c.offer_id is not None and c.offer_id in offers_by_id:
            c_product = offers_by_id[c.offer_id].product_id
        else:
            c_product = None
        if c_product == product_id:
            return _serialize(db, c, user)
    conv = models.ChatConversation(farmer_id=farmer_id, buyer_id=buyer_id,
                                   listing_id=data.listing_id, offer_id=data.offer_id)
    db.add(conv)
    db.commit()
    db.refresh(conv)
    return _serialize(db, conv, user)


@router.get("")
def list_mine(db: Session = Depends(get_db), user=Depends(get_current_user)):
    rows = (
        db.query(models.ChatConversation)
        .filter((models.ChatConversation.farmer_id == user.id)
                | (models.ChatConversation.buyer_id == user.id)
                | (models.ChatConversation.transporter_id == user.id))
        .options(selectinload(models.ChatConversation.farmer),
                 selectinload(models.ChatConversation.buyer),
                 selectinload(models.ChatConversation.transporter),
                 selectinload(models.ChatConversation.listing),
                 # v7.22: the order-anchored thread subject (order_product_name)
                 # is resolved from the thread's own order — eager-load it
                 # with the list instead of one query per conversation.
                 selectinload(models.ChatConversation.order)
                 .selectinload(models.Order.product))
        .order_by(models.ChatConversation.updated_at.desc(),
                  models.ChatConversation.id.desc())
        .all()
    )
    # Batch the per-conversation data in 3 fixed queries instead of 2 per
    # conversation (P12 N+1 fix): unread counts, latest message ids, and
    # the latest messages themselves.
    unread: dict[int, int] = {}
    last: dict[int, models.ChatMessage] = {}
    ids = [c.id for c in rows]
    if ids:
        unread = dict(
            db.query(models.ChatMessage.conversation_id, func.count(models.ChatMessage.id))
            .filter(models.ChatMessage.conversation_id.in_(ids),
                    models.ChatMessage.sender_id != user.id,
                    models.ChatMessage.read_at.is_(None),
                    models.ChatMessage.deleted_at.is_(None))
            .group_by(models.ChatMessage.conversation_id).all())
        last_ids = dict(
            db.query(models.ChatMessage.conversation_id, func.max(models.ChatMessage.id))
            .filter(models.ChatMessage.conversation_id.in_(ids))
            .group_by(models.ChatMessage.conversation_id).all())
        if last_ids:
            for m in db.query(models.ChatMessage).filter(
                    models.ChatMessage.id.in_(last_ids.values())).all():
                last[m.conversation_id] = m
    # v7.21 (SQA, 5 Dec — empty threads invisible in the list): v7.19
    # hid threads with no messages to kill the hollow Nasrin thread, but
    # that also hid every thread a user had just opened from a product /
    # order / matches page — navigate away and the thread was unfindable
    # except via the originating page. The list now shows EVERY
    # conversation the user is part of, empty ones included (the frontend
    # renders them with an explicit "no messages yet" line instead of a
    # missing preview). The hollow-thread problem is handled at the
    # source instead: the seed gives every seeded conversation a real
    # first message, so no seeded thread is hollow.
    return [_serialize(db, c, user, unread=unread.get(c.id, 0),
                       last=last.get(c.id)) for c in rows]


@router.get("/unread-count")
def unread_count(db: Session = Depends(get_db), user=Depends(get_current_user)):
    conv_ids = [
        c.id for c in db.query(models.ChatConversation.id)
        .filter((models.ChatConversation.farmer_id == user.id)
                | (models.ChatConversation.buyer_id == user.id)
                | (models.ChatConversation.transporter_id == user.id)).all()
    ]
    if not conv_ids:
        return {"unread": 0}
    total = (
        db.query(models.ChatMessage)
        .filter(models.ChatMessage.conversation_id.in_(conv_ids),
                models.ChatMessage.sender_id != user.id,
                models.ChatMessage.read_at.is_(None),
                models.ChatMessage.deleted_at.is_(None))
        .count()
    )
    return {"unread": total}


@router.get("/{conv_id}")
def get_conversation(conv_id: int, db: Session = Depends(get_db), user=Depends(get_current_user)):
    """Single conversation for the thread view.

    v7.20 (SQA, 5 Dec — CRITICAL): ThreadView resolved the conversation
    from the inbox list, but list_mine hid empty threads (v7.19 ND-4),
    so a thread created by a MessageButton click could never be opened:
    the button navigated to /messages/{id} and the thread showed
    "কথোপকথন পাওয়া যায়নি" — messaging was entirely unusable. The
    thread view loads its own conversation, empty or not. (v7.21 lists
    empty threads in the inbox again — see list_mine — but the thread
    view still loads directly, so it never depends on the list.)
    """
    conv = _get_participant_conversation(db, conv_id, user)
    return _serialize(db, conv, user)


@router.get("/{conv_id}/messages")
def get_messages(conv_id: int, db: Session = Depends(get_db), user=Depends(get_current_user)):
    conv = _get_participant_conversation(db, conv_id, user)
    rows = (
        db.query(models.ChatMessage)
        .filter_by(conversation_id=conv.id)
        .order_by(models.ChatMessage.id.asc())
        .all()
    )
    return [_message_dict(m) for m in rows]


@router.post("/{conv_id}/messages")
def send_message(conv_id: int, data: schemas.ChatMessageIn, db: Session = Depends(get_db),
                 user=Depends(get_current_user)):
    conv = _get_participant_conversation(db, conv_id, user)
    if not message_limiter.allow(f"msg:{user.id}"):
        raise HTTPException(429, "Too many messages — please wait a minute and try again")
    body = data.body.strip()
    if not body:
        raise HTTPException(400, "Message must not be empty")
    msg = models.ChatMessage(conversation_id=conv.id, sender_id=user.id, body=body)
    db.add(msg)
    conv.updated_at = datetime.utcnow()
    # The recipient is the other participant — for a transporter thread
    # that is the buyer or the farmer, not conv.farmer_id (which is NULL
    # when the transporter talks to the buyer).
    recipient_id = _other_user(conv, user).id
    # v7.23: the stored body is Bangla — a sender whose stored name is
    # the English role word ("Transporter") would leak Latin into it, so
    # the Bangla role label is used instead (real names pass through).
    db.add(models.Notification(user_id=recipient_id, title="নতুন মেসেজ",
             message=f"{display_name(user)}: {body[:PREVIEW_LEN]}"))
    db.commit()
    db.refresh(msg)
    return _message_dict(msg)


def _message_dict(m: models.ChatMessage) -> dict:
    deleted = m.deleted_at is not None
    return {"id": m.id, "sender_id": m.sender_id, "sender_name": m.sender.name,
            "body": "" if deleted else m.body, "deleted": deleted,
            "created_at": m.created_at, "read_at": m.read_at}


@router.delete("/{conv_id}/messages/{msg_id}")
def delete_message(conv_id: int, msg_id: int, db: Session = Depends(get_db),
                   user=Depends(get_current_user)):
    """v7.41: sender deletes own message (soft-delete, WhatsApp-style).
    Body is cleared so it cannot leak via API/inbox; both sides keep a
    placeholder row. Idempotent for the sender."""
    conv = _get_participant_conversation(db, conv_id, user)
    msg = (db.query(models.ChatMessage)
           .filter_by(id=msg_id, conversation_id=conv.id).first())
    if not msg:
        raise HTTPException(404, "Message not found")
    if msg.sender_id != user.id:
        raise HTTPException(403, "You can only delete your own message")
    if msg.deleted_at is None:
        msg.deleted_at = datetime.utcnow()
        msg.body = ""
        db.commit()
        db.refresh(msg)
    return _message_dict(msg)


@router.post("/{conv_id}/read")
def mark_read(conv_id: int, db: Session = Depends(get_db), user=Depends(get_current_user)):
    conv = _get_participant_conversation(db, conv_id, user)
    now = datetime.utcnow()
    count = (
        db.query(models.ChatMessage)
        .filter_by(conversation_id=conv.id, read_at=None)
        .filter(models.ChatMessage.sender_id != user.id,
                models.ChatMessage.deleted_at.is_(None))
        .update({"read_at": now})
    )
    db.commit()
    return {"marked_read": count}
