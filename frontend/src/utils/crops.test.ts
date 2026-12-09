import { describe, expect, it } from "vitest";
import { cropCat, cropId, displayName, districtName, englishName, filterProducts, paginate, productPhoto, resolveProductImage } from "../utils/crops";

const PRODUCTS = [
  { id: 1, name: "Tomato", district: "Dhaka", price_per_unit: 38, created_at: "2026-11-10T00:00:00Z" },
  { id: 2, name: "Potato", district: "Rajshahi", price_per_unit: 28, created_at: "2026-11-12T00:00:00Z" },
  { id: 3, name: "Mango", district: "Rajshahi", price_per_unit: 120, created_at: "2026-11-11T00:00:00Z" },
  { id: 4, name: "Rice", district: "Sylhet", price_per_unit: 65, created_at: "2026-11-09T00:00:00Z" },
];

describe("cropCat", () => {
  it("classifies fruit, grain and vegetables", () => {
    expect(cropCat("Mango")).toBe("fruit");
    expect(cropCat("Banana")).toBe("fruit");
    expect(cropCat("Rice")).toBe("grain");
    expect(cropCat("Tomato")).toBe("veg");
    expect(cropCat("Jute")).toBe("other");
  });
});

describe("cropId (v7.16 SQA N7)", () => {
  it("maps a crop name in either language to its English id", () => {
    expect(cropId("টমেটো")).toBe("tomato");
    expect(cropId("Tomato")).toBe("tomato");
    expect(cropId("ভুট্টা")).toBe("maize");
    expect(cropId("Maize")).toBe("maize");
  });

  it("returns null for unknown crops instead of inventing an id", () => {
    expect(cropId("Dragonfruit")).toBeNull();
    expect(cropId("")).toBeNull();
    expect(cropId(null)).toBeNull();
  });
});

