"""Delivery charge (Maruf's rule) + checkout phone validation.

Fee table (buyer pays at checkout):
- Dhaka <= 5 kg: 70; Dhaka 7 kg: 70 + 2*5 = 80.
- Outside Dhaka <= 5 kg: 120; outside 7 kg: 120 + 2*5 = 130.
- Exactly 5 kg pays the base fee only (no extra-kg charge).
"""
from app.services.delivery_fee import (
    cart_weight_kg,
    delivery_fee_for,
    normalize_phone,
    valid_phone,
)


def test_fee_dhaka_up_to_5kg():
    assert delivery_fee_for("dhaka", 1) == 70
    assert delivery_fee_for("dhaka", 5) == 70
    assert delivery_fee_for("dhaka", 0) == 70


def test_fee_dhaka_over_5kg():
    assert delivery_fee_for("dhaka", 7) == 80
    assert delivery_fee_for("dhaka", 6) == 75
    # A part-kg counts as a full extra kg.
    assert delivery_fee_for("dhaka", 5.5) == 75


def test_fee_outside_up_to_5kg():
    assert delivery_fee_for("outside", 3) == 120
    assert delivery_fee_for("outside", 5) == 120


def test_fee_outside_over_5kg():
    assert delivery_fee_for("outside", 7) == 130
    assert delivery_fee_for("outside", 10) == 145


def test_fee_unknown_zone_rejected():
    import pytest

    with pytest.raises(ValueError):
        delivery_fee_for("sylhet", 2)


def test_cart_weight_kg_units_sum_quantities():
    assert cart_weight_kg([(1, "kg"), (2, "kg")]) == 3
    assert cart_weight_kg([(2, "kg"), (3, "piece")]) == 5  # non-kg: 1 kg/unit


def test_phone_normalization_and_validation():
    assert valid_phone("01710000002") == "01710000002"
    assert valid_phone("+8801710000002") == "01710000002"
    assert valid_phone("8801710000002") == "01710000002"
    assert valid_phone("01710 000002") == "01710000002"
    assert valid_phone("123") is None
    assert valid_phone("02710000002") is None  # not a mobile prefix
    assert valid_phone("") is None
    assert valid_phone(None) is None
    assert normalize_phone("+880 1710-000002") == "01710000002"
