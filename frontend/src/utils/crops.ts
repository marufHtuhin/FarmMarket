// Local crop photos (v7): photorealistic market-stall photos generated for
// FarmMarket and shipped in frontend/public/images/crops/ — no CDN, no
// Unsplash at runtime. The four wrong v6 photos are fixed here: Rice is
// raw rice in a jute sack (not cooked fried rice), Jute is fibre bundles
// + plants (not woven fabric), Banana is a market-stall bunch (not a
// single peeled banana on a pink studio background).
import { BD_DISTRICTS } from "../data/bd-locations";
// v7.27: the 18 v7.26 catalogue products get real photos too — CC-licensed
// photographs from Wikimedia Commons (see POLISH_NOTES.md for the source
// list), stored locally the same way. EVERY seed product now has a photo,
// so no product card ever falls back to the leaf placeholder.
const CROP_PHOTOS: Array<[RegExp, string]> = [
  [/tomato|টমেটো/, "/images/crops/tomato.jpg"],
  [/potato|আলু/, "/images/crops/potato.jpg"],
  [/onion|পেঁয়াজ|পেঁয়াজ/, "/images/crops/onion.jpg"],
  [/banana|কলা/, "/images/crops/banana.jpg"],
  [/mango|আম/, "/images/crops/mango.jpg"],
  [/rice|চাল|ধান/, "/images/crops/rice.jpg"],
  [/brinjal|begun|eggplant|বেগুন/, "/images/crops/brinjal.jpg"],
  [/chilli|chili|মরিচ/, "/images/crops/chili.jpg"],
  [/cauliflower|ফুলকপি/, "/images/crops/cauliflower.jpg"],
  [/jute|পাট/, "/images/crops/jute.jpg"],
  // v7.27 — the 18 v7.26 products (none of these overlap the ten above).
  [/carrot|গাজর/, "/images/crops/carrot.jpg"],
  [/cucumber|শসা/, "/images/crops/cucumber.jpg"],
  [/bottle.?gourd|লাউ/, "/images/crops/bottle-gourd.jpg"],
  [/papaya|পেঁপে/, "/images/crops/papaya.jpg"],
  [/bitter.?gourd|bitter.?melon|karalla|করলা/, "/images/crops/bitter-gourd.jpg"],
  [/okra|lady.?s.?finger|ঢেঁড়স/, "/images/crops/okra.jpg"],
  [/apple|আপেল/, "/images/crops/apple.jpg"],
  [/grape|আঙুর/, "/images/crops/grapes.jpg"],
  [/orange|কমলা/, "/images/crops/orange.jpg"],
  [/guava|পেয়ারা/, "/images/crops/guava.jpg"],
  [/coconut|নারিকেল/, "/images/crops/coconut.jpg"],
  [/wheat|গম/, "/images/crops/wheat.jpg"],
  [/maize|corn|ভুট্টা/, "/images/crops/maize.jpg"],
  [/lentil|masur|মসুর/, "/images/crops/lentil.jpg"],
  [/mustard|সরিষা/, "/images/crops/mustard.jpg"],
  [/ginger|আদা/, "/images/crops/ginger.jpg"],
  [/garlic|রসুন/, "/images/crops/garlic.jpg"],
  [/turmeric|হলুদ/, "/images/crops/turmeric.jpg"],
];

// Old Unsplash photo IDs from the v6 era (frontend-legacy CROP_PHOTOS).
// Already-seeded rows / saved image_url values that still carry one of
// these URLs resolve to the same crop's local photo instead — so an old
// database never shows a CDN photo (or a broken one) again.
const UNSPLASH_REMAPPED: Record<string, string> = {
  "1592924357228-91a4daadcfea": "/images/crops/tomato.jpg",
  "1518977676601-b53f82aba655": "/images/crops/potato.jpg",
  "1508747703725-719777637510": "/images/crops/onion.jpg",
  "1528825871115-3581a5387919": "/images/crops/banana.jpg",
  "1553279768-865429fa0078": "/images/crops/mango.jpg",
  "1512058564366-18510be2db19": "/images/crops/rice.jpg",
  "1683543122945-513029986574": "/images/crops/brinjal.jpg",
  "1693664132330-d2c836d44378": "/images/crops/chili.jpg",
  "1784043437088-c86a43eb695d": "/images/crops/cauliflower.jpg",
  "1777332546462-1622ade436a6": "/images/crops/jute.jpg",
};

/** Canonical crop names: English (as stored by the old seed) → Bangla
 *  (the display language of the whole UI). Unknown names pass through
 *  unchanged — never invent a Bangla name for a crop we do not know. */
