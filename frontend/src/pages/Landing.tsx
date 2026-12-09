import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, ChevronLeft, ChevronRight, Handshake, MapPin, ShieldCheck, TrendingUp, Leaf, QrCode, Building2, ShoppingCart } from "lucide-react";
import { productsApi, type Product } from "../services/api";
import { unitLabel } from "../utils/format";
import { useCategories } from "../hooks/useCategories";
import { useLang } from "../i18n/LanguageContext";
import {
  HERO_PHOTO,
  CATEGORIES,
  CATEGORY_BUCKETS,
  categoryFilterValue,
  productPhoto,
  displayName,
  districtName,
  productInCategory,
  resolveProductImage,
} from "../utils/crops";
import { ProductCard } from "../components/ProductCard";
import { ProductImage } from "../components/ui/ProductImage";
import { Button, LinkButton } from "../components/ui/core";
import { useAuth } from "../contexts/AuthContext";
import { useCart } from "../contexts/CartContext";

/** GhorerBazar section heading: ~28px bold dark title left with a short
 *  orange underline, action (usually the orange View All link) right.
 *  `center` is the Featured Categories variant: centred title + underline.
 *  The title is a node so the mobile heading can differ from desktop
 *  (v7.28: "Featured Categories" / "Top Selling Products" on phones,
 *  the existing headings on desktop). */
function SectionHead({ title, action, center }: { title: ReactNode; action?: ReactNode; center?: boolean }) {
  return (
    <div className={`flex flex-wrap items-end gap-3 ${center ? "flex-col items-center text-center" : "justify-between"}`}>
      <h2 className="font-display text-[28px] font-extrabold leading-tight text-ink dark:text-paper">
        {title}
        <span className={`mt-2 block h-1 w-12 rounded-full bg-ghorange ${center ? "mx-auto" : ""}`} aria-hidden />
      </h2>
      {action}
    </div>
  );
}

/** GhorerBazar "Top Selling" horizontal card: photo left, name / price /
 *  seller right, Add To Cart + Buy now. Only rendered for products with
 *  real sold_count >= 1 — never for a product nobody bought. */
function TopSellingCard({ product }: { product: Product }) {
  const { t, fmtNum, lang } = useLang();
  const { user } = useAuth();
  const { add, openCart } = useCart();
  // D1 (SQA, 4 Dec): the same role gating as the marketplace cards —
  // only guests and buyers may order. Farmers, admins and transporters
  // see the product, never ordering controls.
  const canOrder = user === null || user?.role === "buyer";
  return (
    <article className="flex gap-4 rounded-3xl border border-line bg-white p-4 shadow-card dark:border-nightline dark:bg-nightcard dark:shadow-none sm:p-5">
      <Link to={`/marketplace/${product.id}`} className="shrink-0">
        <ProductImage
          src={resolveProductImage(product)}
          alt={displayName(product.name, lang)}
          className="h-28 w-28 rounded-2xl object-cover sm:h-36 sm:w-36"
        />
      </Link>
      <div className="flex min-w-0 flex-1 flex-col">
        <Link to={`/marketplace/${product.id}`} className="line-clamp-2 font-display text-base font-extrabold leading-snug text-ink hover:text-ghorange dark:text-paper sm:text-lg">
          {displayName(product.name, lang)}
        </Link>
        <p className="mt-1 truncate text-[13px] font-semibold text-muted dark:text-nightmuted">
          {t("gb_seller")}:{" "}{product.farmer_name || "—"}
          {product.district ? ` · ${districtName(product.district, lang)}` : ""}
        </p>
        <p className="mt-2 text-xl font-extrabold text-ghorange sm:text-2xl">
          ৳{fmtNum(product.price_per_unit)}
          <span className="ml-1 text-sm font-bold text-muted dark:text-nightmuted">/{unitLabel(product.unit, lang)}</span>
        </p>
        <p className="mt-1 text-xs font-bold text-leaf">
          {t("gb_soldCount", { count: fmtNum(product.sold_count ?? 0, 0) })}
        </p>
        {canOrder && (
          <div className="mt-auto flex flex-wrap gap-2 pt-3">
            <Button size="sm" variant="outline" onClick={() => add(product, 1)}>
              <ShoppingCart className="h-4 w-4" /> {t("gb_addToCart")}
            </Button>
            <Button
              size="sm"
              onClick={() => {
                add(product, 1);
                openCart("checkout");
              }}
            >
              {t("gb_buyNow")}
            </Button>
          </div>
        )}
      </div>
    </article>
  );
}

