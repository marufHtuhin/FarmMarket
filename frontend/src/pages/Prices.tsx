import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { pricesApi } from "../services/api";
import { useLang } from "../i18n/LanguageContext";
import { apiErrorMessage, apiStatus, unitLabel } from "../utils/format";
import { paginate } from "../utils/crops";
import { hubLabel } from "../utils/priceLabels";
import { Card, EmptyState, ErrorState, PageHeader } from "../components/ui/core";
import { DivisionPillRow } from "../components/ui/DivisionPillRow";
import { Skeleton } from "../components/ui/Skeleton";

const PAGE_SIZE = 12;

/** The eight divisions, in weather-page order. `district` is the capital
 *  district the Dordekha API takes; Dhaka is the default and keeps the
 *  BazarDor table (v7.26) — the other seven show that district's DAM
 *  daily prices via Dordekha (v7.27). A division is always labelled as
 *  its capital district's price, never as a division-wide average. */
const DIVISIONS = [
  { id: "dhaka", district: "Dhaka" },
  { id: "chattogram", district: "Chattogram" },
  { id: "khulna", district: "Khulna" },
  { id: "rajshahi", district: "Rajshahi" },
  { id: "barishal", district: "Barishal" },
  { id: "sylhet", district: "Sylhet" },
  { id: "rangpur", district: "Rangpur" },
  { id: "mymensingh", district: "Mymensingh" },
] as const;

/** Up/down chip for the change vs yesterday: text glyph (▲/▼/—) + signed
 *  percent, coloured by direction. Glyphs are text, never emoji. */
function ChangeChip({ dir, pct, fmtNum }: { dir: string; pct: number; fmtNum: (n: number | string | null | undefined, digits?: number) => string }) {
  const glyph = dir === "up" ? "▲" : dir === "down" ? "▼" : "—";
  const tone = dir === "up" ? "text-leaf" : dir === "down" ? "text-red-600" : "text-muted";
  const signed = pct > 0 ? `+${fmtNum(pct, 1)}%` : `${fmtNum(pct, 1)}%`;
  return (
    <span className={`inline-flex items-center gap-1 font-bold ${tone}`}>
      <span aria-hidden="true">{glyph}</span>
      <span>{signed}</span>
    </span>
  );
}

function LoadingRows({ rows = 3, height = "h-12" }: { rows?: number; height?: string }) {
  return (
    <div className="mt-4 space-y-2" aria-busy="true">
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className={`${height} w-full`} />
      ))}
    </div>
  );
}

/** Public বাজারদর page (v7.26): LIVE prices only, from the Programming
 *  Hero BazarDor open API via GET /api/v1/prices/bazardor (server-side
 *  fetch, 1h cache). The old synthetic/demo sections (latest hub prices,
 *  forecast, price history, hubs map, price records) are gone from this
 *  page — they presented stored demo numbers, and the brief is explicit:
 *  never present synthetic/admin-entered numbers as real prices. The
 *  backend endpoints behind them stay (admin data-sources + product
 *  detail still use them); only this public page changed.
 *
 *  The upstream carries no date field, so the cited data date is the
 *  server fetch time (fetched_at). When the upstream is down the page
 *  shows the honest "live price load hoyni" state — never a stale or
 *  synthetic number. No ডেমো badge anywhere on this page.
 *
 *  v7.27: eight division chips (same pattern as the weather page).
 *  Dhaka keeps the BazarDor table above; every other division shows
 *  that division's capital district from Dordekha — the official DAM
 *  daily prices (GET /api/v1/prices/dordekha?district=…, server-side
 *  fetch, 1h cache, fixed basket of common commodities). Each row
 *  carries its own price_date exactly as DAM reported it (the data
 *  lags — never presented as today's), plus a citable per-row link.
 *  A commodity missing from a district is omitted, never filled in
 *  from Dhaka or interpolated; Dordekha down shows the same honest
 *  unavailable state. */
