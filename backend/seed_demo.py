"""Seed FarmMarket with realistic Bangladeshi demo data.

Run from the backend/ directory:

    python seed_demo.py

ALL data seeded here is illustrative demo data for the hackathon demo:
prices are NOT live market rates, phone numbers are demo numbers, and the
price history is synthetic (flagged is_synthetic=True, source="synthetic-demo").
Replace it with verified sources before any real-world use.

The script is idempotent: re-running it skips existing users (by email),
products (by farmer + name), demands (by buyer + product name), farms (by
farmer + name), crops (by id), countries/regions (by code/hub id), vehicles
(by transporter + plate) and offers (by buyer + product + pending status),
and price observations (via upsert on the unique hub/crop/date/source key).
PriceRecord rows are only inserted when that table is empty.
"""
from datetime import date, datetime, timedelta
from decimal import Decimal
import argparse
import os
import sys

from app.config import COUNTRY_ORDER, CROP_CATALOG, HUB_PROFILES, get_hub
from app.database import Base, engine, SessionLocal
from app import models
from app.security import hash_password
from app.services.datasources import prices, synthetic

DEMO_PASSWORD = "Demo123!"
PRICE_SOURCE = "Illustrative demo data - replace with verified source"
TODAY = date.today()

# --- Demo users ------------------------------------------------------------
# (email, name, role, district, phone[, business_name]). Phones are clearly demo numbers.
USERS = [
    ("farmer@farmmarket.demo", "Rahim Uddin", "farmer", "Gazipur", "01710000001"),
    ("buyer@farmmarket.demo", "Dhaka Fresh Mart", "buyer", "Dhaka", "01710000002"),
    ("karima@farmmarket.demo", "Karima Begum", "farmer", "Bogura", "01710000003"),
    ("abdul.malek@farmmarket.demo", "Abdul Malek", "farmer", "Chattogram", "01710000004"),
    ("nasrin@farmmarket.demo", "Nasrin Akter", "farmer", "Rajshahi", "01710000005"),
    ("jamal@farmmarket.demo", "Jamal Hossain", "farmer", "Khulna", "01710000006"),
    ("sabina@farmmarket.demo", "Sabina Yasmin", "farmer", "Sylhet", "01710000007"),
    ("rafiqul@farmmarket.demo", "Rafiqul Islam", "farmer", "Cumilla", "01710000008"),
    ("chattogram.bazar@farmmarket.demo", "Chattogram Bazar Ltd", "buyer", "Chattogram", "01710000009"),
    ("rajshahi.agro@farmmarket.demo", "Rajshahi Agro Traders", "buyer", "Rajshahi", "01710000010"),
    ("transporter@farmmarket.demo", "Transporter", "transporter", "Dhaka", "01710000011", "Dhaka Cold Chain"),
    ("admin@farmmarket.demo", "Admin", "admin", "Dhaka", "01710000012"),
]

# --- Demo products ---------------------------------------------------------
# (farmer email, Bangla name, Bangla name for the description, price ৳/kg,
# quantity kg, days available)
# Product names are Bangla (the UI's language); the English name survives
# only as secondary text in the frontend display map. All prices are
# illustrative demo values.
# v7.26: the catalogue (PRODUCTS / OLD_EN_TO_BN / PRODUCT_BLURBS) lives in
# app/seed_products.py, shared with the startup seeder in app/main.py so
# new products reach an existing DB without a manual seed run.
from app.seed_products import OLD_EN_TO_BN, PRODUCTS, PRODUCT_BLURBS, PRODUCT_PHOTOS, product_description

# --- Demo demands ----------------------------------------------------------
# (buyer email, product name, quantity kg, target price ৳/kg, district, days until required)
DEMANDS = [
    ("buyer@farmmarket.demo", "টমেটো", 500, 42, "Gazipur", 3),
    ("buyer@farmmarket.demo", "পেঁয়াজ", 800, 70, "Dhaka", 4),
    ("buyer@farmmarket.demo", "আলু", 1000, 35, "Dhaka", 5),
    ("rajshahi.agro@farmmarket.demo", "আম", 300, 130, "Rajshahi", 3),
    ("chattogram.bazar@farmmarket.demo", "কলা", 400, 60, "Chattogram", 4),
    ("buyer@farmmarket.demo", "মরিচ", 200, 190, "Khulna", 3),
]