describe("productPhoto", () => {
  it("returns a LOCAL photo for known crops and null otherwise", () => {
    expect(productPhoto("Tomato")).toBe("/images/crops/tomato.jpg");
    expect(productPhoto("Brinjal")).toBe("/images/crops/brinjal.jpg");
    // The three wrong v6 photos, fixed in v7.
    expect(productPhoto("Rice")).toBe("/images/crops/rice.jpg");
    expect(productPhoto("Jute")).toBe("/images/crops/jute.jpg");
    expect(productPhoto("Banana")).toBe("/images/crops/banana.jpg");
    expect(productPhoto("Dragonfruit")).toBeNull();
  });

  it("never returns a remote/CDN URL", () => {
    for (const name of ["Tomato", "Potato", "Onion", "Rice", "Banana", "Mango", "Brinjal", "Chili", "Cauliflower", "Jute"]) {
      const url = productPhoto(name);
      expect(url).not.toBeNull();
      expect(url).not.toMatch(/^https?:\/\//);
    }
  });

  it("v7.27: every one of the 28 seed products has a real local photo — no leaf placeholder", () => {
    // The 18 v7.26 products (Bangla stored name + English id both resolve).
    const pairs: Array<[string, string, string]> = [
      ["গাজর", "Carrot", "carrot.jpg"],
      ["শসা", "Cucumber", "cucumber.jpg"],
      ["লাউ", "Bottle Gourd", "bottle-gourd.jpg"],
      ["পেঁপে", "Papaya", "papaya.jpg"],
      ["করলা", "Bitter Gourd", "bitter-gourd.jpg"],
      ["ঢেঁড়স", "Okra", "okra.jpg"],
      ["আপেল", "Apple", "apple.jpg"],
      ["আঙুর", "Grapes", "grapes.jpg"],
      ["কমলা", "Orange", "orange.jpg"],
      ["পেয়ারা", "Guava", "guava.jpg"],
      ["নারিকেল", "Coconut", "coconut.jpg"],
      ["গম", "Wheat", "wheat.jpg"],
      ["ভুট্টা", "Maize", "maize.jpg"],
      ["মসুর ডাল", "Lentil", "lentil.jpg"],
      ["সরিষা", "Mustard", "mustard.jpg"],
      ["আদা", "Ginger", "ginger.jpg"],
      ["রসুন", "Garlic", "garlic.jpg"],
      ["হলুদ", "Turmeric", "turmeric.jpg"],
    ];
    for (const [bn, en, file] of pairs) {
      expect(productPhoto(bn)).toBe(`/images/crops/${file}`);
      expect(productPhoto(en)).toBe(`/images/crops/${file}`);
    }
    // And the 10 originals still resolve (regression guard).
    for (const [name, file] of [
      ["টমেটো", "tomato.jpg"], ["আলু", "potato.jpg"], ["পেঁয়াজ", "onion.jpg"],
      ["চাল", "rice.jpg"], ["কলা", "banana.jpg"], ["আম", "mango.jpg"],
      ["বেগুন", "brinjal.jpg"], ["মরিচ", "chili.jpg"], ["ফুলকপি", "cauliflower.jpg"],
      ["পাট", "jute.jpg"],
    ] as Array<[string, string]>) {
      expect(productPhoto(name)).toBe(`/images/crops/${file}`);
    }
  });
});

describe("displayName / englishName", () => {
  it("shows Bangla as the primary name for old English rows and new Bangla rows alike", () => {
    expect(displayName("Rice")).toBe("চাল");
    expect(displayName("চাল")).toBe("চাল");
    expect(displayName("Tomato")).toBe("টমেটো");
    expect(displayName("টমেটো")).toBe("টমেটো");
    expect(displayName("Jute")).toBe("পাট");
  });

  it("shows English in en mode — the 100% Bangla / fully English rule applies to names too", () => {
    expect(displayName("Rice", "en")).toBe("Rice");
    expect(displayName("চাল", "en")).toBe("Rice");
    expect(displayName("Tomato", "en")).toBe("Tomato");
    expect(displayName("Dragonfruit", "en")).toBe("Dragonfruit");
  });

  it("keeps the English name as secondary text", () => {
    expect(englishName("Rice")).toBe("Rice");
    expect(englishName("চাল")).toBe("Rice");
    expect(englishName("Dragonfruit")).toBeNull();
  });

  it("passes unknown names through unchanged", () => {
    expect(displayName("Dragonfruit")).toBe("Dragonfruit");
  });
});

describe("districtName", () => {
  it("shows seed districts in Bangla and passes others through", () => {
    expect(districtName("Dhaka")).toBe("ঢাকা");
    expect(districtName("Gazipur")).toBe("গাজীপুর");
    expect(districtName("Chattogram")).toBe("চট্টগ্রাম");
    expect(districtName("Unknown District")).toBe("Unknown District");
  });

  it("maps non-seed districts through the full 64-district list (v7.16 D7)", () => {
    expect(districtName("Barishal")).toBe("বরিশাল");
    expect(districtName("Mymensingh")).toBe("ময়মনসিংহ");
    expect(districtName("Rangpur")).toBe("রংপুর");
    expect(districtName("বরিশাল", "en")).toBe("Barishal");
  });

  it("shows English in en mode, mapping a Bangla-stored district back", () => {
    expect(districtName("Dhaka", "en")).toBe("Dhaka");
    expect(districtName("ঢাকা", "en")).toBe("Dhaka");
    expect(districtName("গাজীপুর", "en")).toBe("Gazipur");
  });
});

describe("resolveProductImage", () => {
  it("remaps a known old Unsplash URL to the same crop's local photo", () => {
    expect(
      resolveProductImage({ image_url: "https://images.unsplash.com/photo-1512058564366-18510be2db19?auto=format&fit=crop&w=800&q=70", name: "Rice" })
    ).toBe("/images/crops/rice.jpg");
    expect(
      resolveProductImage({ image_url: "https://images.unsplash.com/photo-1777332546462-1622ade436a6?auto=format&fit=crop&w=800&q=70", name: "Jute" })
    ).toBe("/images/crops/jute.jpg");
  });

  it("ignores any other remote URL and falls back to the local crop photo", () => {
    expect(resolveProductImage({ image_url: "https://example.com/banana.png", name: "Banana" })).toBe(
      "/images/crops/banana.jpg"
    );
  });

  it("keeps a local image_url as-is", () => {
    expect(resolveProductImage({ image_url: "/uploads/x.jpg", name: "Tomato" })).toBe("/uploads/x.jpg");
  });
});

describe("filterProducts", () => {
  it("filters by search text (case-insensitive)", () => {
    expect(filterProducts(PRODUCTS, { search: "tom" })).toHaveLength(1);
    expect(filterProducts(PRODUCTS, { search: "TOMATO" })[0].id).toBe(1);
  });

  it("finds a listing by its Bangla name too", () => {
    expect(filterProducts(PRODUCTS, { search: "চাল" }).map((p) => p.id)).toEqual([4]);
    expect(filterProducts(PRODUCTS, { search: "টমেটো" }).map((p) => p.id)).toEqual([1]);
  });

  it("filters by district and category together", () => {
    const out = filterProducts(PRODUCTS, { district: "rajshahi", category: "fruit" });
    expect(out.map((p) => p.id)).toEqual([3]);
  });

  it("sorts by price ascending and descending", () => {
    expect(filterProducts(PRODUCTS, { sort: "price-asc" }).map((p) => p.id)).toEqual([2, 1, 4, 3]);
    expect(filterProducts(PRODUCTS, { sort: "price-desc" }).map((p) => p.id)).toEqual([3, 4, 1, 2]);
  });

  it("sorts newest first by default", () => {
    expect(filterProducts(PRODUCTS, {}).map((p) => p.id)).toEqual([2, 3, 1, 4]);
  });
});

describe("paginate", () => {
  it("slices pages and clamps out-of-range pages", () => {
    const { pageItems, totalPages } = paginate(PRODUCTS, 2, 3);
    expect(totalPages).toBe(2);
    expect(pageItems).toHaveLength(1);
    expect(paginate(PRODUCTS, 99, 3).pageItems).toHaveLength(1);
  });
});
