"""v7.23 minors: Bangla display name for role-word accounts (E), and a
check that every notification the current code writes is Bangla (G).

Frontend-covered by frontend tests: localized API errors (A), Dhaka-time
display (B), hero image (C, sandbox UI), users seller badge (D),
partner fee modal (F, sandbox UI).
"""
import re
from types import SimpleNamespace

import pytest

from tests.conftest import approve_product, register
from app import models
from app.services.bn_text import display_name
from app.services.rate_limit import reset_message_limiter

BN = re.compile(r"[\u0980-\u09FF]")


@pytest.fixture(autouse=True)
def _fresh_message_limiter():
    reset_message_limiter()
    yield
    reset_message_limiter()


def _uid(db, email):
    return db.query(models.User).filter_by(email=email).first().id


def _notifs(db, email):
    return (db.query(models.Notification)
            .filter_by(user_id=_uid(db, email))
            .order_by(models.Notification.id).all())


def _assigned_order_with_seed_transporter_name(client, db):
    """Farmer + buyer + transporter + accepted order assigned to the
    transporter. The transporter carries the seed's placeholder name
    \"Transporter\" (no person's name). Returns (farmer, buyer,
    transporter, order_id)."""
    f = register(client, "f@x.t", "farmer")
    b = register(client, "b@x.t", "buyer")
    t = register(client, "t@x.t", "transporter")
    db.query(models.User).filter_by(email="t@x.t").update({"name": "Transporter"})
    db.commit()
    r = client.post("/api/v1/products", headers=f,
                    json={"name": "টমেটো", "quantity": 100, "unit": "kg",
                          "price_per_unit": 38, "district": "Gazipur"})
    assert r.status_code == 200, r.text
    pid = r.json()["id"]
    approve_product(pid)  # v7.31: API-created posts start pending; approve so the buyer can order it
    r = client.post("/api/v1/orders", headers=b,
                    json={"product_id": pid, "quantity": 1,
                          "delivery_address": "House 12, Road 5, Mirpur-2, Dhaka",
                          "phone": "01710000002", "payment_method": "cod"})
    assert r.status_code == 200, r.text
    oid = r.json()["order_id"]
    assert client.patch(f"/api/v1/orders/{oid}/status", headers=f,
                        json={"status": "accepted"}).status_code == 200
    r = client.patch(f"/api/v1/orders/{oid}/assign", headers=f,
                     json={"transporter_id": _uid(db, "t@x.t")})
    assert r.status_code == 200, r.text
    return f, b, t, oid


# --- E: display_name -------------------------------------------------------

def test_display_name_role_word_becomes_bangla_role_label():
    assert display_name(SimpleNamespace(name="Transporter", role="transporter")) == "পরিবহনকারী"
    assert display_name(SimpleNamespace(name="Admin", role="admin")) == "অ্যাডমিন"
    assert display_name(SimpleNamespace(name="Farmer", role="farmer")) == "কৃষক"
    assert display_name(SimpleNamespace(name=" transporter ", role="transporter")) == "পরিবহনকারী"


def test_display_name_real_names_pass_through():
    assert display_name(SimpleNamespace(name="Rahim Uddin", role="farmer")) == "Rahim Uddin"
    assert display_name(SimpleNamespace(name="Dhaka Fresh Mart", role="buyer")) == "Dhaka Fresh Mart"
    # A business name that merely starts with the role word is a real name.
    assert display_name(SimpleNamespace(name="Transporter Ltd", role="transporter")) == "Transporter Ltd"
    assert display_name(SimpleNamespace(name="", role="transporter")) == ""


def test_transporter_message_notification_uses_bangla_role_label(client, db):
    f, b, t, oid = _assigned_order_with_seed_transporter_name(client, db)
    r = client.post("/api/v1/conversations", headers=t,
                    json={"other_user_id": _uid(db, "b@x.t"), "order_id": oid})
    assert r.status_code == 200, r.text
    cid = r.json()["id"]
    r = client.post(f"/api/v1/conversations/{cid}/messages", headers=t,
                    json={"body": "কাল সকালে পৌঁছে দেব।"})
    assert r.status_code == 200, r.text
    msgs = [n.message for n in _notifs(db, "b@x.t") if n.title == "নতুন মেসেজ"]
    assert msgs, "buyer should have a new-message notification"
    assert msgs[-1].startswith("পরিবহনকারী: "), msgs[-1]
    assert "Transporter" not in msgs[-1]


# --- G: every notification the current code writes is Bangla --------------

def test_all_notifications_from_current_flows_are_bangla(client, db):
    f, b, t, oid = _assigned_order_with_seed_transporter_name(client, db)
    r = client.post("/api/v1/conversations", headers=t,
                    json={"other_user_id": _uid(db, "b@x.t"), "order_id": oid})
    assert r.status_code == 200, r.text
    cid = r.json()["id"]
    r = client.post(f"/api/v1/conversations/{cid}/messages", headers=t,
                    json={"body": "কাল সকালে পৌঁছে দেব।"})
    assert r.status_code == 200, r.text
    # Order placement + acceptance + assignment + the message: every
    # notification title the current code wrote must carry Bangla text.
    # Older English rows on Maruf's live DB predate the Bangla templates
    # and are history, not a code bug — this pins the current code.
    all_notifs = _notifs(db, "f@x.t") + _notifs(db, "b@x.t") + _notifs(db, "t@x.t")
    assert all_notifs, "the flows should have created notifications"
    for n in all_notifs:
        assert BN.search(n.title), f"notification title is not Bangla: {n.title!r}"
