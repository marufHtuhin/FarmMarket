"""Audit v6 P0-1: a delivery address is required to place an order.

A blank address used to create an order the courier could never deliver
(POST /api/v1/orders with delivery_address "" returned 200, order #3).
The schema now requires at least 5 non-whitespace characters.
"""
from conftest import approve_product, register


def _setup(client):
    farmer = register(client, "f-addr@x.t", "farmer")
    buyer = register(client, "b-addr@x.t", "buyer")
    pid = client.post("/api/v1/products", headers=farmer, json={
        "name": "Tomato", "quantity": 100, "unit": "kg",
        "price_per_unit": 30, "district": "Gazipur"}).json()["id"]
    approve_product(pid)  # v7.31: API-created posts start pending; approve so buyers can use them
    return buyer, pid


def _order(client, buyer, pid, address):
    return client.post("/api/v1/orders", headers=buyer, json={
        "product_id": pid, "quantity": 1,
        "delivery_address": address, "payment_method": "cod"})


def test_order_blank_delivery_address_422(client):
    buyer, pid = _setup(client)
    r = _order(client, buyer, pid, "")
    assert r.status_code == 422, r.text


def test_order_whitespace_only_delivery_address_422(client):
    buyer, pid = _setup(client)
    assert _order(client, buyer, pid, "     ").status_code == 422


def test_order_too_short_delivery_address_422(client):
    buyer, pid = _setup(client)
    assert _order(client, buyer, pid, "ab").status_code == 422


def test_order_missing_delivery_address_422(client):
    buyer, pid = _setup(client)
    r = client.post("/api/v1/orders", headers=buyer, json={
        "product_id": pid, "quantity": 1, "payment_method": "cod"})
    assert r.status_code == 422, r.text


def test_order_valid_address_200_and_stripped(client):
    buyer, pid = _setup(client)
    r = _order(client, buyer, pid, "  House 12, Road 5, Mirpur-2, Dhaka  ")
    assert r.status_code == 200, r.text
    oid = r.json()["order_id"]
    detail = client.get(f"/api/v1/orders/{oid}", headers=buyer).json()
    assert detail["delivery_address"] == "House 12, Road 5, Mirpur-2, Dhaka"