export const NAME_BN: Record<string, string> = {
  tomato: "টমেটো",
  potato: "আলু",
  onion: "পেঁয়াজ",
  rice: "চাল",
  banana: "কলা",
  mango: "আম",
  brinjal: "বেগুন",
  chili: "মরিচ",
  cauliflower: "ফুলকপি",
  jute: "পাট",
  maize: "ভুট্টা",
  // v7.26 — new seed catalogue (see backend/app/seed_products.py)
  carrot: "গাজর",
  cucumber: "শসা",
  bottle_gourd: "লাউ",
  papaya: "পেঁপে",
  bitter_gourd: "করলা",
  okra: "ঢেঁড়স",
  apple: "আপেল",
  grapes: "আঙুর",
  orange: "কমলা",
  guava: "পেয়ারা",
  coconut: "নারিকেল",
  wheat: "গম",
  lentil: "মসুর ডাল",
  mustard: "সরিষা",
  ginger: "আদা",
  garlic: "রসুন",
  turmeric: "হলুদ",
};

/** English crop id for a product name given in either language
 *  ("টমেটো" or "tomato" → "tomato"), or null when the crop is unknown.
 *  Used to query hub prices, which are keyed by the English id. */
export function cropId(name: string | null | undefined): string | null {
  const raw = String(name || "").trim();
  if (!raw) return null;
  const x = raw.toLowerCase();
  for (const [en, bn] of Object.entries(NAME_BN)) {
    if (x === en || x === bn.toLowerCase()) return en;
  }
  return null;
}

/** Primary product name in the UI language: Bangla in bn mode
 *  (Bangla is the primary name everywhere), English in en mode — the
 *  100%-Bangla / fully-English rule applies to product names too.
 *  Works for both old rows (English `name`) and new rows (Bangla `name`):
 *  the canonical name is returned either way. */
export function displayName(name: string | null | undefined, lang: "bn" | "en" = "bn"): string {
  const raw = String(name || "").trim();
  if (!raw) return raw;
  const x = raw.toLowerCase();
  for (const [en, bn] of Object.entries(NAME_BN)) {
    if (x.includes(en) || x.includes(bn)) return lang === "en" ? prettyEnName(en) : bn;
  }
  return lang === "en" ? raw.replace(/_/g, " ") : raw;
}

/** Stored crop ids use underscores (bottle_gourd) — display them as
 *  proper English words (Bottle Gourd), never the raw id (SQA 9 Dec). */
