"""Delivery charge + checkout phone rules (v7).

Maruf's rule (2 Dec 2026), buyer pays at checkout:
- inside Dhaka: 70 Tk, outside Dhaka: 120 Tk, up to 5 kg;
- over 5 kg: +5 Tk per extra kg (a part-kg counts as a full kg,
  so 5.5 kg costs one extra 5 Tk — same as 6 kg).
- total weight = sum of quantities for kg-unit lines; a non-kg unit
  (piece, quintal, ton, ...) counts as 1 kg per unit — the catalogue
  has no per-unit weight, so this is the documented approximation.

The fee is ALWAYS computed here, server-side, from the zone and the
live cart weight. The client only ever displays a quote; it never
sends a fee the server would trust.
"""
import math

DHAKA_BASE_FEE = 70
OUTSIDE_BASE_FEE = 120
FREE_WEIGHT_KG = 5
EXTRA_KG_FEE = 5

ZONES = ("dhaka", "outside")


def delivery_fee_for(zone: str, weight_kg: float) -> int:
    """Delivery charge in whole taka for a zone + total weight."""
    if zone not in ZONES:
        raise ValueError("delivery zone must be 'dhaka' or 'outside'")
    base = DHAKA_BASE_FEE if zone == "dhaka" else OUTSIDE_BASE_FEE
    extra_kg = max(0.0, float(weight_kg) - FREE_WEIGHT_KG)
    return base + math.ceil(extra_kg) * EXTRA_KG_FEE


def cart_weight_kg(lines) -> float:
    """Total cart weight in kg. `lines` are (quantity, unit) pairs:
    kg-unit lines contribute their quantity; any other unit counts
    1 kg per unit (documented approximation — see module docstring)."""
    total = 0.0
    for quantity, unit in lines:
        if str(unit or "kg").lower() == "kg":
            total += float(quantity)
        else:
            total += float(quantity) * 1.0
    return total


def normalize_phone(phone: str | None) -> str:
    """Digits only; a +880/880-prefixed Bangladeshi number becomes
    its 01... form (880171... -> 0171...). Anything else is returned
    digits-only and left for valid_phone() to reject."""
    digits = "".join(ch for ch in str(phone or "") if ch.isdigit())
    if digits.startswith("880") and len(digits) == 13:
        digits = "0" + digits[3:]
    return digits


def valid_phone(phone: str | None) -> str | None:
    """A valid Bangladeshi mobile, normalized to 01XXXXXXXXX, or None.
    Guest order lookup keys on this form, so checkout and tracking
    must agree exactly."""
    digits = normalize_phone(phone)
    if len(digits) == 11 and digits.startswith("01"):
        return digits
    return None