export function PricesPage() {
  const { t, fmtNum, fmtDate, fmtDateTime, lang } = useLang();
  const [category, setCategory] = useState("all");
  const [page, setPage] = useState(1);
  const [division, setDivision] = useState<(typeof DIVISIONS)[number]["id"]>("dhaka");

  const isDhaka = division === "dhaka";
  const activeDivision = DIVISIONS.find((d) => d.id === division) ?? DIVISIONS[0];

  const q = useQuery({
    queryKey: ["prices-bazardor"],
    queryFn: () => pricesApi.bazardor(),
    retry: false,
    enabled: isDhaka,
  });

  const dq = useQuery({
    queryKey: ["prices-dordekha", activeDivision.district],
    queryFn: () => pricesApi.dordekha(activeDivision.district),
    retry: false,
    enabled: !isDhaka,
  });

  const products = q.data?.products || [];
  const categories = useMemo(() => {
    const seen = new Map<string, string>();
    for (const p of products) if (!seen.has(p.category)) seen.set(p.category, p.category_bn);
    return [...seen.entries()].map(([id, name]) => ({ id, name }));
  }, [products]);

  const filtered = category === "all" ? products : products.filter((p) => p.category === category);
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const { pageItems } = useMemo(
    () => paginate(filtered, safePage, PAGE_SIZE),
    [filtered, safePage]
  );

  const drows = dq.data?.rows || [];
  const dTotalPages = Math.max(1, Math.ceil(drows.length / PAGE_SIZE));
  const dSafePage = Math.min(Math.max(1, page), dTotalPages);
  const { pageItems: dPageItems } = useMemo(
    () => paginate(drows, dSafePage, PAGE_SIZE),
    [drows, dSafePage]
  );

  const pickCategory = (id: string) => {
    setCategory(id);
    setPage(1);
  };

  const pickDivision = (id: (typeof DIVISIONS)[number]["id"]) => {
    setDivision(id);
    setCategory("all");
    setPage(1);
  };

  const unitFor = (row: { unit_bn: string; unit_en: string }) =>
    lang === "bn" ? row.unit_bn : row.unit_en;

  // Backend source strings carry a Bangla fragment (DAM দৈনিক
  // প্রতিবেদন via Dordekha) — translate it in EN mode (SQA 9 Dec).
  const sourceText = (src: string | undefined) =>
    lang === "en" ? (src || "").replace("দৈনিক প্রতিবেদন", "daily report") : src;

  return (
    <div className="space-y-8">
      <PageHeader title={t("marketPrices")} sub={t("priceSub")} />

      {/* Division selector (v7.28): one-line scrollable pill row with
          < > arrows — Dhaka is the default and keeps the BazarDor table;
          any other division loads that capital district's DAM prices
          via Dordekha. Same row as the weather page. */}
      <div>
        <p className="mb-2 text-sm font-bold text-forest dark:text-paper">{t("wxDivision")}</p>
        <DivisionPillRow
          items={DIVISIONS.map((d) => ({
            id: d.id,
            label: hubLabel(t, d.id, d.district),
            home: d.id === "dhaka",
          }))}
          selectedId={division}
          onSelect={(id) => pickDivision(id as (typeof DIVISIONS)[number]["id"])}
        />
      </div>

      {isDhaka ? (
        <>
          {q.isLoading ? (
            <Card className="p-5">
              <LoadingRows rows={6} />
            </Card>
          ) : q.isError ? (
            <Card className="p-5">
              <ErrorState
                message={
                  apiStatus(q.error) === 503 ? t("livePricesUnavailable") : apiErrorMessage(q.error, t)
                }
                onRetry={() => q.refetch()}
              />
            </Card>
          ) : products.length === 0 ? (
            <EmptyState title={t("noPrices")} />
          ) : (
            <>
              {/* Source + data date on every view: no value is shown without
                  its provenance. */}
              <p className="text-xs text-muted dark:text-nightmuted" lang="en">
                {t("source")}: {sourceText(q.data?.source)} · {t("priceFetchedAt")}:{" "}
                {q.data?.fetched_at ? fmtDateTime(q.data.fetched_at) : "—"}
              </p>

              {/* Category filter tabs */}
              <div className="flex flex-wrap gap-2" role="tablist" aria-label={t("prc_category")}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={category === "all"}
                  onClick={() => pickCategory("all")}
                  className={`rounded-full px-4 py-2 text-sm font-bold transition ${
                    category === "all"
                      ? "bg-ghorange text-white"
                      : "border border-line bg-white text-ink hover:border-ghorange dark:border-nightline dark:bg-nightcard dark:text-paper"
                  }`}
                >
                  {t("catAll")} ({fmtNum(products.length, 0)})
                </button>
                {categories.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    role="tab"
                    aria-selected={category === c.id}
                    onClick={() => pickCategory(c.id)}
                    className={`rounded-full px-4 py-2 text-sm font-bold transition ${
                      category === c.id
                        ? "bg-ghorange text-white"
                        : "border border-line bg-white text-ink hover:border-ghorange dark:border-nightline dark:bg-nightcard dark:text-paper"
                    }`}
                  >
                    {c.name} ({fmtNum(products.filter((p) => p.category === c.id).length, 0)})
                  </button>
                ))}
              </div>

              <Card className="p-5">
                {/* Desktop table */}
                <div className="hidden md:block">
                  <table className="w-full border-collapse text-[13px]">
                    <thead>
                      <tr>
                        <th className="border-b border-line px-2 py-2 text-left font-bold">{t("fieldProduct")}</th>
                        <th className="border-b border-line px-2 py-2 text-left font-bold">{t("prc_category")}</th>
                        <th className="border-b border-line px-2 py-2 text-left font-bold">{t("prc_today")}</th>
                        <th className="border-b border-line px-2 py-2 text-left font-bold">{t("prc_yesterday")}</th>
                        <th className="border-b border-line px-2 py-2 text-left font-bold">{t("prc_change")}</th>
                        <th className="border-b border-line px-2 py-2 text-left font-bold">{t("prc_lastWeek")}</th>
                        <th className="border-b border-line px-2 py-2 text-left font-bold">{t("prc_lastMonth")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pageItems.map((p) => (
                        <tr key={p.slug || p.id}>
                          <td className="border-b border-line px-2 py-2 font-bold">{p.name_bn}</td>
                          <td className="border-b border-line px-2 py-2">{p.category_bn}</td>
                          <td className="whitespace-nowrap border-b border-line px-2 py-2 font-bold text-ghorange">
                            ৳{fmtNum(p.today)}/{unitLabel(p.unit, lang)}
                          </td>
                          <td className="whitespace-nowrap border-b border-line px-2 py-2">
                            ৳{fmtNum(p.yesterday)}/{unitLabel(p.unit, lang)}
                          </td>
                          <td className="whitespace-nowrap border-b border-line px-2 py-2">
                            <ChangeChip dir={p.change_dir} pct={p.change_pct} fmtNum={fmtNum} />
                          </td>
                          <td className="whitespace-nowrap border-b border-line px-2 py-2">
                            ৳{fmtNum(p.last_week)}/{unitLabel(p.unit, lang)}
                          </td>
                          <td className="whitespace-nowrap border-b border-line px-2 py-2">
                            ৳{fmtNum(p.last_month)}/{unitLabel(p.unit, lang)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {/* Mobile: stacked cards, no horizontal scroll */}
                <div className="space-y-3 md:hidden">
                  {pageItems.map((p) => (
                    <div key={p.slug || p.id} className="rounded-2xl border border-line p-4 dark:border-nightline">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-bold">
                          {p.name_bn} · <span className="font-semibold text-muted dark:text-nightmuted">{p.category_bn}</span>
                        </p>
                        <ChangeChip dir={p.change_dir} pct={p.change_pct} fmtNum={fmtNum} />
                      </div>
                      <p className="mt-2 font-display text-2xl font-extrabold text-ghorange">
                        ৳{fmtNum(p.today)}/{unitLabel(p.unit, lang)}
                      </p>
                      <p className="mt-1 text-xs text-muted dark:text-nightmuted">
                        {t("prc_yesterday")}: ৳{fmtNum(p.yesterday)} · {t("prc_lastWeek")}: ৳{fmtNum(p.last_week)} ·{" "}
                        {t("prc_lastMonth")}: ৳{fmtNum(p.last_month)}
                      </p>
                    </div>
                  ))}
                </div>

                {/* Pagination — 12 rows per page */}
                {totalPages > 1 && (
                  <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                    <p className="text-[13px] font-semibold text-muted dark:text-nightmuted">
                      {t("pageOf")} {fmtNum(safePage, 0)} / {fmtNum(totalPages, 0)}
                    </p>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPage((v) => Math.max(1, v - 1))}
                        disabled={safePage <= 1}
                        className="rounded-full border border-line px-3.5 py-2 text-[13px] font-bold text-ink transition hover:border-ghorange disabled:opacity-40 dark:border-nightline dark:text-paper"
                      >
                        {t("prevPage")}
                      </button>
                      {Array.from({ length: totalPages }).map((_, i) => (
                        <button
                          key={i + 1}
                          type="button"
                          onClick={() => setPage(i + 1)}
                          aria-current={safePage === i + 1 ? "page" : undefined}
                          className={`grid h-9 w-9 place-items-center rounded-full text-[13px] font-bold transition ${
                            safePage === i + 1
                              ? "bg-ghorange text-white"
                              : "border border-line text-ink hover:border-ghorange dark:border-nightline dark:text-paper"
                          }`}
                        >
                          {fmtNum(i + 1, 0)}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setPage((v) => Math.min(totalPages, v + 1))}
                        disabled={safePage >= totalPages}
                        className="rounded-full border border-line px-3.5 py-2 text-[13px] font-bold text-ink transition hover:border-ghorange disabled:opacity-40 dark:border-nightline dark:text-paper"
                      >
                        {t("nextPage")}
                      </button>
                    </div>
                  </div>
                )}
              </Card>
            </>
          )}
        </>
      ) : (
        <>
          {dq.isLoading ? (
            <Card className="p-5">
              <LoadingRows rows={6} />
            </Card>
          ) : dq.isError ? (
            <Card className="p-5">
              <ErrorState
                message={
                  apiStatus(dq.error) === 503 ? t("livePricesUnavailable") : apiErrorMessage(dq.error, t)
                }
                onRetry={() => dq.refetch()}
              />
            </Card>
          ) : drows.length === 0 ? (
            <EmptyState title={t("noPrices")} />
          ) : (
            <>
              {/* Source + snapshot date + district honesty note: this is
                  the capital district's price, and the DAM report date
                  lags — shown exactly as reported, never as today. */}
              <p className="text-xs text-muted dark:text-nightmuted" lang="en">
                {t("source")}: {sourceText(dq.data?.source)} · {t("priceDataDate")}:{" "}
                {dq.data?.date ? fmtDate(dq.data.date) : "—"}
              </p>
              <p className="text-xs leading-relaxed text-muted dark:text-nightmuted">
                {t("prc_districtNote", { district: hubLabel(t, activeDivision.id, activeDivision.district) })}
              </p>

              <Card className="p-5">
                {/* Desktop table */}
                <div className="hidden md:block">
                  <table className="w-full border-collapse text-[13px]">
                    <thead>
                      <tr>
                        <th className="border-b border-line px-2 py-2 text-left font-bold">{t("fieldProduct")}</th>
                        <th className="border-b border-line px-2 py-2 text-left font-bold">{t("prc_retailAvg")}</th>
                        <th className="border-b border-line px-2 py-2 text-left font-bold">{t("prc_range")}</th>
                        <th className="border-b border-line px-2 py-2 text-left font-bold">{t("prc_priceDate")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {dPageItems.map((r) => (
                        <tr key={r.key}>
                          <td className="border-b border-line px-2 py-2 font-bold">
                            {r.url ? (
                              <a href={r.url} target="_blank" rel="noreferrer" className="hover:text-ghorange hover:underline">
                                {lang === "bn" ? r.name_bn : r.name_en.replace(/_/g, " ")}
                              </a>
                            ) : (
                              <>{lang === "bn" ? r.name_bn : r.name_en.replace(/_/g, " ")}</>
                            )}
                          </td>
                          <td className="whitespace-nowrap border-b border-line px-2 py-2 font-bold text-ghorange">
                            ৳{fmtNum(r.retail_avg)}/{unitFor(r)}
                          </td>
                          <td className="whitespace-nowrap border-b border-line px-2 py-2">
                            ৳{fmtNum(r.retail_min)} – ৳{fmtNum(r.retail_max)}
                          </td>
                          <td className="whitespace-nowrap border-b border-line px-2 py-2">
                            {fmtDate(r.price_date)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {/* Mobile: stacked cards, no horizontal scroll */}
                <div className="space-y-3 md:hidden">
                  {dPageItems.map((r) => (
                    <div key={r.key} className="rounded-2xl border border-line p-4 dark:border-nightline">
                      <p className="font-bold">
                        {r.url ? (
                          <a href={r.url} target="_blank" rel="noreferrer" className="hover:text-ghorange hover:underline">
                            {lang === "bn" ? r.name_bn : r.name_en.replace(/_/g, " ")}
                          </a>
                        ) : (
                          <>{lang === "bn" ? r.name_bn : r.name_en.replace(/_/g, " ")}</>
                        )}
                      </p>
                      <p className="mt-2 font-display text-2xl font-extrabold text-ghorange">
                        ৳{fmtNum(r.retail_avg)}/{unitFor(r)}
                      </p>
                      <p className="mt-1 text-xs text-muted dark:text-nightmuted">
                        {t("prc_range")}: ৳{fmtNum(r.retail_min)} – ৳{fmtNum(r.retail_max)} · {t("prc_priceDate")}:{" "}
                        {fmtDate(r.price_date)}
                      </p>
                    </div>
                  ))}
                </div>

                {/* Pagination — 12 rows per page */}
                {dTotalPages > 1 && (
                  <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                    <p className="text-[13px] font-semibold text-muted dark:text-nightmuted">
                      {t("pageOf")} {fmtNum(dSafePage, 0)} / {fmtNum(dTotalPages, 0)}
                    </p>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPage((v) => Math.max(1, v - 1))}
                        disabled={dSafePage <= 1}
                        className="rounded-full border border-line px-3.5 py-2 text-[13px] font-bold text-ink transition hover:border-ghorange disabled:opacity-40 dark:border-nightline dark:text-paper"
                      >
                        {t("prevPage")}
                      </button>
                      {Array.from({ length: dTotalPages }).map((_, i) => (
                        <button
                          key={i + 1}
                          type="button"
                          onClick={() => setPage(i + 1)}
                          aria-current={dSafePage === i + 1 ? "page" : undefined}
                          className={`grid h-9 w-9 place-items-center rounded-full text-[13px] font-bold transition ${
                            dSafePage === i + 1
                              ? "bg-ghorange text-white"
                              : "border border-line text-ink hover:border-ghorange dark:border-nightline dark:text-paper"
                          }`}
                        >
                          {fmtNum(i + 1, 0)}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setPage((v) => Math.min(dTotalPages, v + 1))}
                        disabled={dSafePage >= dTotalPages}
                        className="rounded-full border border-line px-3.5 py-2 text-[13px] font-bold text-ink transition hover:border-ghorange disabled:opacity-40 dark:border-nightline dark:text-paper"
                      >
                        {t("nextPage")}
                      </button>
                    </div>
                  </div>
                )}
              </Card>
            </>
          )}
        </>
      )}
    </div>
  );
}
