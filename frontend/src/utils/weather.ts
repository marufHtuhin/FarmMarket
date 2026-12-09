// Condition slugs come from the backend (WMO weather codes mapped in
// backend/app/services/datasources/openmeteo.py). This maps each slug to
// its i18n dictionary key so the label renders in Bangla or English.

const CONDITION_KEYS: Record<string, string> = {
  clear: "wxClear",
  partly_cloudy: "wxPartlyCloudy",
  overcast: "wxOvercast",
  fog: "wxFog",
  drizzle: "wxDrizzle",
  rain: "wxRainCond",
  snow: "wxSnow",
  thunderstorm: "wxThunder",
};

export function conditionLabelKey(condition: string | null | undefined): string {
  if (!condition) return "wxUnknown";
  return CONDITION_KEYS[condition] ?? "wxUnknown";
}

// Small emoji glyph per condition — a quick visual cue for farmers scanning
// the day list. Text labels always accompany the glyph (never glyph-only).
const CONDITION_GLYPHS: Record<string, string> = {
  clear: "☀️",
  partly_cloudy: "⛅",
  overcast: "☁️",
  fog: "🌫️",
  drizzle: "🌦️",
  rain: "🌧️",
  snow: "❄️",
  thunderstorm: "⛈️",
};

/** Glyph for a condition. `time` is the observation's UTC ISO string
 *  (as the API returns it): a clear sky reads as the moon at night —
 *  all eight hubs are in Bangladesh (UTC+6), so the hub hour is the UTC
 *  hour + 6. Without a time the day glyph is used (day lists pass none). */
export function conditionGlyph(condition: string | null | undefined, time?: string | null): string {
  if (!condition) return "❓";
  if (condition === "clear" && time) {
    const dt = new Date(time);
    if (!Number.isNaN(dt.getTime())) {
      const hubHour = (dt.getUTCHours() + 6) % 24;
      if (hubHour < 6 || hubHour >= 18) return "🌙";
    }
  }
  return CONDITION_GLYPHS[condition] ?? "❓";
}

// v7.28 (division pill row): soft condition tint for an UNSELECTED pill
// — the same condition colours as the current-conditions card, but pale
// enough to stay a pill background. Selected pills stay orange.
export function conditionPillClass(condition: string | null | undefined): string {
  switch (condition) {
    case "clear":
      return "bg-amber-50 dark:bg-amber-900/30";
    case "partly_cloudy":
      return "bg-sky-50 dark:bg-sky-900/30";
    case "overcast":
    case "fog":
      return "bg-slate-100 dark:bg-slate-800/60";
    case "drizzle":
    case "rain":
    case "thunderstorm":
      return "bg-sky-100 dark:bg-sky-900/40";
    case "snow":
      return "bg-sky-50 dark:bg-sky-900/30";
    default:
      return "bg-white dark:bg-nightcard";
  }
}

/** Moon phase from the date — deterministic astronomy, no API. The
 *  synodic month is 29.530588853 days from the known new moon of
 *  2000-01-06 18:14 UTC (JD 2451550.1); the phase index splits the month
 *  into 8 named phases and the illumination follows the phase angle.
 *  Accurate to ~half a day — the same precision weather widgets use —
 *  so the phase name + glyph shown for "today" is the real one. The
 *  caller must still only show it for a real date, never a placeholder.
 *  Returns the phase index (0 new … 4 full … 7 waning crescent), the
 *  glyph, the illumination percent (0–100) and the i18n key for the
 *  phase name. */
const MOON_GLYPHS = ["🌑", "🌒", "🌓", "🌔", "🌕", "🌖", "🌗", "🌘"];
const MOON_KEYS = [
  "wxMoonNew",
  "wxMoonWaxingCrescent",
  "wxMoonFirstQuarter",
  "wxMoonWaxingGibbous",
  "wxMoonFull",
  "wxMoonWaningGibbous",
  "wxMoonLastQuarter",
  "wxMoonWaningCrescent",
];

export function moonPhase(date: Date): {
  index: number;
  glyph: string;
  illuminationPct: number;
  labelKey: string;
} {
  const SYNODIC_DAYS = 29.530588853;
  const NEW_MOON_JD = 2451550.1; // 2000-01-06 18:14 UTC
  const jd = date.getTime() / 86400000 + 2440587.5;
  const age = (((jd - NEW_MOON_JD) % SYNODIC_DAYS) + SYNODIC_DAYS) % SYNODIC_DAYS;
  // +0.5 centres each bucket on its quarter point (new/full/quarters are
  // the middle of their phase, not the start) — the standard 8-phase split.
  const index = Math.floor((age / SYNODIC_DAYS) * 8 + 0.5) % 8;
  const illuminationPct = Math.round(((1 - Math.cos((2 * Math.PI * age) / SYNODIC_DAYS)) / 2) * 100);
  return { index, glyph: MOON_GLYPHS[index], illuminationPct, labelKey: MOON_KEYS[index] };
}

// v7.28 (Maruf, 7 Dec — "ektu colorful"): the current-conditions card
// wears a soft gradient matched to the weather — warm amber for sun,
// blue for rain/storms, grey-blue for cloud/fog, pale sky for snow.
// Light tints in light mode (dark text stays readable), deep tints in
// dark mode. All class names are complete literals so Tailwind JIT
// picks them up — never build them by interpolation.
export function conditionCardClass(condition: string | null | undefined): string {
  switch (condition) {
    case "clear":
      return "bg-gradient-to-br from-amber-100 via-orange-100 to-amber-50 dark:from-amber-900/40 dark:via-orange-900/30 dark:to-amber-900/20";
    case "partly_cloudy":
      return "bg-gradient-to-br from-sky-100 via-amber-50 to-sky-50 dark:from-sky-900/40 dark:via-amber-900/20 dark:to-sky-900/30";
    case "overcast":
    case "fog":
      return "bg-gradient-to-br from-slate-100 via-slate-200 to-slate-50 dark:from-slate-800/60 dark:via-slate-800/40 dark:to-slate-900/40";
    case "drizzle":
    case "rain":
    case "thunderstorm":
      return "bg-gradient-to-br from-sky-100 via-blue-100 to-sky-50 dark:from-sky-900/40 dark:via-blue-900/30 dark:to-sky-900/20";
    case "snow":
      return "bg-gradient-to-br from-sky-50 via-white to-sky-100 dark:from-sky-900/30 dark:via-slate-900/40 dark:to-sky-900/20";
    default:
      return "bg-gradient-to-br from-mint via-cream to-mint dark:from-nightcard dark:via-nightcard dark:to-nightcard";
  }
}

// Temperature number colour by warmth: hot days read orange, mild days
// leaf green, cool days sky blue. Null keeps the default ink.
export function tempColorClass(tempC: number | null | undefined): string {
  if (tempC == null) return "text-forest dark:text-paper";
  if (tempC >= 30) return "text-ghorange";
  if (tempC >= 20) return "text-leaf dark:text-emerald-400";
  return "text-sky-600 dark:text-sky-400";
}
