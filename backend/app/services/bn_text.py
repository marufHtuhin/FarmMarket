"""Bangla template words for stored notifications (SQA D10, 4 Dec).

Notifications are stored and rendered raw by the UI, so their templates
must be Bangla in the first place — translating at render time cannot
fix rows already written. Only the fixed template words are Bangla here;
user-written content (message bodies, offer notes, names) is never
translated or rewritten.
"""

UNIT_BN = {"kg": "কেজি", "quintal": "কুইন্টাল", "ton": "টন", "piece": "টি"}

ORDER_STATUS_BN = {
    "pending": "অপেক্ষমাণ",
    "accepted": "গৃহীত হয়েছে",
    "rejected": "প্রত্যাখ্যাত হয়েছে",
    "cancelled": "বাতিল হয়েছে",
    "completed": "সম্পন্ন হয়েছে",
}


BN_DIGITS = str.maketrans("0123456789", "০১২৩৪৫৬৭৮৯")


def qty_bn(q) -> str:
    """Quantity -> Bangla digits, trimming a trailing .0 (v7.25 SQA,
    6 Dec: stored notifications read "1.0 কেজি" with Latin digits
    inside Bangla text). 1.0 -> "১", 1.5 -> "১.৫", 100.0 -> "১০০".
    Non-numeric input passes through unchanged, never invented."""
    try:
        f = float(q)
    except (TypeError, ValueError):
        return str(q)
    return ("%g" % f).translate(BN_DIGITS)


def unit_bn(unit: str | None) -> str:
    """Unit code (kg/quintal/ton/piece) -> Bangla word; unknown codes pass through."""
    return UNIT_BN.get((unit or "kg").lower(), unit or "")


def order_status_bn(status: str | None) -> str:
    """Order status code -> Bangla; unknown codes pass through."""
    return ORDER_STATUS_BN.get(status or "", status or "")


ROLE_BN = {
    "farmer": "কৃষক",
    "buyer": "ক্রেতা",
    "transporter": "পরিবহনকারী",
    "admin": "অ্যাডমিন",
}


def display_name(user) -> str:
    """Name for a stored Bangla string (notification body, thread title).

    A stored name that IS the English role word (\"Transporter\",
    \"Admin\" — the seed placeholder for role accounts that have no
    person's name) is not a person's name, so it renders as the Bangla
    role label instead of leaking Latin into the Bangla UI (v7.23 SQA:
    the transporter showed as \"Transporter\" in headers and thread
    titles, and as \"Transporter: ...\" in message notifications). Real
    names — proper nouns like \"Rahim Uddin\" or \"Dhaka Fresh Mart\" —
    pass through untouched, never translated or rewritten.
    """
    name = (getattr(user, "name", "") or "").strip()
    role = (getattr(user, "role", "") or "").strip().lower()
    if name and role and name.lower() == role:
        return ROLE_BN.get(role, name)
    return name
