import { describe, expect, it } from "vitest";
import { conditionCardClass, conditionGlyph, conditionLabelKey, conditionPillClass, moonPhase, tempColorClass } from "./weather";

describe("conditionLabelKey", () => {
  it("maps every backend condition slug to an i18n key", () => {
    expect(conditionLabelKey("clear")).toBe("wxClear");
    expect(conditionLabelKey("partly_cloudy")).toBe("wxPartlyCloudy");
    expect(conditionLabelKey("overcast")).toBe("wxOvercast");
    expect(conditionLabelKey("fog")).toBe("wxFog");
    expect(conditionLabelKey("drizzle")).toBe("wxDrizzle");
    expect(conditionLabelKey("rain")).toBe("wxRainCond");
    expect(conditionLabelKey("snow")).toBe("wxSnow");
    expect(conditionLabelKey("thunderstorm")).toBe("wxThunder");
  });

  it("falls back to wxUnknown for missing or unrecognised slugs", () => {
    expect(conditionLabelKey(null)).toBe("wxUnknown");
    expect(conditionLabelKey(undefined)).toBe("wxUnknown");
    expect(conditionLabelKey("")).toBe("wxUnknown");
    expect(conditionLabelKey("hailstorm")).toBe("wxUnknown");
  });
});

describe("conditionGlyph", () => {
  it("returns a glyph per condition and ❓ for unknown", () => {
    expect(conditionGlyph("clear")).toBe("☀️");
    expect(conditionGlyph("rain")).toBe("🌧️");
    expect(conditionGlyph(null)).toBe("❓");
    expect(conditionGlyph("nope")).toBe("❓");
  });
});

describe("conditionCardClass (v7.28 — colourful weather)", () => {
  it("sunny days get a warm amber gradient", () => {
    const cls = conditionCardClass("clear");
    expect(cls).toContain("from-amber-100");
    expect(cls).toContain("bg-gradient-to-br");
  });

  it("rain / drizzle / thunderstorm share the blue gradient", () => {
    for (const c of ["rain", "drizzle", "thunderstorm"]) {
      expect(conditionCardClass(c)).toContain("from-sky-100");
      expect(conditionCardClass(c)).toContain("via-blue-100");
    }
  });

  it("cloud / fog get the grey-blue gradient, not the sunny one", () => {
    for (const c of ["overcast", "fog"]) {
      expect(conditionCardClass(c)).toContain("from-slate-100");
      expect(conditionCardClass(c)).not.toContain("from-amber-100");
    }
  });

  it("partly cloudy mixes sky and amber", () => {
    expect(conditionCardClass("partly_cloudy")).toContain("from-sky-100");
    expect(conditionCardClass("partly_cloudy")).toContain("via-amber-50");
  });

  it("unknown conditions fall back to the neutral mint gradient", () => {
    expect(conditionCardClass("hail")).toContain("from-mint");
    expect(conditionCardClass(null)).toContain("from-mint");
  });
});

describe("tempColorClass (v7.28)", () => {
  it("hot (>=30) reads orange", () => {
    expect(tempColorClass(32)).toContain("text-ghorange");
    expect(tempColorClass(30)).toContain("text-ghorange");
  });

  it("mild (20-29) reads leaf green", () => {
    expect(tempColorClass(25)).toContain("text-leaf");
    expect(tempColorClass(20)).toContain("text-leaf");
  });

  it("cool (<20) reads sky blue", () => {
    expect(tempColorClass(18)).toContain("text-sky-600");
  });

  it("null keeps the default ink", () => {
    expect(tempColorClass(null)).toContain("text-forest");
    expect(tempColorClass(undefined)).toContain("text-forest");
  });
});

describe("conditionGlyph night awareness (v7.28)", () => {
  it("clear sky at night (Dhaka 23:15 = 17:15 UTC) reads as the moon", () => {
    expect(conditionGlyph("clear", "2026-12-07T17:15:00+00:00")).toBe("🌙");
  });

  it("clear sky in the daytime reads as the sun", () => {
    expect(conditionGlyph("clear", "2026-12-07T05:15:00+00:00")).toBe("☀️");
  });

  it("non-clear conditions ignore the time", () => {
    expect(conditionGlyph("rain", "2026-12-07T17:15:00+00:00")).toBe("🌧️");
  });

  it("no time keeps the day glyph", () => {
    expect(conditionGlyph("clear")).toBe("☀️");
  });
});

describe("conditionPillClass (v7.28)", () => {
  it("clear pills are amber-tinted, rain pills sky-tinted", () => {
    expect(conditionPillClass("clear")).toContain("bg-amber-50");
    expect(conditionPillClass("rain")).toContain("bg-sky-100");
    expect(conditionPillClass("overcast")).toContain("bg-slate-100");
  });

  it("unknown conditions fall back to plain white", () => {
    expect(conditionPillClass("hail")).toContain("bg-white");
    expect(conditionPillClass(null)).toContain("bg-white");
  });
});

describe("moonPhase (v7.28)", () => {
  it("the known new moon of 2000-01-06 18:14 UTC reads as new", () => {
    const p = moonPhase(new Date("2000-01-06T18:14:00Z"));
    expect(p.index).toBe(0);
    expect(p.glyph).toBe("🌑");
    expect(p.illuminationPct).toBeLessThan(5);
    expect(p.labelKey).toBe("wxMoonNew");
  });

  it("the full moon of 2026-11-24 reads as full", () => {
    const p = moonPhase(new Date("2026-11-24T12:00:00Z"));
    expect(p.index).toBe(4);
    expect(p.glyph).toBe("🌕");
    expect(p.illuminationPct).toBeGreaterThan(95);
    expect(p.labelKey).toBe("wxMoonFull");
  });

  it("the full moon of 2026-12-24 reads as full", () => {
    const p = moonPhase(new Date("2026-12-24T12:00:00Z"));
    expect(p.index).toBe(4);
    expect(p.illuminationPct).toBeGreaterThan(95);
  });

  it("2026-12-04 (past last quarter, before the Dec 9 new moon) reads as waning crescent", () => {
    const p = moonPhase(new Date("2026-12-04T12:00:00Z"));
    expect(p.index).toBe(7);
    expect(p.labelKey).toBe("wxMoonWaningCrescent");
  });

  it("2026-12-17 reads as first quarter", () => {
    const p = moonPhase(new Date("2026-12-17T12:00:00Z"));
    expect(p.index).toBe(2);
    expect(p.labelKey).toBe("wxMoonFirstQuarter");
  });
});
