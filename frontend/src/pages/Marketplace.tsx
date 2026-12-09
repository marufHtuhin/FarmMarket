import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { ChevronDown, ChevronUp, Search, SearchX, SlidersHorizontal } from "lucide-react";
import { productsApi } from "../services/api";
import { useCategories } from "../hooks/useCategories";
import { useLang } from "../i18n/LanguageContext";
import {
  CATEGORIES,
  CATEGORY_BUCKETS,
  categoryFilterValue,
  districtName,
  filterProducts,
  paginate,
  productInCategory,
} from "../utils/crops";
import { apiErrorMessage } from "../utils/format";
import { ProductCard } from "../components/ProductCard";
import { ProductCardSkeleton } from "../components/ui/Skeleton";
import { Button, EmptyState, ErrorState, PageHeader } from "../components/ui/core";
import { Input, Select } from "../components/ui/fields";

const PAGE_SIZES = [12, 24, 48];
const NEW_ARRIVAL_MS = 14 * 24 * 60 * 60 * 1000;

export function MarketplacePage() {
  const { t, fmtNum, lang } = useLang();
  const [params, setParams] = useSearchParams();
  // Landing category tiles and the public header search link here with
  // ?category= / ?q= — honour them as the initial filter state.
  const paramCategory = params.get("category");
  const paramQ = params.get("q");
  const [search, setSearch] = useState(paramQ || "");
  // v7.27 (Maruf, 7 Dec): the category filter is SINGLE-select — the
  // URL param (?category=veg) holds exactly one category. Clicking a
  // category shows ONLY that category; clicking the active one again
  // clears the filter. v7.26 was multi-select (?category=fruit,veg),
  // which added categories instead of switching — not what Maruf
  // expected. The URL is still the single source of truth, so the
  // filter sticks across refresh / back-navigation / shared links.
  // A stale multi-value URL (e.g. an old shared link) keeps only its
  // first valid category.
  // v7.29: the URL holds exactly one category — a base bucket key
  // (?category=veg) or a live category (?category=cat-<id>). A stale
  // multi-value URL keeps only its first valid category.
  const catsQ = useCategories();
  const extraCats = useMemo(
    () => (catsQ.data ?? []).filter((c) => !(c.name in CATEGORY_BUCKETS)),
    [catsQ.data]
  );
  const activeCat = useMemo(() => {
    const first = (paramCategory || "")
      .split(",")
      .map((s) => s.trim())
      .find(
        (s): s is string =>
          s !== "all" &&
          (CATEGORIES.some((c) => c.key === s) ||
            extraCats.some((c) => categoryFilterValue(c) === s))
      );
    return first ?? null;
  }, [paramCategory, extraCats]);
  const [districtSet, setDistrictSet] = useState<Set<string>>(new Set());
  const [minPrice, setMinPrice] = useState<number | null>(null);
  const [maxPrice, setMaxPrice] = useState<number | null>(null);
  const [newOnly, setNewOnly] = useState(false);
  const paramSort = params.get("sort");
  const [sort, setSort] = useState<"newest" | "price-asc" | "price-desc" | "best">(
    paramSort === "best" || paramSort === "price-asc" || paramSort === "price-desc" ? paramSort : "newest"
  );
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(12);
  // Filters collapse on mobile so they don't eat ~300px before the first
  // product; on desktop they are always visible.
  const [filtersOpen, setFiltersOpen] = useState(false);

  useEffect(() => {
    if (paramQ !== null) setSearch(paramQ);
    setPage(1);
  }, [paramQ, paramCategory]);

  const q = useQuery({ queryKey: ["products"], queryFn: () => productsApi.list() });
  const all = q.data || [];

  const districts = useMemo(() => {
    const set = new Set(all.map((p) => p.district).filter(Boolean));
    return [...set].sort();
  }, [all]);

  const dataMaxPrice = useMemo(() => Math.max(0, ...all.map((p) => p.price_per_unit)), [all]);
  const maxPriceValue = maxPrice ?? dataMaxPrice;

  // Search + sort still go through the shared filter; category, district,
  // price and flags are applied here so every sidebar control actually
  // filters (nothing is a dead control).
  const filtered = useMemo(() => {
    let rows = filterProducts(all, { search, district: "", category: "all", sort: sort === "best" ? "newest" : sort });
    if (activeCat) rows = rows.filter((p) => productInCategory(p, activeCat));
    if (districtSet.size > 0) rows = rows.filter((p) => districtSet.has(p.district));
    if (minPrice != null) rows = rows.filter((p) => p.price_per_unit >= minPrice);
    if (maxPrice != null) rows = rows.filter((p) => p.price_per_unit <= maxPrice);
    if (newOnly)
      rows = rows.filter(
        (p) => p.created_at && Date.now() - new Date(p.created_at).getTime() < NEW_ARRIVAL_MS
      );
    // Best Selling is not a filterProducts sort — it ranks by real
    // sold_count (live orders only), highest first. D2: id tiebreak —
    // equal sold_count must not reshuffle the list between renders.
    if (sort === "best") rows = [...rows].sort((a, b) => (b.sold_count ?? 0) - (a.sold_count ?? 0) || b.id - a.id);
    return rows;
  }, [all, search, activeCat, districtSet, minPrice, maxPrice, newOnly, sort]);

  const { pageItems, totalPages } = useMemo(() => paginate(filtered, page, pageSize), [filtered, page, pageSize]);
  // "Best Selling" among the shown page: top 5 by REAL sold_count (>= 1).
  const bestSellerIds = useMemo(
    () =>
      new Set(
        [...pageItems]
          .filter((p) => (p.sold_count ?? 0) >= 1)
          .sort((a, b) => (b.sold_count ?? 0) - (a.sold_count ?? 0) || b.id - a.id)
          .slice(0, 5)
          .map((p) => p.id)
      ),
    [pageItems]
  );
  // "New Arrival" among the shown page: newest 4 by created_at (id breaks
  // ties — the seed stamps all 10 at once, so a time window alone would
  // light up every card).
  const newArrivalIds = useMemo(
    () =>
      new Set(
        [...pageItems]
          .filter((p) => p.created_at)
          .sort(
            (a, b) =>
              new Date(b.created_at!).getTime() - new Date(a.created_at!).getTime() ||
              b.id - a.id
          )
          .slice(0, 4)
          .map((p) => p.id)
      ),
    [pageItems]
  );
  const showingFrom = filtered.length === 0 ? 0 : (page - 1) * pageSize + 1;
  const showingTo = Math.min(page * pageSize, filtered.length);
  const filtersActive =
    activeCat !== null || districtSet.size > 0 || minPrice != null || maxPrice != null || newOnly;

  const resetPage = () => setPage(1);
  const toggleIn = <T,>(set: Set<T>, value: T, apply: (next: Set<T>) => void) => {
    const next = new Set(set);
    if (next.has(value)) next.delete(value);
    else next.add(value);
    apply(next);
    resetPage();
  };
  /** Single-select category toggle (v7.27): clicking a category sets
   *  the URL param to exactly that category; clicking the active one
   *  again clears it. While the product list is still loading the
   *  toggles do nothing — the counts are (০) until data arrives, so a
   *  click in that window used to look dead. replace: true keeps the
   *  back button on pages, not on every toggle. */
  const toggleCat = (key: string) => {
    if (q.isLoading) return;
    const nextParams = new URLSearchParams(params);
    if (activeCat === key) nextParams.delete("category");
    else nextParams.set("category", key);
    setParams(nextParams, { replace: true });
    resetPage();
  };
  const clearFilters = () => {
    const nextParams = new URLSearchParams(params);
    nextParams.delete("category");
    setParams(nextParams, { replace: true });
    setDistrictSet(new Set());
    setMinPrice(null);
    setMaxPrice(null);
    setNewOnly(false);
    resetPage();
  };

  const checkRow = (label: string, checked: boolean, onChange: () => void, disabled = false) => (
    <label key={label} className={`flex items-center gap-2.5 py-1.5 text-sm font-semibold text-ink dark:text-paper ${disabled ? "cursor-wait opacity-50" : "cursor-pointer"}`}>
      <input
        type="checkbox"
        checked={checked}
        onChange={onChange}
        disabled={disabled}
        className="h-4 w-4 shrink-0 accent-ghorange"
      />
      <span className="truncate">{label}</span>
    </label>
  );

  return (
    <div>
      {/* Breadcrumb: Home / বাজার (GhorerBazar listing page). */}
      <nav aria-label="breadcrumb" className="mb-3 text-sm font-semibold text-muted dark:text-nightmuted">
        <Link to="/" className="hover:text-ghorange">
          {t("home")}
        </Link>
        <span className="mx-1.5 text-muted/60">/</span>
        <span className="text-ink dark:text-paper">{t("freshMarket")}</span>
      </nav>
      <PageHeader title={t("freshMarket")} sub={t("marketSub")} />
      <button
        type="button"
        onClick={() => setFiltersOpen((v) => !v)}
        aria-expanded={filtersOpen}
        className="mb-3 flex w-full items-center justify-between rounded-full border border-line bg-white px-4 py-2.5 text-sm font-bold text-forest shadow-sm dark:border-nightline dark:bg-nightcard dark:text-paper lg:hidden"
      >
        <span className="inline-flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-ghorange" />
          {t("lp_filters")}
        </span>
        <span className="inline-flex items-center gap-1 text-muted dark:text-nightmuted">
          {filtersOpen ? t("lp_hideFilters") : t("lp_showFilters")}
          {filtersOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </span>
      </button>

      <div className="flex items-start gap-6">
        {/* Left filter column, ~300px (GhorerBazar listing page): white
            cards, one per filter group. Only real filters — category,
            price, district, New Arrival — all backed by live data. */}
        <aside className={`w-full shrink-0 space-y-4 lg:w-[300px] ${filtersOpen ? "block" : "hidden lg:block"}`}>
          <div className="rounded-2xl border border-line bg-white p-4 shadow-card dark:border-nightline dark:bg-nightcard dark:shadow-none">
            <h3 className="font-display text-base font-bold text-ink dark:text-paper">{t("gb_category")}</h3>
            {/* v7.27: while the list loads the counts are (০) and the
                toggles are inert — say so plainly instead of letting a
                click silently do nothing. */}
            {q.isLoading && (
              <p className="mt-1 text-xs font-semibold text-muted dark:text-nightmuted">{t("loading")}</p>
            )}
            <div className="mt-2">
              {CATEGORIES.filter((c) => c.key !== "all").map((c) => {
                const count = all.filter((p) => productInCategory(p, c.key)).length;
                return checkRow(
                  `${t(c.labelKey)} (${fmtNum(count, 0)})`,
                  activeCat === c.key,
                  () => toggleCat(c.key),
                  q.isLoading
                );
              })}
              {/* v7.29: admin-created categories get their own toggle,
                  with a live count — zero products is an honest (০). */}
              {extraCats.map((c) => {
                const filter = categoryFilterValue(c);
                const count = all.filter((p) => productInCategory(p, filter)).length;
                return checkRow(
                  `${c.name} (${fmtNum(count, 0)})`,
                  activeCat === filter,
                  () => toggleCat(filter),
                  q.isLoading
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl border border-line bg-white p-4 shadow-card dark:border-nightline dark:bg-nightcard dark:shadow-none">
            <h3 className="font-display text-base font-bold text-ink dark:text-paper">{t("gb_priceRange")}</h3>
            <p className="mt-2 text-sm font-bold text-ghorange">
              {t("gb_priceUpTo", { price: fmtNum(maxPriceValue, 0) })}
            </p>
            <input
              type="range"
              min={0}
              max={dataMaxPrice}
              value={maxPriceValue}
              aria-label={t("gb_priceRange")}
              onChange={(e) => {
                setMaxPrice(Number(e.target.value));
                resetPage();
              }}
              className="mt-2 w-full accent-ghorange"
            />
            <div className="mt-2 grid grid-cols-2 gap-2">
              <label className="text-xs font-bold text-muted dark:text-nightmuted">
                {t("gb_minPrice") ?? "Min"}
                <Input
                  type="number"
                  min={0}
                  value={minPrice ?? ""}
                  placeholder="0"
                  aria-label={t("gb_minPrice")}
                  onChange={(e) => {
                    setMinPrice(e.target.value === "" ? null : Number(e.target.value));
                    resetPage();
                  }}
                  className="mt-1 py-1.5 text-sm"
                />
              </label>
              <label className="text-xs font-bold text-muted dark:text-nightmuted">
                {t("gb_maxPrice") ?? "Max"}
                <Input
                  type="number"
                  min={0}
                  value={maxPrice ?? ""}
                  placeholder={String(dataMaxPrice)}
                  aria-label={t("gb_maxPrice")}
                  onChange={(e) => {
                    setMaxPrice(e.target.value === "" ? null : Number(e.target.value));
                    resetPage();
                  }}
                  className="mt-1 py-1.5 text-sm"
                />
              </label>
            </div>
          </div>

          <div className="rounded-2xl border border-line bg-white p-4 shadow-card dark:border-nightline dark:bg-nightcard dark:shadow-none">
            <h3 className="font-display text-base font-bold text-ink dark:text-paper">{t("gb_district")}</h3>
            <div className="mt-2 max-h-56 overflow-y-auto thin-scroll">
              {districts.map((d) => {
                const count = all.filter((p) => p.district === d).length;
                return checkRow(`${districtName(d, lang)} (${fmtNum(count, 0)})`, districtSet.has(d), () =>
                  toggleIn(districtSet, d, setDistrictSet)
                );
              })}
              {districts.length === 0 && (
                <p className="py-1.5 text-sm text-muted dark:text-nightmuted">{t("noResults")}</p>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-line bg-white p-4 shadow-card dark:border-nightline dark:bg-nightcard dark:shadow-none">
            <h3 className="font-display text-base font-bold text-ink dark:text-paper">{t("lp_filters")}</h3>
            <div className="mt-2">
              {checkRow(t("gb_newArrivalOnly"), newOnly, () => {
                setNewOnly((v) => !v);
                resetPage();
              })}
            </div>
          </div>

          {filtersActive && (
            <Button variant="ghost" size="sm" className="w-full" onClick={clearFilters}>
              {t("gb_clearFilters")}
            </Button>
          )}
        </aside>

        {/* Results column: search + sort toolbar, grid, pagination. */}
        <div className="min-w-0 flex-1">
          <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_180px]">
            <div className="relative min-w-0">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
              <Input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  resetPage();
                }}
                placeholder={t("searchProduct")}
                aria-label={t("searchProduct")}
                className="pl-10"
              />
            </div>
            <Select
              value={sort}
              onChange={(e) => setSort(e.target.value as typeof sort)}
              aria-label={t("sortBy")}
            >
              <option value="best">{t("sortBest")}</option>
              <option value="newest">{t("sortNewest")}</option>
              <option value="price-asc">{t("sortPriceAsc")}</option>
              <option value="price-desc">{t("sortPriceDesc")}</option>
            </Select>
          </div>

          {q.isLoading && (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 lg:gap-6">
              {Array.from({ length: pageSize }).map((_, i) => (
                <ProductCardSkeleton key={i} />
              ))}
            </div>
          )}
          {q.isError && <ErrorState message={apiErrorMessage(q.error, t)} onRetry={() => q.refetch()} />}
          {q.isSuccess && filtered.length === 0 && (
            <EmptyState icon={<SearchX className="h-10 w-10 text-muted" />} title={t("noResults")} hint={t("tryDifferentSearch")} />
          )}
          {q.isSuccess && filtered.length > 0 && (
            <>
              {/* Listing toolbar: result count + per-page selector. */}
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm font-semibold text-muted dark:text-nightmuted">
                  {t("gb_showing", { from: fmtNum(showingFrom, 0), to: fmtNum(showingTo, 0), total: fmtNum(filtered.length, 0) })}
                </p>
                <label className="flex shrink-0 items-center gap-2 whitespace-nowrap text-sm font-semibold text-muted dark:text-nightmuted">
                  {t("gb_perPage")}
                  <Select
                    value={String(pageSize)}
                    onChange={(e) => {
                      setPageSize(Number(e.target.value));
                      resetPage();
                    }}
                    aria-label={t("gb_perPage")}
                    className="w-auto py-1.5"
                  >
                    {PAGE_SIZES.map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </Select>
                </label>
              </div>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 lg:gap-6">
                {pageItems.map((p) => (
                  <ProductCard key={p.id} product={p} bestSeller={bestSellerIds.has(p.id)} newArrival={newArrivalIds.has(p.id)} />
                ))}
              </div>
              {totalPages > 1 && (
                <nav aria-label={t("gb_pagination")} className="mt-8 flex items-center justify-center gap-2">
                  <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                    {t("previous")}
                  </Button>
                  {Array.from({ length: totalPages }, (_, i) => i + 1).map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setPage(n)}
                      aria-current={n === page ? "page" : undefined}
                      className={`grid h-9 min-w-9 place-items-center rounded-full px-2 text-sm font-extrabold transition ${
                        n === page
                          ? "bg-ghorange text-white"
                          : "border border-line bg-white text-ink hover:border-ghorange hover:text-ghorange dark:border-nightline dark:bg-nightcard dark:text-paper"
                      }`}
                    >
                      {fmtNum(n, 0)}
                    </button>
                  ))}
                  <Button variant="secondary" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>
                    {t("next")}
                  </Button>
                </nav>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
