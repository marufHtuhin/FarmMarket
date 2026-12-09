import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { legacyBn, legacyEn } from "./legacy";
import { newBn, newEn } from "./dictionary";
import { parseApiDate } from "../utils/format";

export const dictionaries = {
  bn: { ...legacyBn, ...newBn },
  en: { ...legacyEn, ...newEn },
} as const;

export type Lang = keyof typeof dictionaries;
export type DictKey = keyof (typeof dictionaries)["bn"];

export function dictKeyCounts() {
  return { bn: Object.keys(dictionaries.bn).length, en: Object.keys(dictionaries.en).length };
}

interface LangCtx {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (key: string, vars?: Record<string, string | number>) => string;
  fmtNum: (n: number | string | null | undefined, digits?: number) => string;
  fmtDate: (d: string | Date | null | undefined) => string;
  fmtDateTime: (d: string | Date | null | undefined) => string;
  /** Day + month NAME + year ("৪ ডিসেম্বর ২০২৬"): unambiguous, unlike the
   *  numeric "৪/১২/২০২৬" the SQA misread as M/D/Y (defect 5, 5 Dec). */
  fmtDateLong: (d: string | Date | null | undefined) => string;
  /** Long date + time ("৪ ডিসেম্বর ২০২৬, ১৭:৩১"). */
  fmtDateTimeLong: (d: string | Date | null | undefined) => string;
  locale: string;
}

const LanguageContext = createContext<LangCtx | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => {
    const saved = localStorage.getItem("fm_lang");
    return saved === "en" ? "en" : "bn";
  });

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    localStorage.setItem("fm_lang", l);
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const t = useCallback(
    (key: string, vars?: Record<string, string | number>) => {
      const dict = dictionaries[lang] as Record<string, string>;
      let s = dict[key] ?? (dictionaries.en as Record<string, string>)[key] ?? key;
      if (vars) {
        for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
      }
      return s;
    },
    [lang]
  );

  const locale = lang === "bn" ? "bn-BD" : "en-US";

  const fmtNum = useCallback(
    (n: number | string | null | undefined, digits = 2) => {
      const num = Number(n ?? 0);
      if (Number.isNaN(num)) return "—";
      return num.toLocaleString(locale, { maximumFractionDigits: digits });
    },
    [locale]
  );

  // v7.23 (SQA, 6 Dec — ROOT FIX): backend timestamps are naive UTC
  // ("2025-12-05T18:29:00") and the app serves Bangladesh. Parse them
  // as UTC (parseApiDate) and render in Asia/Dhaka explicitly — without
  // this, `new Date()` read the UTC wall-clock as local time and every
  // absolute timestamp in the UI ran 6 hours behind (an audit log showed
  // 18:29 for a 00:29 Dhaka login). The explicit timeZone also makes
  // the output independent of the viewer's browser timezone.
  const dhakaTz = "Asia/Dhaka";

  const fmtDate = useCallback(
    (d: string | Date | null | undefined) => {
      if (!d) return "—";
      const dt = parseApiDate(d);
      if (!dt) return String(d);
      // Defect 5 (SQA, 5 Dec — ROOT FIX, v7.19): the bare
      // toLocaleDateString(locale) rendered the numeric M/D/Y form in
      // Bangla mode ("১/১২/২০২৬"), which the SQA kept flagging on every
      // page that used fmtDate. The month-NAME form is unambiguous in
      // both languages ("৫ ডিসেম্বর, ২০২৬" / "December 5, 2026"), so
      // fmtDate now IS the long form; fmtDateLong stays as an alias.
      return dt.toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric", timeZone: dhakaTz });
    },
    [locale]
  );

  const fmtDateTime = useCallback(
    (d: string | Date | null | undefined) => {
      if (!d) return "—";
      const dt = parseApiDate(d);
      if (!dt) return String(d);
      // Same root fix as fmtDate: the bare toLocaleString rendered
      // "৪/১২/২০২৬, ১৫:০১:৪৪" (numeric date + seconds). Month name, no
      // seconds — same shape as fmtDateTimeLong.
      // bn-BD renders a Latin "PM"/"AM" day period (e.g. "৫:৩৬:৩৮ PM"),
      // an English leftover in Bangla mode. 24-hour time has no day
      // period, so Bangla mode stays 100% Bangla; English keeps 12-hour.
      return lang === "bn"
        ? dt.toLocaleString(locale, { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: dhakaTz })
        : dt.toLocaleString(locale, { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: dhakaTz });
    },
    [locale, lang]
  );

  const fmtDateLong = useCallback(
    (d: string | Date | null | undefined) => {
      if (!d) return "—";
      const dt = parseApiDate(d);
      if (!dt) return String(d);
      return dt.toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric", timeZone: dhakaTz });
    },
    [locale]
  );

  const fmtDateTimeLong = useCallback(
    (d: string | Date | null | undefined) => {
      if (!d) return "—";
      const dt = parseApiDate(d);
      if (!dt) return String(d);
      return lang === "bn"
        ? dt.toLocaleString(locale, { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: dhakaTz })
        : dt.toLocaleString(locale, { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: dhakaTz });
    },
    [locale, lang]
  );

  const value = useMemo(
    () => ({ lang, setLang, t, fmtNum, fmtDate, fmtDateTime, fmtDateLong, fmtDateTimeLong, locale }),
    [lang, setLang, t, fmtNum, fmtDate, fmtDateTime, fmtDateLong, fmtDateTimeLong, locale]
  );
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLang(): LangCtx {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error("useLang must be used within LanguageProvider");
  return ctx;
}