# --- Demo farms ------------------------------------------------------------
# (farmer email, farm name, district, upazila, area in acres)
# ND-2 (SQA, 5 Dec): the old names baked a Latin location suffix into the
# stored name ("Uddin Farm — Gazipur Sadar"), so the farm card title
# rendered Latin even after the location line went Bangla. The name keeps
# its "Uddin Farm" part; only the location suffix is Bangla now.
FARMS = [
    ("farmer@farmmarket.demo", "Uddin Farm — গাজীপুর সদর", "Gazipur", "Gazipur Sadar", Decimal("2.5")),
    ("farmer@farmmarket.demo", "Uddin Farm — কাপাসিয়া", "Gazipur", "Kapasia", Decimal("1.75")),
]

# Old Latin-suffixed farm names -> new names (rename on re-run, never
# duplicate — same repair pattern as OLD_EN_TO_BN for products/demands).
OLD_FARM_NAMES = {
    "Uddin Farm — গাজীপুর সদর": "Uddin Farm — Gazipur Sadar",
    "Uddin Farm — কাপাসিয়া": "Uddin Farm — Kapasia",
}

# --- Demo vehicle ----------------------------------------------------------
# (transporter email, vehicle type, capacity kg, refrigerated, plate)
VEHICLES = [
    ("transporter@farmmarket.demo", "Refrigerated truck", Decimal("2000"), True, "DHK-1234"),
]

# --- Demo offer ------------------------------------------------------------
# (buyer email, farmer email, product name, quantity kg, offered price ৳/kg, message)
OFFERS = [
    ("buyer@farmmarket.demo", "farmer@farmmarket.demo", "টমেটো", Decimal("100"), Decimal("40"),
     "নিয়মিত ক্রেতা — এই সপ্তাহে সংগ্রহ করতে পারবেন।"),
]

# --- Demo conversations (ND-4, SQA 5 Dec) ----------------------------------
# (buyer email, farmer email, product name, [(sender email, body), ...])
# The seed used to create no conversations at all, so the only thread on
# a fresh DB was an empty one made by a "message seller" click — a hollow
# row with no preview and an empty thread. These seeded threads carry
# real messages, so buyer and farmer inboxes show working previews and
# threads. Messages are inserted directly (no notifications are fanned
# out by the seed).
CONVERSATIONS = [
    ("buyer@farmmarket.demo", "nasrin@farmmarket.demo", "পেঁয়াজ", [
        ("buyer@farmmarket.demo", "আসসালামু আলাইকুম, পেঁয়াজের দাম কি একটু কমানো যাবে?"),
        ("nasrin@farmmarket.demo", "ওয়ালাইকুম আসসালাম, ১০ কেজির বেশি নিলে ৳৬০/কেজি দিতে পারব।"),
    ]),
    ("buyer@farmmarket.demo", "farmer@farmmarket.demo", "টমেটো", [
        ("buyer@farmmarket.demo", "আসসালামু আলাইকুম, টমেটো কি আজকে পাওয়া যাবে?"),
    ]),
]

# --- Third-party courier partners (Phase 1: manual, no live API) -----------
# (name, slug, website) — fees are NULL: the admin sets them in the admin
# page. Never invent fee numbers.
PARTNERS = [
    ("Steadfast Courier", "steadfast", "https://steadfast.com.bd"),
    ("Pathao Courier", "pathao", "https://pathao.com"),
    ("RedX", "redx", "https://redx.com.bd"),
    ("Paperfly", "paperfly", "https://paperfly.com.bd"),
]

# Bangladeshi hubs x forecast crops for the synthetic weekly price history.
BD_HUB_IDS = ["dhaka", "chattogram", "rajshahi", "khulna", "sylhet"]


