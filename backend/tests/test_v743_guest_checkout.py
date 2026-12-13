"""Guest checkout (v7.43): purchase without login.

- POST /api/v1/orders/checkout with no JWT + guest_name + valid BD
  phone creates orders (buyer_id NULL, guest_name stored), COD, fee
  server-side Dhaka 70 / outside 120.
- Invalid phone 422; missing guest name 422; signed-in non-buyer 403.
- GET /api/v1/orders/track finds the guest order by id + phone.
- Guest checkout rate-limited per IP+phone.
"""
from tests.conftest import approve_product, register

ADDRESS = "House 12, Road 5, Mirpur-2, Dhaka"
PHONE = "01710000009"


def _setup(client):
    farmer = register(client, "f-guest@x.t", "farmer")
    tomato = client.post("/api/v1/products", headers=farmer, json={
        "name": "Tomato", "quantity": 100, "unit": "kg",
        "price_per_unit": 30, "district": "Gazipur"}).json()["id"]
    approve_product(tomato)
    return farmer, tomato


def _guest_checkout(client, lines, zone="dhaka", phone=PHONE, name="Guest Buyer"):
    return client.post("/api/v1/orders/checkout", json={
        "lines": lines, "delivery_address": ADDRESS,
        "delivery_zone": zone, "phone": phone, "guest_name": name})


def test_guest_checkout_success_and_track(client):
    _, tomato = _setup(client)
    r = _guest_checkout(client, [{"product_id": tomato, "quantity": 2}])
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["subtotal"] == 60
    assert body["delivery_fee"] == 70
    assert body["total"] == 130
    oid = body["order_ids"][0]
    # Track with order id + phone, no login.
    tr = client.get("/api/v1/orders/track", params={"order_id": oid, "phone": PHONE})
    assert tr.status_code == 200, tr.text
    assert tr.json()["id"] == oid
    # Wrong phone: same generic 404.
    bad = client.get("/api/v1/orders/track", params={"order_id": oid, "phone": "01710000008"})
    assert bad.status_code == 404


def test_guest_checkout_outside_fee(client):
    _, tomato = _setup(client)
    r = _guest_checkout(client, [{"product_id": tomato, "quantity": 1}], zone="outside")
    assert r.status_code == 200, r.text
    assert r.json()["delivery_fee"] == 120
    assert r.json()["total"] == 150


def test_guest_checkout_invalid_phone_and_missing_name(client):
    _, tomato = _setup(client)
    r = _guest_checkout(client, [{"product_id": tomato, "quantity": 1}], phone="12345")
    assert r.status_code == 422, r.text
    r = client.post("/api/v1/orders/checkout", json={
        "lines": [{"product_id": tomato, "quantity": 1}],
        "delivery_address": ADDRESS, "delivery_zone": "dhaka", "phone": PHONE})
    assert r.status_code == 422, r.text


def test_signed_in_farmer_still_cannot_checkout(client):
    farmer, tomato = _setup(client)
    r = client.post("/api/v1/orders/checkout", headers=farmer, json={
        "lines": [{"product_id": tomato, "quantity": 1}],
        "delivery_address": ADDRESS, "delivery_zone": "dhaka", "phone": PHONE})
    assert r.status_code == 403, r.text


def test_guest_checkout_rate_limited(client):
    _, tomato = _setup(client)
    codes = []
    for _ in range(7):
        codes.append(_guest_checkout(
            client, [{"product_id": tomato, "quantity": 1}]).status_code)
    assert 429 in codes, codes
