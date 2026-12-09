/** Shared price-label helpers (moved out of Prices.tsx so the dashboard and
 *  product detail can translate the same raw API values the same way).
 *  t() returns the key itself when a translation is missing — fall back to
 *  the raw API value instead of showing "prc_…" on screen. */

import { districtName } from "./crops";

export type TFn = (key: string, vars?: Record<string, string | number>) => string;

export function translateOrFallback(t: TFn, key: string, fallback: string): string {
  const v = t(key);
  return v === key ? fallback : v;
}

/** Hub id ("dhaka") → Bangla label. Unknown hubs display as-is. */
export function hubLabel(t: TFn, id: string, name: string): string {
  return translateOrFallback(t, `prc_hub_${id.toLowerCase()}`, name || id);
}

/** Crop id ("tomato") → Bangla label. Unknown crops display as-is. */
export function cropLabel(t: TFn, id: string, name: string): string {
  return translateOrFallback(t, `prc_crop_${id.toLowerCase()}`, name || id);
}

export function countryLabel(t: TFn, country: string): string {
  return country === "Bangladesh"
    ? translateOrFallback(t, "prc_country_bangladesh", country)
    : country;
}

/** Raw source tokens from the API ("manual", "synthetic", …) → Bangla.
 *  Unknown sources render as-is: they are provenance, not UI copy. */
export function sourceLabel(t: TFn, source: string | null | undefined): string {
  const s = (source || "").trim();
  if (!s) return "";
  const lower = s.toLowerCase();
  if (lower.includes("synthetic") || lower.includes("demo")) return t("priceDemo");
  if (lower === "manual") return t("prc_sourceManual");
  return s;
}

/** Source text for a price row that already shows a demo/real badge.
 *  N4 (SQA, 4 Dec): the demo badge already says "ডেমো", so a demo source
 *  text next to it repeats the word ("ডেমো ডেমো") — omit it; the badge
 *  carries the demo status. A real label with a demo source is
 *  inconsistent data, so the text is kept (honest, not hidden). */
export function sourceText(t: TFn, source: string | null | undefined, label: string | undefined): string | null {
  const s = sourceLabel(t, source);
  if (!s) return null;
  if (s === t("priceDemo") && label !== "real") return null;
  return s;
}

/** Seed market names are "{District} demo market" (e.g. "Khulna demo
 *  market"). In Bangla mode that renders as "খুলনা ডেমো বাজার" — never the
 *  raw English. Any other market name renders as-is with the district
 *  translated; a missing market name is just the translated district. */
export function marketNameLabel(
  t: TFn,
  lang: "bn" | "en",
  marketName: string | null | undefined,
  district: string
): string {
  const d = districtName(district, lang);
  const m = (marketName || "").trim();
  if (!m || m === district) return d;
  if (m.toLowerCase() === `${district.toLowerCase()} demo market`) {
    return `${d} ${t("demoMarket")}`;
  }
  return `${m} · ${d}`;
}
