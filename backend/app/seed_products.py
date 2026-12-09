"""Seed product catalogue shared by seed_demo.py and the startup seeder.

The PRODUCTS list is the demo catalogue: 10 original products + 18 added
in v7.26 so the marketplace (and its category toggles) look like a real,
bigger inventory. seed_demo.py inserts them on a manual seed run;
app.main._seed_missing_products() inserts any that are missing on every
backend start, so they reach Maruf's EXISTING local DB without a fresh
DB or a manual run. Both paths are additive/idempotent (skip by farmer +
name) and never touch prices/stock of existing rows.

Product names are Bangla (the UI's language). Prices are illustrative
seed values for the demo catalogue — the public বাজারদর page does NOT
read these; it reads the live BazarDor API (see services/bazardor.py).
"""
# (farmer email, Bangla name, Bangla name for the description, price ৳/kg,
# quantity kg, days available)
PRODUCTS = [
    ("farmer@farmmarket.demo", "টমেটো", "টমেটো", 38, 600, 5),
    ("karima@farmmarket.demo", "আলু", "আলু", 32, 1200, 10),
    ("nasrin@farmmarket.demo", "পেঁয়াজ", "পেঁয়াজ", 65, 800, 7),
    ("rafiqul@farmmarket.demo", "চাল", "চাল", 68, 2000, 10),
    ("jamal@farmmarket.demo", "কলা", "কলা", 55, 500, 5),
    ("nasrin@farmmarket.demo", "আম", "আম", 120, 300, 6),
    ("sabina@farmmarket.demo", "বেগুন", "বেগুন", 45, 400, 5),
    ("jamal@farmmarket.demo", "মরিচ", "মরিচ", 180, 200, 8),
    ("karima@farmmarket.demo", "ফুলকপি", "ফুলকপি", 40, 600, 5),
    ("abdul.malek@farmmarket.demo", "পাট", "পাট", 55, 1500, 10),
    # v7.26 — vegetables
    ("karima@farmmarket.demo", "গাজর", "গাজর", 60, 500, 5),
    ("nasrin@farmmarket.demo", "শসা", "শসা", 45, 400, 5),
    ("sabina@farmmarket.demo", "লাউ", "লাউ", 50, 300, 6),
    ("jamal@farmmarket.demo", "পেঁপে", "পেঁপে", 40, 400, 5),
    ("rafiqul@farmmarket.demo", "করলা", "করলা", 70, 300, 5),
    ("farmer@farmmarket.demo", "ঢেঁড়স", "ঢেঁড়স", 55, 350, 5),
    # v7.26 — fruits
    ("abdul.malek@farmmarket.demo", "আপেল", "আপেল", 220, 250, 7),
    ("nasrin@farmmarket.demo", "আঙুর", "আঙুর", 280, 200, 6),
    ("sabina@farmmarket.demo", "কমলা", "কমলা", 180, 250, 7),
    ("karima@farmmarket.demo", "পেয়ারা", "পেয়ারা", 80, 300, 5),
    ("jamal@farmmarket.demo", "নারিকেল", "নারিকেল", 90, 200, 10),
    # v7.26 — grains
    ("rafiqul@farmmarket.demo", "গম", "গম", 45, 1500, 10),
    ("farmer@farmmarket.demo", "ভুট্টা", "ভুট্টা", 38, 1000, 10),
    ("karima@farmmarket.demo", "মসুর ডাল", "মসুর ডাল", 140, 600, 10),
    ("abdul.malek@farmmarket.demo", "সরিষা", "সরিষা", 95, 400, 10),
    # v7.26 — other (spices)
    ("nasrin@farmmarket.demo", "আদা", "আদা", 240, 200, 10),
    ("sabina@farmmarket.demo", "রসুন", "রসুন", 160, 250, 10),
    ("jamal@farmmarket.demo", "হলুদ", "হলুদ", 200, 200, 10),
]

