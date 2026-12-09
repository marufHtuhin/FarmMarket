import { describe, expect, it } from "vitest";
import { dictionaries } from "./LanguageContext";

describe("i18n dictionaries", () => {
  it("bn and en have identical key sets", () => {
    const bnKeys = Object.keys(dictionaries.bn).sort();
    const enKeys = Object.keys(dictionaries.en).sort();
    expect(bnKeys).toEqual(enKeys);
  });

  it("has the ported legacy keys plus new keys", () => {
    expect(Object.keys(dictionaries.bn).length).toBeGreaterThan(400);
    expect(dictionaries.bn.brandTag).toBe("কৃষকের ন্যায্য বাজার");
    expect(dictionaries.en.brandTag).toBe("Fair market for farmers");
    expect(dictionaries.bn.ti_forecastTitle).toBe("দামের পূর্বাভাস");
    expect(dictionaries.bn.navAssistant).toBe("কৃষি বন্ধু");
  });

  it("has no empty translations", () => {
    for (const [lang, dict] of Object.entries(dictionaries)) {
      for (const [key, value] of Object.entries(dict)) {
        expect(value, `${lang}.${key} must not be empty`).not.toBe("");
      }
    }
  });

  it("noLatestPrices is about MANUAL entries, not hub prices", () => {
    // v7.25 (SQA, 6 Dec): /admin/data-sources showed "এখনো কোনো
    // হাব-ভিত্তিক দাম সংরক্ষিত হয়নি" while /prices listed 25 hub rows.
    // The string belongs to the recently-entered MANUAL prices list —
    // it must say no manual prices were entered yet, never that no hub
    // prices exist.
    expect(dictionaries.bn.noLatestPrices).toContain("ম্যানুয়াল");
    expect(dictionaries.bn.noLatestPrices).not.toContain("হাব-ভিত্তিক");
    expect(dictionaries.en.noLatestPrices.toLowerCase()).toContain("manual");
    expect(dictionaries.en.noLatestPrices.toLowerCase()).not.toContain("hub");
  });

  it("KrishiBondhu loading text is exactly 'Thinking...' in both languages (v7.28)", () => {
    // Maruf, 7 Dec: the chat must show the English word "Thinking..." —
    // no "preparing advice" / "পরামর্শ তৈরি হচ্ছে" text anywhere in
    // the assistant chat (floating panel and full page share this key).
    expect(dictionaries.bn.ti_preparing).toBe("Thinking...");
    expect(dictionaries.en.ti_preparing).toBe("Thinking...");
  });
});