export function prettyEnName(en: string): string {
  return en.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

/** English name for the small secondary line (detail page only), or null
 *  when the stored name has no known English form. */
export function englishName(name: string | null | undefined): string | null {
  const raw = String(name || "").trim();
  if (!raw) return null;
  const x = raw.toLowerCase();
  for (const [en, bn] of Object.entries(NAME_BN)) {
    if (x.includes(en)) return prettyEnName(en);
    if (x.includes(bn)) return prettyEnName(en);
  }
  return null;
}

/** Seed districts in Bangla for display (filter values stay English so
 *  matching is unaffected). Unknown districts pass through unchanged —
 *  a district name is a proper noun, never invented. */
const DISTRICT_BN: Record<string, string> = {
  dhaka: "ঢাকা",
  gazipur: "গাজীপুর",
  bogura: "বগুড়া",
  chattogram: "চট্টগ্রাম",
  rajshahi: "রাজশাহী",
  khulna: "খুলনা",
  sylhet: "সিলেট",
  cumilla: "কুমিল্লা",
};

export function districtName(district: string | null | undefined, lang: "bn" | "en" = "bn"): string {
  const raw = String(district || "").trim();
  if (!raw) return raw;
  const key = raw.toLowerCase();
  if (lang === "en") {
    // Stored districts are English; a Bangla-stored one maps back.
    for (const [en, bn] of Object.entries(DISTRICT_BN)) {
      if (key === bn) return en.charAt(0).toUpperCase() + en.slice(1);
    }
    const byBn = BD_DISTRICTS.find((d) => d.bn === raw);
    if (byBn) return byBn.en;
    return raw;
  }
  // Seed districts keep their established spellings (see tests); any
  // other of the 64 districts maps through the full list. Unknown
  // districts pass through unchanged — a proper noun, never invented.
  if (DISTRICT_BN[key]) return DISTRICT_BN[key];
  const byEn = BD_DISTRICTS.find((d) => d.en.toLowerCase() === key);
  return byEn ? byEn.bn : raw;
}

/** Upazila name in the UI language, from the full 64-district list
 *  (494 upazilas, frontend/src/data/bd-locations.ts). ND-2 (SQA, 5 Dec):
 *  Farms rendered "Gazipur Sadar" / "Kapasia" raw because only the
 *  district went through districtName(). Unknown upazilas pass through
 *  unchanged — a proper noun, never invented. */
export function upazilaName(upazila: string | null | undefined, lang: "bn" | "en" = "bn"): string {
  const raw = String(upazila || "").trim();
  if (!raw) return raw;
  const key = raw.toLowerCase();
  for (const d of BD_DISTRICTS) {
    for (const u of d.upazilas) {
      if (lang === "bn" && u.en.toLowerCase() === key) return u.bn;
      if (lang === "en" && u.bn === raw) return u.en;
    }
  }
  return raw;
}

/** Farm card title in the UI language. ND-2 (SQA, 5 Dec — v7.19): the
 *  stored demo farm names bake a Latin location suffix into the name
 *  itself ("Uddin Farm — Gazipur Sadar"), so the title rendered Latin
 *  even after the location line went Bangla. The farm name stays as
 *  stored; only a trailing " — <raw district/upazila>" that matches the
 *  farm's own fields is swapped for the translated location
 *  ("Uddin Farm — গাজীপুর সদর"). Names already carrying the Bangla
 *  suffix (new seeds) and names with no location suffix pass through
 *  unchanged. This fixes already-stored rows on existing DBs without
 *  touching the data. */
export function farmDisplayName(
  f: { name: string; district?: string | null; upazila?: string | null },
  lang: "bn" | "en" = "bn"
): string {
  const loc = f.upazila
    ? upazilaName(f.upazila, lang)
    : f.district
      ? districtName(f.district, lang)
      : "";
  if (!loc) return f.name;
  if (f.name.endsWith(` — ${loc}`)) return f.name;
  for (const raw of [f.upazila, f.district]) {
    if (raw && f.name.endsWith(` — ${raw}`)) {
      return `${f.name.slice(0, -(` — ${raw}`).length)} — ${loc}`;
    }
  }
  return f.name;
}

export const HERO_PHOTO = "/images/hero-bazar.jpg";

/** Local photo for a crop name (English or Bangla), or null when unknown. */
export function productPhoto(name: string | null | undefined): string | null {
  const x = String(name || "").toLowerCase();
  const f = CROP_PHOTOS.find(([re]) => re.test(x));
  return f ? f[1] : null;
}

/**
 * Resolve the image to show for a product. Priority:
 * 1. a local image_url / attached image (starts with "/") — as-is;
 * 2. a known old Unsplash URL — remapped to the same crop's local photo;
 * 3. the crop's local photo by name.
 * Any other remote URL is ignored: product/category images never depend
 * on a CDN at runtime. Returns null only when the crop is unknown.
 */
export function resolveProductImage(p: {
  image_url?: string | null;
  images?: Array<{ url: string }> | null;
  name: string;
}): string | null {
  const local = (u?: string | null) => (u && u.startsWith("/") ? u : null);
  const remapped = (u?: string | null) => {
    if (!u) return null;
    for (const [id, path] of Object.entries(UNSPLASH_REMAPPED)) {
      if (u.includes(id)) return path;
    }
    return null;
  };
  return (
    local(p.image_url) ||
    remapped(p.image_url) ||
    local(p.images?.[0]?.url) ||
    remapped(p.images?.[0]?.url) ||
    productPhoto(p.name)
  );
}

export function productEmoji(name: string | null | undefined): string {
  const x = String(name || "").toLowerCase();
  if (/tomato|টমেটো/.test(x)) return "🍅";
  if (/potato|আলু/.test(x)) return "🥔";
  if (/rice|চাল|ধান/.test(x)) return "🌾";
  if (/mango|আম/.test(x)) return "🥭";
  if (/banana|কলা/.test(x)) return "🍌";
  if (/onion|পেঁয়াজ|পেঁয়াজ/.test(x)) return "🧅";
  if (/chilli|chili|মরিচ/.test(x)) return "🌶️";
  if (/fish|মাছ/.test(x)) return "🐟";
  if (/brinjal|begun|eggplant|বেগুন/.test(x)) return "🍆";
  if (/apple|আপেল/.test(x)) return "🍎";
  if (/grape|আঙুর/.test(x)) return "🍇";
  if (/orange|কমলা/.test(x)) return "🍊";
  if (/guava|পেয়ারা/.test(x)) return "🍐";
  if (/carrot|গাজর/.test(x)) return "🥕";
  if (/coconut|নারিকেল/.test(x)) return "🥥";
  return "🥬";
}

export type CropCategory = "all" | "veg" | "fruit" | "grain" | "other";

export function cropCat(name: string | null | undefined): Exclude<CropCategory, "all"> {
  const x = String(name || "").toLowerCase();
  // v7.26: the new seed fruits/spices/grains land in their own buckets —
  // "আম" must not swallow "কমলা" (it does not: "কমলা" has no "আম"), and
  // "ডাল" must not fall through to veg. Order matters: fruit first,
  // then grain, then other; everything else is a vegetable.
  if (/banana|কলা|mango|আম|apple|আপেল|grape|আঙুর|orange|কমলা|guava|পেয়ারা|coconut|নারিকেল|fruit|ফল/.test(x)) return "fruit";
  if (/rice|চাল|ধান|wheat|গম|maize|ভুট্টা|dal|ডাল|lentil|mustard|সরিষা|grain|শস্য/.test(x)) return "grain";
  if (/jute|পাট|ginger|আদা|garlic|রসুন|turmeric|হলুদ/.test(x)) return "other";
  return "veg";
}

export const CATEGORIES: Array<{ key: CropCategory; labelKey: string }> = [
  { key: "all", labelKey: "catAll" },
  { key: "veg", labelKey: "catVeg" },
  { key: "fruit", labelKey: "catFruit" },
  { key: "grain", labelKey: "catGrain" },
  { key: "other", labelKey: "catOther" },
];

/** v7.29: built-in category name -> base bucket key. The four seeded
 *  rows (সবজি/ফল/শস্য/অন্যান্য) map to the buckets cropCat() produces;
 *  an admin-created category (e.g. মসলা) has NO bucket — it matches
 *  only by id, never forced into veg/fruit/grain/other. */
export const CATEGORY_BUCKETS: Record<string, Exclude<CropCategory, "all">> = {
  "সবজি": "veg",
  "ফল": "fruit",
  "শস্য": "grain",
  "অন্যান্য": "other",
};

/** URL filter value for a live category: the four built-ins keep their
 *  short key (?category=veg, as before); a new category uses cat-<id>. */
export function categoryFilterValue(c: { id: number; name: string }): string {
  return CATEGORY_BUCKETS[c.name] ?? `cat-${c.id}`;
}

/** The base bucket a product belongs to, or null when it sits under an
 *  admin-created category (matched by id only) — null is never a bucket.
 *  Legacy rows with no category at all fall back to cropCat(name). */
export function productBucket(p: {
  category_id?: number | null;
  category_name?: string | null;
  name: string;
}): Exclude<CropCategory, "all"> | null {
  if (p.category_name) return CATEGORY_BUCKETS[p.category_name] ?? null;
  return cropCat(p.name);
}

/** Does this product belong to the given filter value — a base bucket
 *  key ("veg") or a live category ("cat-<id>")? */
export function productInCategory(
  p: { category_id?: number | null; category_name?: string | null; name: string },
  cat: string
): boolean {
  if (cat.startsWith("cat-")) return p.category_id === Number(cat.slice(4));
  return productBucket(p) === cat;
}

export interface FilterableProduct {
  id: number;
  name: string;
  district?: string | null;
  price_per_unit: number;
  created_at?: string | null;
  /** v7.29: live category (GET /products carries both). Absent on
      legacy rows — the name-based bucket applies instead. */
  category_id?: number | null;
  category_name?: string | null;
}

export interface ProductFilter {
  search?: string;
  district?: string;
  /** v7.29: a base bucket key ("veg"...) or a live category ("cat-<id>"). */
  category?: string;
  sort?: "newest" | "price-asc" | "price-desc";
}

/** Pure, unit-testable marketplace filtering + sorting. Search matches the
 *  stored name AND the Bangla display name AND the English name, so
 *  "rice", "চাল" and "ধান" all find the same listing. */
export function filterProducts<T extends FilterableProduct>(products: T[], f: ProductFilter): T[] {
  const q = (f.search || "").trim().toLowerCase();
  const d = (f.district || "").trim().toLowerCase();
  const cat = f.category || "all";
  const out = products.filter((p) => {
    if (
      q &&
      !p.name.toLowerCase().includes(q) &&
      !displayName(p.name).toLowerCase().includes(q) &&
      !(englishName(p.name) || "").toLowerCase().includes(q)
    )
      return false;
    if (d && !(p.district || "").toLowerCase().includes(d)) return false;
    if (cat !== "all" && !productInCategory(p, cat)) return false;
    return true;
  });
  const sort = f.sort || "newest";
  // D2: every sort is total — price and sold_count ties break on id, so
  // the list order can never reshuffle between renders or refetches.
  if (sort === "price-asc") out.sort((a, b) => a.price_per_unit - b.price_per_unit || b.id - a.id);
  else if (sort === "price-desc") out.sort((a, b) => b.price_per_unit - a.price_per_unit || b.id - a.id);
  else
    out.sort((a, b) => {
      const da = a.created_at ? new Date(a.created_at).getTime() : 0;
      const db = b.created_at ? new Date(b.created_at).getTime() : 0;
      return db - da || b.id - a.id;
    });
  return out;
}

export function paginate<T>(items: T[], page: number, pageSize: number): { pageItems: T[]; totalPages: number } {
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  return {
    pageItems: items.slice((safePage - 1) * pageSize, safePage * pageSize),
    totalPages,
  };
}