def main(argv=None):
    """Seed the demo data. Refuses to run when ENVIRONMENT=production
    unless --allow-production is passed: demo accounts with a public
    password (Demo123!) must never be seeded into a production database
    by accident."""
    parser = argparse.ArgumentParser(description="Seed FarmMarket demo data.")
    parser.add_argument("--allow-production", action="store_true",
                        help="allow seeding even when ENVIRONMENT=production")
    args = parser.parse_args(argv)
    if (os.getenv("ENVIRONMENT", "development").lower() == "production"
            and not args.allow_production):
        print("ERROR: refusing to seed demo data in production (public demo "
              "credentials must not land in a production database). Re-run "
              "with --allow-production if you really mean it.",
              file=sys.stderr)
        raise SystemExit(2)
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        users = {}
        new_users = 0
        for row in USERS:
            email, name, role, district, phone = row[:5]
            business_name = row[5] if len(row) > 5 else ""
            existing = db.query(models.User).filter_by(email=email).first()
            if existing:
                # N5 (SQA, 4 Dec): demo accounts are seed data — they can
                # never receive a verification email (farmmarket.demo is
                # not a real mailbox), so they are verified by definition.
                # Re-running the seed heals old DBs whose demo accounts
                # were created unverified.
                if not existing.email_verified:
                    existing.email_verified = True
                    db.commit()
                users[email] = existing
                continue
            user = models.User(email=email, name=name, role=role, district=district,
                               password_hash=hash_password(DEMO_PASSWORD), phone=phone,
                               business_name=business_name, email_verified=True)
            db.add(user)
            db.commit()
            db.refresh(user)
            users[email] = user
            new_users += 1

        # Countries + regions (trading hubs) from config.py.
        new_countries = new_regions = 0
        hubs_by_iso3: dict[str, list] = {}
        for profile in HUB_PROFILES.values():
            for h in profile:
                hubs_by_iso3.setdefault(h.iso3, []).append(h)
        for iso3, code in COUNTRY_ORDER:
            hubs = hubs_by_iso3.get(iso3, [])
            if not hubs:
                continue
            if not db.query(models.Country).filter_by(code=code).first():
                db.add(models.Country(code=code, name=hubs[0].country,
                                      currency=hubs[0].currency, default_hub_id=hubs[0].id))
                new_countries += 1
            for h in hubs:
                if not db.query(models.Region).filter_by(hub_id=h.id).first():
                    db.add(models.Region(country_code=code, hub_id=h.id, name=h.name,
                                         lat=h.lat, lon=h.lon, currency=h.currency))
                    new_regions += 1
        db.commit()

        # Crop catalog with Bangla local names.
        new_crops = 0
        for c in CROP_CATALOG:
            if db.query(models.Crop).filter_by(id=c["id"]).first():
                continue
            db.add(models.Crop(id=c["id"], name=c["name"], default_unit=c["unit"]))
            db.add(models.CropLocalName(crop_id=c["id"], language="bn", name=c["bn"]))
            new_crops += 1
        db.commit()

        # Farms for Rahim Uddin.
        new_farms = 0
        for farmer_email, name, district, upazila, area in FARMS:
            farmer = users[farmer_email]
            # Repair: a farm seeded under the old Latin-suffixed name gets
            # renamed instead of duplicated (ND-2, SQA 5 Dec).
            old_name = OLD_FARM_NAMES.get(name)
            old = (db.query(models.Farm).filter_by(farmer_id=farmer.id, name=old_name).first()
                   if old_name else None)
            if old is not None:
                old.name = name
                new_farms += 1
                continue
            if db.query(models.Farm).filter_by(farmer_id=farmer.id, name=name).first():
                continue
            db.add(models.Farm(farmer_id=farmer.id, name=name, district=district,
                               upazila=upazila, area_acres=area, country_code="BD"))
            new_farms += 1
        db.commit()

        # Vehicle for the transporter.
        new_vehicles = 0
        for transporter_email, vtype, capacity, refrig, plate in VEHICLES:
            t = users[transporter_email]
            if db.query(models.Vehicle).filter_by(transporter_id=t.id, plate_number=plate).first():
                continue
            db.add(models.Vehicle(transporter_id=t.id, vehicle_type=vtype,
                                  capacity_kg=capacity, refrigerated=refrig, plate_number=plate))
            new_vehicles += 1
        db.commit()

        # Third-party courier partners (Phase 1, manual). Seed only when
        # the table is empty — fees stay NULL until the admin sets them.
        if not db.query(models.DeliveryPartner).first():
            for name, slug, website in PARTNERS:
                db.add(models.DeliveryPartner(name=name, slug=slug, website=website,
                                              coverage="সারাদেশ", cod_supported=True,
                                              is_active=True))
            db.commit()

        new_products = 0
        for farmer_email, name, bn_name, price, qty, days in PRODUCTS:
            farmer = users[farmer_email]
            if db.query(models.Product).filter_by(farmer_id=farmer.id, name=name).first():
                continue
            # Repair: a row seeded under the old English name gets renamed
            # (and its description re-Bangla'd) instead of duplicated.
            en_name = next((k for k, v in OLD_EN_TO_BN.items() if v == name), None)
            old = (db.query(models.Product).filter_by(farmer_id=farmer.id, name=en_name).first()
                   if en_name else None)
            description = product_description(bn_name, name)
            if old is not None:
                old.name = name
                old.description = description
                # v7.27: the renamed row keeps a farmer-set photo, but an
                # empty one gets the seed photo (same rule as the startup
                # seeder backfill).
                if not (old.image_url or "").strip():
                    old.image_url = PRODUCT_PHOTOS.get(name, "")
                new_products += 1
                continue
            db.add(models.Product(
                farmer_id=farmer.id, name=name, quantity=qty, unit="kg",
                price_per_unit=price, district=farmer.district,
                harvest_date=TODAY, available_until=TODAY + timedelta(days=days),
                description=description, image_url=PRODUCT_PHOTOS.get(name, "")))
            new_products += 1
        db.commit()

        new_demands = 0
        for buyer_email, product_name, qty, target, district, days in DEMANDS:
            buyer = users[buyer_email]
            if db.query(models.Demand).filter_by(buyer_id=buyer.id, product_name=product_name).first():
                continue
            # Repair: rename a demand stored under the old English name.
            en_name = next((k for k, v in OLD_EN_TO_BN.items() if v == product_name), None)
            old = (db.query(models.Demand).filter_by(buyer_id=buyer.id, product_name=en_name).first()
                   if en_name else None)
            if old is not None:
                old.product_name = product_name
                new_demands += 1
                continue
            db.add(models.Demand(
                buyer_id=buyer.id, product_name=product_name, required_quantity=qty,
                unit="kg", target_price=target, district=district,
                required_date=TODAY + timedelta(days=days),
                notes="ভালো মানের পণ্য প্রয়োজন। ডেমো চাহিদা।"))
            new_demands += 1
        db.commit()
        # Repair price-record names too (the insert above only runs when
        # the table is empty, so a re-run would otherwise leave the old
        # English names behind).
        for en_name, bn_name in OLD_EN_TO_BN.items():
            db.query(models.PriceRecord).filter_by(product_name=en_name).update(
                {"product_name": bn_name})
        db.commit()

        # Sample pending offer (buyer -> tomato).
        new_offers = 0
        for buyer_email, farmer_email, product_name, qty, price, message in OFFERS:
            buyer = users[buyer_email]
            farmer = users[farmer_email]
            product = db.query(models.Product).filter_by(farmer_id=farmer.id, name=product_name).first()
            if not product:
                continue
            if db.query(models.Offer).filter_by(buyer_id=buyer.id, product_id=product.id, status="pending").first():
                continue
            db.add(models.Offer(product_id=product.id, buyer_id=buyer.id, farmer_id=farmer.id,
                                quantity=qty, offered_price=price, message=message))
            new_offers += 1
        db.commit()

        # Demo conversations with real messages (ND-4, SQA 5 Dec).
        # Idempotent: an existing thread is reused, and messages are only
        # added when the thread is still empty — so a re-run also heals
        # the hollow buyer ↔ Nasrin thread on an older DB (same listing
        # tuple) by giving it the seeded messages.
        new_conversations = 0
        for buyer_email, farmer_email, product_name, messages in CONVERSATIONS:
            buyer = users[buyer_email]
            farmer = users[farmer_email]
            product = db.query(models.Product).filter_by(farmer_id=farmer.id, name=product_name).first()
            if not product:
                continue
            conv = db.query(models.ChatConversation).filter_by(
                farmer_id=farmer.id, buyer_id=buyer.id,
                listing_id=product.id, offer_id=None).first()
            if conv is None:
                conv = models.ChatConversation(farmer_id=farmer.id, buyer_id=buyer.id,
                                               listing_id=product.id, offer_id=None)
                db.add(conv)
                db.commit()
                db.refresh(conv)
                new_conversations += 1
            if db.query(models.ChatMessage).filter_by(conversation_id=conv.id).count() == 0:
                for sender_email, body in messages:
                    db.add(models.ChatMessage(conversation_id=conv.id,
                                              sender_id=users[sender_email].id, body=body))
                conv.updated_at = datetime.utcnow()
                db.commit()

        new_price_records = 0
        if db.query(models.PriceRecord).count() == 0:
            for farmer_email, name, _bn, price, _qty, _days in PRODUCTS:
                district = users[farmer_email].district
                db.add(models.PriceRecord(
                    product_name=name, district=district,
                    market_name=f"{district} demo market",
                    price_per_unit=price, unit="kg", source=PRICE_SOURCE))
                new_price_records += 1
            db.commit()
        # Sync: a re-run used to leave demo price records at the price
        # they were first seeded with, while the product price had moved
        # on (tomato: record ৳40 vs product ৳38 — SQA D2, 4 Dec). Demo
        # records are re-priced to the current product price on every
        # run. REAL records (source != PRICE_SOURCE) are never touched.
        synced_price_records = 0
        seed_prices = {name: price for _e, name, _b, price, _q, _d in PRODUCTS}
        for rec in db.query(models.PriceRecord).filter_by(source=PRICE_SOURCE).all():
            target = seed_prices.get(rec.product_name)
            if target is not None and float(rec.price_per_unit) != float(target):
                rec.price_per_unit = target
                synced_price_records += 1
        if synced_price_records:
            db.commit()

        # Synthetic WEEKLY price history (2 years) for the forecasters:
        # 5 Bangladeshi hubs x 5 forecast crops x 104 weeks = 2600 rows.
        # Flagged is_synthetic=True / source="synthetic-demo" by the generator.
        hubs = [h for h in (get_hub(h) for h in BD_HUB_IDS) if h is not None]
        rows = synthetic.synthetic_rows(hubs=hubs, years=2, freq="W",
                                        end=TODAY.isoformat(), seed=7)
        history = prices.upsert_prices(db, rows)

        print("Demo data ready.")
        print(f"  users: {len(USERS)} total ({new_users} new)")
        print(f"  countries: {new_countries} new, regions: {new_regions} new")
        print(f"  crops: {new_crops} new")
        print(f"  farms: {new_farms} new, vehicles: {new_vehicles} new, offers: {new_offers} new")
        print(f"  products: {len(PRODUCTS)} total ({new_products} new)")
        print(f"  demands: {len(DEMANDS)} total ({new_demands} new)")
        print(f"  price records: {new_price_records} new (inserted only when table was empty), {synced_price_records} demo prices synced to product prices")
        print(f"  synthetic price history: {history['inserted']} inserted, "
              f"{history['skipped']} skipped ({len(rows)} rows generated)")
        print("  Demo logins (password Demo123! for all):")
        print("    farmer: farmer@farmmarket.demo (Rahim Uddin, Gazipur)")
        print("    buyer:  buyer@farmmarket.demo (Dhaka Fresh Mart, Dhaka)")
        print("    transporter: transporter@farmmarket.demo (Dhaka Cold Chain, Dhaka)")
        print("    admin:  admin@farmmarket.demo")
        print("  All prices are illustrative demo data, not live market rates.")
    finally:
        db.close()


if __name__ == "__main__":
    main()