# Local photo for every seed product (Bangla name -> public path). The
# 10 originals are the v7 generated market photos; the 18 v7.26 products
# are CC-licensed photographs from Wikimedia Commons, stored locally
# under frontend/public/images/crops/ (see POLISH_NOTES.md for sources).
# The startup seeder writes this into Product.image_url on insert AND
# backfills it onto already-seeded rows whose image is still empty —
# so Maruf's existing DB gets photos without a fresh seed. A farmer-set
# image (non-empty image_url) is never overwritten.
PRODUCT_PHOTOS = {
    "টমেটো": "/images/crops/tomato.jpg",
    "আলু": "/images/crops/potato.jpg",
    "পেঁয়াজ": "/images/crops/onion.jpg",
    "চাল": "/images/crops/rice.jpg",
    "কলা": "/images/crops/banana.jpg",
    "আম": "/images/crops/mango.jpg",
    "বেগুন": "/images/crops/brinjal.jpg",
    "মরিচ": "/images/crops/chili.jpg",
    "ফুলকপি": "/images/crops/cauliflower.jpg",
    "পাট": "/images/crops/jute.jpg",
    "গাজর": "/images/crops/carrot.jpg",
    "শসা": "/images/crops/cucumber.jpg",
    "লাউ": "/images/crops/bottle-gourd.jpg",
    "পেঁপে": "/images/crops/papaya.jpg",
    "করলা": "/images/crops/bitter-gourd.jpg",
    "ঢেঁড়স": "/images/crops/okra.jpg",
    "আপেল": "/images/crops/apple.jpg",
    "আঙুর": "/images/crops/grapes.jpg",
    "কমলা": "/images/crops/orange.jpg",
    "পেয়ারা": "/images/crops/guava.jpg",
    "নারিকেল": "/images/crops/coconut.jpg",
    "গম": "/images/crops/wheat.jpg",
    "ভুট্টা": "/images/crops/maize.jpg",
    "মসুর ডাল": "/images/crops/lentil.jpg",
    "সরিষা": "/images/crops/mustard.jpg",
    "আদা": "/images/crops/ginger.jpg",
    "রসুন": "/images/crops/garlic.jpg",
    "হলুদ": "/images/crops/turmeric.jpg",
}

# Old (v6) English names -> Bangla names. Re-running the seed repairs an
# already-seeded database: rows stored under the English name are renamed
# instead of duplicated. Same map as the v7 Alembic backfill.
OLD_EN_TO_BN = {
    "Tomato": "টমেটো", "Potato": "আলু", "Onion": "পেঁয়াজ", "Rice": "চাল",
    "Banana": "কলা", "Mango": "আম", "Brinjal": "বেগুন", "Chili": "মরিচ",
    "Cauliflower": "ফুলকপি", "Jute": "পাট",
}

PRODUCT_BLURBS = {
    "টমেটো": "এই সপ্তাহে তোলা তাজা, শক্ত টমেটো",
    "আলু": "পরিষ্কার, মাঝারি আকারের আলু, সংরক্ষণের উপযোগী",
    "পেঁয়াজ": "এই মৌসুমের শুকনো, ভালোভাবে ঝরানো পেঁয়াজ",
    "চাল": "ভালোভাবে শুকানো মিলের চাল, ডেলিভারির জন্য প্রস্তুত",
    "কলা": "পাকা, মিষ্টি কলা, সদ্য কাটা ছড়া",
    "আম": "গাছপাকা মিষ্টি আম, যত্নে প্যাক করা",
    "বেগুন": "চকচকে তাজা বেগুন, আজ সকালে তোলা",
    "মরিচ": "ঝাল সবুজ মরিচ, তাজা ও কচি",
    "ফুলকপি": "শক্ত সাদা ফুলকপি, সদ্য তোলা",
    "পাট": "ভালো মানের পাটের আঁশ, রোদে শুকিয়ে বাঁধা",
    "গাজর": "মিষ্টি, কচি গাজর, সদ্য তোলা",
    "শসা": "তাজা, কচি শসা, সালাদের জন্য উপযোগী",
    "লাউ": "নরম, তাজা লাউ, আজ সকালে কাটা",
    "পেঁপে": "পাকা, মিষ্টি পেঁপে, যত্নে তোলা",
    "করলা": "তাজা, কচি করলা, সদ্য তোলা",
    "ঢেঁড়স": "কচি, তাজা ঢেঁড়স, আজ সকালে তোলা",
    "আপেল": "মিষ্টি, রসালো আপেল, যত্নে প্যাক করা",
    "আঙুর": "মিষ্টি, তাজা আঙুর, সদ্য তোলা থোকা",
    "কমলা": "রসালো, মিষ্টি কমলা, গাছপাকা",
    "পেয়ারা": "মিষ্টি, পাকা পেয়ারা, সদ্য তোলা",
    "নারিকেল": "পাকা নারিকেল, ভালোভাবে শুকানো",
    "গম": "পরিষ্কার, ভালোভাবে শুকানো গম",
    "ভুট্টা": "তাজা, শুকনো ভুট্টা, সংরক্ষণের উপযোগী",
    "মসুর ডাল": "পরিষ্কার, লাল মসুর ডাল, ভালোভাবে ঝাড়া",
    "সরিষা": "ভালো মানের সরিষা, রোদে শুকানো",
    "আদা": "তাজা, ঝাঁঝালো আদা, সদ্য তোলা",
    "রসুন": "শুকনো, ভালো মানের রসুন, ঝরানো",
    "হলুদ": "তাজা হলুদ, ভালোভাবে শুকানো",
}

# The old seed description ended with this sentence (v7.26: all 'demo'
# wording out — Maruf, 7 Dec). The startup seeder strips it from stored
# seed-product descriptions that still carry it.
OLD_DEMO_SENTENCE = "ডেমো তালিকা — দাম কেবল উদাহরণ।"


def product_description(bn_name: str, name: str) -> str:
    """Seed product description (no demo wording)."""
    return f"{bn_name} — {PRODUCT_BLURBS[name]}।"
