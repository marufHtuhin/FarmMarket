"""Demand matching: score how well a farmer's product fits a buyer's demand.

Eligibility (any failure -> None, i.e. not a match at all):
  * same product name and unit (case-insensitive)
  * positive quantities, product status "available"
  * stock still available on the buyer's required date

Score (0-100, weights sum to 1):
  * 30 product+unit match (always 100 here: eligibility already enforced it)
  * 25 quantity: min(stock / required, 1) * 100
  * 20 location: same district 100, otherwise 40 (no finer distance data
    is stored on products/demands, so this is district-level only)
  * 15 price: min(target / price, 1) * 100 (cheaper than budget scores 100)
  * 10 time: slack between the product's available_until and the buyer's
    required_date — 100 when there is no date constraint on either side
    or at least 14 days of slack, grading down to 50 for same-day
    availability. A constant 100 here used to inflate every score.

Missing/degenerate data (None names, zero/negative prices) is treated as
"not a match" rather than crashing: the API validates prices as > 0, but
the DB columns carry no CHECK constraint, so a zero price must not turn
GET /api/v1/matches into a 500 (ZeroDivisionError). Reasons are stable
codes (translated in the frontend), and describe the actual component
outcomes, not a fixed list.
"""

_FULL_SLACK_DAYS = 14
_MIN_TIME_SCORE = 50.0


def _time_score(demand, product) -> float:
    """Availability-slack score (50-100)."""
    if demand.required_date is None or product.available_until is None:
        return 100.0
    slack = (product.available_until - demand.required_date).days
    if slack >= _FULL_SLACK_DAYS:
        return 100.0
    if slack <= 0:
        return _MIN_TIME_SCORE
    return round(_MIN_TIME_SCORE + (100.0 - _MIN_TIME_SCORE) * slack / _FULL_SLACK_DAYS, 2)


def calculate_match(demand, product):
    # Eligibility checks first: exact product and unit, positive quantities, available stock.
    if not demand.product_name or not product.name:
        return None
    if demand.product_name.strip().lower() != product.name.strip().lower():
        return None
    if not demand.unit or not product.unit:
        return None
    if demand.unit.lower() != product.unit.lower():
        return None
    if product.quantity <= 0 or demand.required_quantity <= 0 or product.status != "available":
        return None
    if not product.price_per_unit or product.price_per_unit <= 0:
        return None
    if not demand.target_price or demand.target_price <= 0:
        return None
    if product.available_until and demand.required_date and product.available_until < demand.required_date:
        return None

    quantity_score = min(product.quantity / demand.required_quantity, 1.0) * 100
    price_score = max(0, min(100, demand.target_price / product.price_per_unit * 100))
    location_score = 100 if (product.district or "").lower() == (demand.district or "").lower() else 40
    time_score = _time_score(demand, product)
    score = 0.30 * 100 + 0.25 * quantity_score + 0.20 * location_score + 0.15 * price_score + 0.10 * time_score
    # Reasons are stable CODES, not display strings: the frontend
    # translates them via the dictionary, so a Bengali UI never shows
    # English reason text (SQA D10, 4 Dec). Parameterised reasons carry
    # their numbers; percentages are FLOORED (int) — a 99.6% quantity
    # score must never render as "100%" next to the word "Partial".
    reasons = [{"code": "product_unit_match"}]
    if quantity_score >= 100:
        reasons.append({"code": "full_quantity"})
    else:
        reasons.append({"code": "partial_quantity",
                        "pct": int(quantity_score)})
    if price_score >= 100:
        reasons.append({"code": "price_within_budget"})
    else:
        reasons.append({"code": "price_above_budget",
                        "pct": int(price_score)})
    if location_score == 100:
        reasons.append({"code": "same_district"})
    else:
        reasons.append({"code": "different_district"})
    if demand.required_date is None or product.available_until is None:
        reasons.append({"code": "no_date_constraint"})
    else:
        slack = (product.available_until - demand.required_date).days
        reasons.append({"code": "available_before", "days": slack})
    return {
        "score": round(score, 2),
        "quantity_score": round(quantity_score, 2),
        "price_score": round(price_score, 2),
        "location_score": location_score,
        "time_score": time_score,
        "reasons": reasons,
    }