export function LandingPage() {
  const { t, fmtNum, lang } = useLang();
  const { user } = useAuth();
  const productsQ = useQuery({ queryKey: ["products", "landing"], queryFn: () => productsApi.list() });

  const products = productsQ.data || [];
  // v7.29: admin-created categories (live list) — their rows/tiles
  // appear only when they actually have products.
  const catsQ = useCategories();
  const extraCats = useMemo(
    () => (catsQ.data ?? []).filter((c) => !(c.name in CATEGORY_BUCKETS)),
    [catsQ.data]
  );
  // "Best Selling" = top 5 by REAL sold_count (>= 1 sold). No sales data
  // means no pill anywhere — never invented.
  const topSellers5 = useMemo(
    () =>
      [...products]
        .filter((p) => (p.sold_count ?? 0) >= 1)
        // D2: id tiebreak — equal sold_count must not reshuffle the
        // section between renders (JS sort is stable, but the input
        // order itself was only created_at-desc with no tiebreak).
        .sort((a, b) => (b.sold_count ?? 0) - (a.sold_count ?? 0) || b.id - a.id)
        .slice(0, 5),
    [products]
  );
  const bestSellerIds = useMemo(() => new Set(topSellers5.map((p) => p.id)), [topSellers5]);
  // "New Arrival" = newest 4 listings by created_at (id breaks ties —
  // the seed stamps all 10 at once, so a time window alone would light
  // up every card). Genuinely new listings still get the pill.
  const newArrivalIds = useMemo(
    () =>
      new Set(
        [...products]
          .filter((p) => p.created_at)
          .sort(
            (a, b) =>
              new Date(b.created_at!).getTime() - new Date(a.created_at!).getTime() ||
              b.id - a.id
          )
          .slice(0, 4)
          .map((p) => p.id)
      ),
    [products]
  );
  const districts = new Set(products.map((p) => p.district).filter(Boolean)).size;
  // Verified sellers, counted from the same products query — never invented.
  const verifiedSellers = new Set(
    products.filter((p) => p.farmer?.is_verified).map((p) => p.farmer?.id ?? p.farmer_name ?? p.id)
  ).size;

  const catRowRef = useRef<HTMLDivElement>(null);
  const scrollCats = (dir: 1 | -1) => {
    const el = catRowRef.current;
    if (el) el.scrollBy({ left: dir * 320, behavior: "smooth" });
  };

  // Trust strip — real counts only, no vanity stats. A card whose count is
  // zero is dropped entirely: "০ জন যাচাইকৃত বিক্রেতা" advertises an empty
  // marketplace, so the strip shrinks to the signals that actually have
  // something behind them.
  const trustCards = [
    { icon: <Handshake className="h-6 w-6" />, title: t("trust1"), sub: t("trust1s"), live: t("trustLiveProducts", { count: fmtNum(products.length, 0) }), count: products.length },
    { icon: <MapPin className="h-6 w-6" />, title: t("trust2"), sub: t("trust2s"), live: t("trustLiveDistricts", { count: fmtNum(districts, 0) }), count: districts },
    { icon: <QrCode className="h-6 w-6" />, title: t("trust3"), sub: t("trust3s"), live: t("lp_trustVerifiedSellers", { count: fmtNum(verifiedSellers, 0) }), count: verifiedSellers },
  ].filter((x) => x.count > 0);
  const trustCols = { 1: "sm:grid-cols-1", 2: "sm:grid-cols-2", 3: "sm:grid-cols-3" }[
    trustCards.length as 1 | 2 | 3
  ];

  // Top Selling = top 4 by REAL sold_count (>= 1 sold). sold_count is
  // computed from live orders, so a fresh demo has none and the section
  // is omitted rather than faked (same rule as the Best Selling pill).
  // Same ordered top-5 list as bestSellerIds, so desktop (4) and the
  // mobile 2-col grid (5) never disagree about who the best sellers are.
  const topSellers = useMemo(() => topSellers5.slice(0, 4), [topSellers5]);
  // Cheapest live listing, for the hero carousel's third slide.
  const cheapest = useMemo(
    () => (products.length > 0 ? [...products].sort((a, b) => a.price_per_unit - b.price_per_unit)[0] : null),
    [products]
  );
  // Category rows (GhorerBazar carousels): only categories that actually
  // have products, newest first, max 5 per row. v7.29: admin-created
  // categories get a row too, once they have products.
  const categoryRows = useMemo(() => {
    const newest5 = (items: Product[]) =>
      [...items].sort((a, b) => b.id - a.id).slice(0, 5);
    const base = CATEGORIES.filter((c) => c.key !== "all").map((c) => ({
      key: c.key as string,
      label: t(c.labelKey),
      items: newest5(products.filter((p) => productInCategory(p, c.key))),
    }));
    const extra = extraCats.map((c) => {
      const filter = categoryFilterValue(c);
      return {
        key: filter,
        label: c.name,
        items: newest5(products.filter((p) => productInCategory(p, filter))),
      };
    });
    return [...base, ...extra].filter((r) => r.items.length > 0);
  }, [products, extraCats, t]);

  // Hero carousel: three slides from REAL content (main promo, B2B, the
  // cheapest live listing). Auto-rotates every 6s; dots + square arrows
  // match the reference. The skeleton behind ProductImage means the hero
  // never paints as a blank dark-green rectangle (fix 7).
  const heroSlides = useMemo(() => {
    const slides: Array<{ key: string; title: ReactNode; text: string; cta: string; to: string }> = [
      { key: "main", title: <span dangerouslySetInnerHTML={{ __html: t("heroTitle") }} />, text: t("heroText"), cta: t("exploreMarket"), to: "/marketplace" },
      { key: "b2b", title: t("b2bTitle"), text: t("b2bText"), cta: t("b2bCta"), to: user ? "/dashboard" : "/register" },
    ];
    if (cheapest) {
      slides.push({
        key: "best",
        title: t("gb_heroBestPrice"),
        text: `${displayName(cheapest.name, lang)} — ৳${fmtNum(cheapest.price_per_unit)}/${unitLabel(cheapest.unit, lang)}`,
        cta: t("viewProduct"),
        to: `/marketplace/${cheapest.id}`,
      });
    }
    return slides;
  }, [t, fmtNum, lang, user, cheapest]);
  const [heroSlide, setHeroSlide] = useState(0);
  useEffect(() => {
    if (heroSlides.length <= 1) return;
    const id = window.setInterval(() => setHeroSlide((s) => (s + 1) % heroSlides.length), 6000);
    return () => window.clearInterval(id);
  }, [heroSlides.length]);
  const activeSlide = heroSlides[heroSlide % heroSlides.length];

  return (
    <div className="space-y-16 py-4">
      {/* Hero — GhorerBazar two-column split on desktop: auto-rotating
          carousel left (dark green, promo + orange pill CTA + dots +
          square arrows), static tall promo banner right (the bazaar
          photo). v7.29 (Maruf, 8 Dec): on mobile (below lg) there is
          JUST ONE banner — the photo banner below, shorter (240px) so
          the sections underneath start higher. No carousel, no dots /
          arrows on phone: the carousel painted as an empty photo banner
          with no text there. */}
      <section className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <div className="relative hidden min-h-[320px] overflow-hidden rounded-3xl bg-navgreen sm:min-h-[380px] lg:block" aria-roledescription="carousel" aria-label={t("gb_heroCarousel")}>
          <div key={activeSlide.key} className="relative flex h-full min-h-[320px] flex-col justify-center px-6 py-10 sm:min-h-[380px] sm:px-10">
            <span className="inline-flex w-fit items-center gap-2 rounded-full border border-white/25 bg-white/15 px-3.5 py-1.5 text-xs font-extrabold text-white">
              <span className="h-2 w-2 rounded-full bg-ghorange" />
              {t("heroEyebrow")}
            </span>
            <h1 className="mt-5 font-display text-4xl font-extrabold leading-[1.18] tracking-tight text-white sm:text-5xl [&_em]:not-italic [&_em]:text-ghorange">
              {activeSlide.title}
            </h1>
            <p className="mt-4 max-w-[560px] text-[15px] leading-[1.8] text-white/85 sm:text-[17px]">{activeSlide.text}</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <LinkButton to={activeSlide.to} size="lg">
                {activeSlide.cta} <ArrowRight className="h-4 w-4" />
              </LinkButton>
            </div>
          </div>
          {/* Square prev/next arrows + dot pagination, as on the reference. */}
          <div className="absolute bottom-5 right-5 flex items-center gap-2">
            <button
              type="button"
              onClick={() => setHeroSlide((s) => (s - 1 + heroSlides.length) % heroSlides.length)}
              aria-label={t("gb_scrollLeft")}
              className="grid h-9 w-9 place-items-center rounded-lg bg-white text-forest shadow-sm transition hover:bg-ghorange hover:text-white"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => setHeroSlide((s) => (s + 1) % heroSlides.length)}
              aria-label={t("gb_scrollRight")}
              className="grid h-9 w-9 place-items-center rounded-lg bg-white text-forest shadow-sm transition hover:bg-ghorange hover:text-white"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
          <div className="absolute bottom-7 left-6 flex gap-1.5 sm:left-10">
            {heroSlides.map((s, i) => (
              <button
                key={s.key}
                type="button"
                onClick={() => setHeroSlide(i)}
                aria-label={`${t("gb_heroCarousel")} ${fmtNum(i + 1, 0)}`}
                className={`h-2 rounded-full transition-all ${i === heroSlide % heroSlides.length ? "w-7 bg-ghorange" : "w-2 bg-white/50 hover:bg-white/80"}`}
              />
            ))}
          </div>
        </div>
        {/* Right static promo banner: the bazaar photo with the same
            eyebrow + headline + CTA as the old single hero. v7.29: on
            mobile this is the ONLY banner (the carousel is hidden below
            lg) and it is shorter (240px) so Featured Categories starts
            higher on a phone screen — headline + text + CTA stay fully
            visible, nothing cropped. */}
        <div className="relative min-h-[240px] overflow-hidden rounded-3xl bg-navgreen lg:min-h-[380px]">
          {/* ProductImage merges className onto its own RELATIVE wrapper,
              so "absolute inset-0" passed to it never takes the photo out
              of flow — the 240px wrapper pushed the headline + CTA below
              the banner (mobile hero painted as a bare photo, text
              floating underneath). The photo must live in a real
              absolute wrapper; the text div pins to the banner with its
              own min-height instead of h-full. */}
          <div className="absolute inset-0">
            <ProductImage src={HERO_PHOTO} alt={t("gb_heroAlt")} loading="eager" className="h-full w-full" />
          </div>
          <div className="absolute inset-0 bg-black/45" />
          <div className="relative flex min-h-[240px] flex-col justify-end p-5 sm:p-8 lg:min-h-[380px]">
            <h2 className="font-display text-2xl font-extrabold leading-snug text-white sm:text-3xl">{t("heroSideTitle")}</h2>
            <p className="mt-2 text-sm leading-relaxed text-white/85">{t("heroSideText")}</p>
            <div className="mt-5">
              <LinkButton to="/marketplace" size="lg">
                {t("exploreMarket")}{" "}<ArrowRight className="h-4 w-4" />
              </LinkButton>
            </div>
          </div>
        </div>
      </section>

      {/* Proof row — plain text, no cards */}
      <div className="-mt-6 flex flex-wrap gap-x-6 gap-y-2 text-[13px] font-semibold text-muted dark:text-nightmuted">
        <span className="inline-flex items-center gap-1.5">
          <Handshake className="h-4 w-4 text-ghorange" /> {t("proof1")}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <TrendingUp className="h-4 w-4 text-ghorange" /> {t("proof2")}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="h-4 w-4 text-ghorange" /> {t("proof3")}
        </span>
      </div>

      {/* Shop by category — centred heading, photo tiles. v7.28
          (GhorerBazar mobile): below lg the tiles are rounded-rectangle
          cards (not circles) in a swipeable snap row; desktop keeps the
          142px circles. Heading reads "Featured Categories" on phones. */}
      <section>
        <SectionHead
          center
          title={
            <>
              <span className="lg:hidden">{t("gb_featuredCategories")}</span>
              <span className="hidden lg:inline">{t("shopByCategory")}</span>
            </>
          }
          action={
            <div className="flex items-center gap-3 pb-1">
              <Link to="/marketplace" className="inline-flex items-center gap-1.5 text-sm font-bold text-ghorange hover:underline">
                {t("viewAll")}{" "}<ArrowRight className="h-4 w-4" />
              </Link>
              <span className="flex gap-2">
                <button
                  type="button"
                  onClick={() => scrollCats(-1)}
                  aria-label={t("gb_scrollLeft")}
                  className="grid h-9 w-9 place-items-center rounded-full border border-line bg-white text-forest shadow-sm hover:border-ghorange hover:text-ghorange dark:border-nightline dark:bg-nightcard dark:text-paper"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollCats(1)}
                  aria-label={t("gb_scrollRight")}
                  className="grid h-9 w-9 place-items-center rounded-full border border-line bg-white text-forest shadow-sm hover:border-ghorange hover:text-ghorange dark:border-nightline dark:bg-nightcard dark:text-paper"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              </span>
            </div>
          }
        />
        <div ref={catRowRef} className="no-scrollbar mt-5 flex snap-x gap-5 overflow-x-auto pb-1">
          {CATEGORIES.filter((c) => c.key !== "all").map((c) => {
            const photo = productPhoto(CATEGORY_PHOTO[c.key]);
            return (
              <Link key={c.key} to={`/marketplace?category=${c.key}`} className="group w-[120px] shrink-0 snap-start lg:w-[142px]">
                <ProductImage
                  src={photo}
                  // Defect 5 (SQA, 5 Dec): the tile image carried the
                  // category name as its alt, so the accessible name
                  // doubled the visible text ("সবজি সবজি"). Decorative
                  // now — the name is shown as text right below.
                  alt=""
                  showName={false}
                  className="h-[120px] w-[120px] rounded-[28px] object-cover shadow-card transition group-hover:opacity-90 lg:h-[142px] lg:w-[142px] lg:rounded-full"
                />
                <span className="mt-2 block text-center font-display text-base font-bold text-ink group-hover:text-ghorange dark:text-paper">
                  {t(c.labelKey)}
                </span>
              </Link>
            );
          })}
          {/* v7.29: admin-created categories get a tile too, once they
              have products — photo is the first product's real photo. */}
          {extraCats.map((c) => {
            const filter = categoryFilterValue(c);
            const first = products.find((p) => productInCategory(p, filter));
            if (!first) return null;
            return (
              <Link key={filter} to={`/marketplace?category=${filter}`} className="group w-[120px] shrink-0 snap-start lg:w-[142px]">
                <ProductImage
                  src={resolveProductImage(first)}
                  alt=""
                  showName={false}
                  className="h-[120px] w-[120px] rounded-[28px] object-cover shadow-card transition group-hover:opacity-90 lg:h-[142px] lg:w-[142px] lg:rounded-full"
                />
                <span className="mt-2 block text-center font-display text-base font-bold text-ink group-hover:text-ghorange dark:text-paper">
                  {c.name}
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Top Selling — GhorerBazar horizontal cards, 2 per row. Only when
          real orders exist (sold_count is computed from live orders).
          v7.28 (GhorerBazar mobile): below lg this is a 2-column grid of
          ProductCards with the orange "Best Selling" ribbon (the same
          top-5 by real sold_count); the cards carry the real price and
          NO discount badge — no product has a previous-price field, so
          no discount is ever invented. Desktop keeps the horizontal
          cards, unchanged. */}
      {topSellers.length > 0 && (
        <section>
          <SectionHead
            title={
              <>
                <span className="lg:hidden">{t("gb_topSellingProducts")}</span>
                <span className="hidden lg:inline">{t("gb_topSelling")}</span>
              </>
            }
            action={
              <Link to="/marketplace?sort=best" className="inline-flex items-center gap-1.5 pb-1 text-sm font-bold text-ghorange hover:underline">
                {t("viewAll")}{" "}<ArrowRight className="h-4 w-4" />
              </Link>
            }
          />
          <div className="mt-5 grid grid-cols-2 gap-3 lg:hidden">
            {topSellers5.map((p) => (
              <ProductCard key={p.id} product={p} bestSeller newArrival={newArrivalIds.has(p.id)} />
            ))}
          </div>
          <div className="mt-5 hidden gap-4 lg:grid lg:grid-cols-2 lg:gap-6">
            {topSellers.map((p) => (
              <TopSellingCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}

      {/* Category carousels — one row per category that has products,
          5 cards per row, heading + View All. */}
      {categoryRows.map(({ key, label, items }) => (
        <section key={key}>
          <SectionHead
            title={label}
            action={
              <Link to={`/marketplace?category=${key}`} className="inline-flex items-center gap-1.5 pb-1 text-sm font-bold text-ghorange hover:underline">
                {t("viewAll")}{" "}<ArrowRight className="h-4 w-4" />
              </Link>
            }
          />
          <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 lg:gap-6 xl:grid-cols-5">
            {items.map((p) => (
              <ProductCard key={p.id} product={p} bestSeller={bestSellerIds.has(p.id)} newArrival={newArrivalIds.has(p.id)} />
            ))}
          </div>
        </section>
      ))}

      {/* B2B + How it works — one slab, not two identical green slabs */}
      <section className="rounded-[28px] bg-navgreen px-6 py-10 text-white dark:bg-night sm:px-10">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div className="max-w-2xl">
            <span className="grid h-12 w-12 place-items-center rounded-2xl bg-white/10 text-ghorange">
              <Building2 className="h-6 w-6" />
            </span>
            <h2 className="mt-4 font-display text-2xl font-extrabold">{t("b2bTitle")}</h2>
            <p className="mt-2 text-[15px] leading-relaxed text-white/75">{t("b2bText")}</p>
          </div>
          <LinkButton to={user ? "/dashboard" : "/register"} size="lg" className="shrink-0 self-center">
            {t("b2bCta")} <ArrowRight className="h-4 w-4" />
          </LinkButton>
        </div>
        <div className="mt-10 border-t border-white/10 pt-8">
          <h2 className="font-display text-2xl font-extrabold">{t("howItWorksTitle")}</h2>
          <div className="mt-6 grid gap-6 md:grid-cols-3">
            {[
              { n: "1", title: t("step1Title"), text: t("step1Text") },
              { n: "2", title: t("step2Title"), text: t("step2Text") },
              { n: "3", title: t("step3Title"), text: t("step3Text") },
            ].map((s) => (
              <div key={s.n} className="rounded-3xl bg-white/10 p-5">
                <span className="grid h-10 w-10 place-items-center rounded-full bg-ghorange font-display text-lg font-extrabold text-white">
                  {s.n}
                </span>
                <h3 className="mt-3 font-display text-lg font-bold">{s.title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-white/75">{s.text}</p>
              </div>
            ))}
          </div>
          <Link to="/how-it-works" className="mt-6 inline-flex items-center gap-2 text-sm font-bold text-ghorange hover:underline">
            {t("navHowItWorks")} <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      {trustCards.length > 0 && (
        <section className={`grid gap-4 ${trustCols}`}>
          {trustCards.map((x) => (
            <div key={x.title} className="flex items-start gap-4 rounded-3xl border border-line bg-white p-5 shadow-card dark:border-nightline dark:bg-nightcard dark:shadow-none">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-ghorange/10 text-ghorange dark:bg-white/10">{x.icon}</span>
              <div>
                <h3 className="font-display font-bold text-ink dark:text-paper">{x.title}</h3>
                <p className="mt-1 text-[13px] leading-relaxed text-muted dark:text-nightmuted">{x.sub}</p>
                <p className="mt-2 text-[13px] font-extrabold text-ghorange">{x.live}</p>
              </div>
            </div>
          ))}
        </section>
      )}

    </div>
  );
}

// Representative crop per category for the photo tiles.
const CATEGORY_PHOTO: Record<string, string> = {
  veg: "টমেটো",
  fruit: "আম",
  grain: "চাল",
  other: "পাট",
};
