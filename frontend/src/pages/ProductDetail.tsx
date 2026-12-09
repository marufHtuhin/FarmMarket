import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, BadgeCheck, Minus, Plus, ShoppingCart, Handshake, Zap } from "lucide-react";
import { productsApi, pricesApi } from "../services/api";
import { useLang } from "../i18n/LanguageContext";
import { useAuth } from "../contexts/AuthContext";
import { useCart } from "../contexts/CartContext";
import { cropCat, cropId, displayName, districtName, englishName, farmDisplayName, resolveProductImage } from "../utils/crops";
import { apiErrorMessage, unitLabel } from "../utils/format";
import { hubLabel, sourceLabel, sourceText, marketNameLabel } from "../utils/priceLabels";
import { PriceLabelBadge } from "../components/PriceBadge";
import { Button, LinkButton, Card, EmptyState, ErrorState, Spinner } from "../components/ui/core";
import { Badge } from "../components/ui/misc";
import { ProductImage } from "../components/ui/ProductImage";
import { ProductCard } from "../components/ProductCard";
import { OfferModal } from "../components/OfferModal";
import { MessageButton } from "../components/MessageButton";

export function ProductDetailPage() {
  const { id } = useParams<{ id: string }>();
  const productId = Number(id);
  const { t, fmtNum, lang } = useLang();
  const { user } = useAuth();
  const { add, openCheckout } = useCart();
  const [offerOpen, setOfferOpen] = useState(false);
  const [selectedImage, setSelectedImage] = useState(0);
  const [qty, setQty] = useState(1);
  const [tab, setTab] = useState<"desc" | "reviews">("desc");

  // GET /products/{id} is in the shared contract; fall back to the list if the
  // backend has not shipped it yet.
  const q = useQuery({
    queryKey: ["product", productId],
    queryFn: async () => {
      try {
        return await productsApi.get(productId);
      } catch (e) {
        const status = (e as { response?: { status?: number } }).response?.status;
        if (status === 404) {
          const list = await productsApi.list();
          const found = list.find((p) => p.id === productId);
          if (found) return found;
        }
        throw e;
      }
    },
    enabled: Number.isFinite(productId),
    retry: false,
  });

  const pricesQ = useQuery({
    queryKey: ["prices", q.data?.name],
    queryFn: () => pricesApi.list({ product_name: q.data?.name }),
    enabled: !!q.data?.name,
    retry: false,
  });

  // N7 (SQA, 4 Dec): the comparison above reads the old PriceRecord
  // table, which has no row for most products — while the prices page
  // shows hub prices from PriceObservation for the same crop. Fetch the
  // same /prices/latest source the prices page uses as the fallback, so
  // the comparison is never empty when the hub has a price. The hub row
  // carries its real/demo label honestly (PriceLabelBadge below); a real
  // PriceRecord still wins when one exists (D2).

  const crop = q.data?.name ? cropId(q.data.name) : null;
  const hubLatestQ = useQuery({
    queryKey: ["prices-latest", crop],
    queryFn: () => pricesApi.latest({ crop: crop! }),
    enabled: !!crop,
    retry: false,
  });

  // Public delivery-partner directory is NOT shown on the product page:
  // GhorerBazar has no delivery-charge block here — the charge lives at
  // checkout. (Partners are still managed under /admin/delivery-partners.)

  // Related products: same category, excluding this one, max 4 — from the
  // cached products list, no extra request on a warm cache.
  const relatedQ = useQuery({ queryKey: ["products"], queryFn: () => productsApi.list() });
  const related = useMemo(() => {
    if (!q.data) return [];
    return (relatedQ.data || [])
      .filter((r) => r.id !== q.data!.id && cropCat(r.name) === cropCat(q.data!.name))
      .sort((a, b) => b.id - a.id)
      .slice(0, 4);
  }, [relatedQ.data, q.data]);

  // Photo gallery: listing image first, then any attached images, de-duplicated.
  // resolveProductImage remaps the old Unsplash URLs to the correct local
  // photos and ignores any other remote URL — no CDN at runtime.
  const gallery = useMemo(() => {
    const p = q.data;
    if (!p) return [];
    const urls: string[] = [];
    const push = (u?: string | null) => {
      if (u && !urls.includes(u)) urls.push(u);
    };
    push(resolveProductImage(p));
    (p.images || []).forEach((im) => push(im.url));
    return urls;
  }, [q.data]);

  if (q.isLoading) return <Spinner label={t("loading")} />;
  if (q.isError) return <ErrorState message={apiErrorMessage(q.error, t)} onRetry={() => q.refetch()} />;
  const p = q.data;
  if (!p) return <EmptyState title={t("productNotFound")} action={<LinkButton to="/marketplace" variant="secondary">{t("back")}</LinkButton>} />;

  const activeImage = gallery[Math.min(selectedImage, gallery.length - 1)];
  const marketPrices = (pricesQ.data || []).filter((r) => r.product_name.toLowerCase() === p.name.toLowerCase());
  // D2 (SQA, 4 Dec): the "market price" line must only ever show a REAL
  // record. Demo records are seeded once from the product price and never
  // re-synced, so on a long-lived DB they drifted (tomato ৳40 vs ৳38) and
  // the same product showed two prices. With no real record the section
  // honestly shows "no prices" instead of a stale demo number.
  const latestMarket = marketPrices
    .filter((r) => r.label === "real")
    .filter((r) => r.recorded_at)
    .sort((a, b) => new Date(b.recorded_at || 0).getTime() - new Date(a.recorded_at || 0).getTime())[0];

  // Hub fallback (N7): the product's own district hub first, then any
  // other hub with a price for this crop. The row's label (real/demo)
  // is shown with it — a demo hub price is never presented as a real
  // market price.
  const hubRows = (hubLatestQ.data?.prices || []).filter((r) => r.crop.toLowerCase() === crop);
  const districtHub = (p.farmer?.district || p.district || "").toLowerCase();
  const hubMarket =
    hubRows.find((r) => r.hub.toLowerCase() === districtHub) || hubRows[0] || null;
  // N4: the demo badge next to the hub price already says "ডেমো" — a demo
  // source text would repeat it, so it is omitted (sourceText).
  const hubSourceText = hubMarket ? sourceText(t, hubMarket.source, hubMarket.label) : null;

  return (
    <div>
      {/* Breadcrumb: Home / বাজার / product (GhorerBazar product page). */}
      <nav aria-label="breadcrumb" className="mb-4 flex flex-wrap items-center gap-1.5 text-sm font-semibold text-muted dark:text-nightmuted">
        <Link to="/" className="hover:text-ghorange">
          {t("home")}
        </Link>
        <span className="text-muted/60">/</span>
        <Link to="/marketplace" className="hover:text-ghorange">
          {t("freshMarket")}
        </Link>
        <span className="text-muted/60">/</span>
        <span className="text-ink dark:text-paper">{displayName(p.name, lang)}</span>
      </nav>
      <div className="rounded-3xl bg-white p-4 dark:bg-night sm:p-6">
        <div className="grid gap-6 lg:grid-cols-2">
          <div>
            <ProductImage src={activeImage} alt={displayName(p.name, lang)} className="h-72 w-full rounded-3xl object-cover sm:h-96" />
            {gallery.length > 1 && (
              <div className="mt-3 flex gap-3">
                {gallery.map((src, i) => (
                  <button
                    key={src}
                    type="button"
                    onClick={() => setSelectedImage(i)}
                    aria-label={`${displayName(p.name, lang)} ${fmtNum(i + 1, 0)}`}
                    className={`overflow-hidden rounded-xl ring-2 transition ${i === Math.min(selectedImage, gallery.length - 1) ? "ring-ghorange" : "ring-transparent hover:ring-line"}`}
                  >
                    <ProductImage src={src} alt="" showName={false} className="h-16 w-16 object-cover sm:h-20 sm:w-20" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="min-w-0">
            <h1 className="font-display text-2xl font-extrabold text-forest dark:text-paper sm:text-[28px]">{displayName(p.name, lang)}</h1>
            {englishName(p.name) && englishName(p.name) !== displayName(p.name, lang) && (
              <p className="mt-1 text-sm font-semibold text-muted dark:text-nightmuted">{englishName(p.name)}</p>
            )}
            {/* Bold orange price row (~24px). No Save pill: no old price
                exists, so no discount is ever shown. */}
            <p className="mt-2 flex items-baseline gap-1">
              <span className="text-2xl font-extrabold leading-none text-ghorange">
                ৳{fmtNum(p.price_per_unit)}
              </span>
              <span className="text-sm font-semibold text-muted dark:text-nightmuted">
                /{unitLabel(p.unit, lang)}
              </span>
            </p>
            {/* Seller chip: name + verified badge + district. */}
            <p className="mt-3 flex flex-wrap items-center gap-2 text-sm">
              <span className="font-bold text-muted dark:text-nightmuted">{t("gb_seller")}:</span>
              <b className="text-ink dark:text-paper">{p.farmer?.name || p.farmer_name || "—"}</b>
              {p.farmer?.is_verified && (
                <Badge tone="green">
                  <BadgeCheck className="h-3.5 w-3.5" /> {t("farmerVerified")}
                </Badge>
              )}
              <span className="text-muted dark:text-nightmuted">· {districtName(p.farmer?.district || p.district, lang)}</span>
              {p.farm?.name && <span className="text-muted dark:text-nightmuted">· {farmDisplayName(p.farm, lang)}</span>}
            </p>
            {p.description && <p className="mt-4 leading-relaxed text-muted dark:text-nightmuted">{p.description}</p>}
            <p className="mt-4 text-sm">
              {t("available")}:{" "}<b>{fmtNum(p.quantity)} {unitLabel(p.unit, lang)}</b>
              {p.harvest_date && (
                <>
                  {" · "}
                  {t("harvestDate")}:{" "}<b>{p.harvest_date}</b>
                </>
              )}
            </p>

            {/* Qty stepper + 2x2 actions. The stepper presets the quantity
                added to the cart by Add to Cart / Buy Now (single-item
                checkout goes through the cart, not a separate modal).
                Guests can add to the cart too (audit v6 P0-3, same as the
                cards); checkout prompts sign-in, and Buy Now opens that
                checkout. Offer / Message stay buyer-only. */}
            {(user === null || user?.role === "buyer") && p.quantity > 0 && (p.farmer_id ?? p.farmer?.id) && (
              <div className="mt-5">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-sm font-bold text-ink dark:text-paper">{t("orderQuantity")}:</span>
                  <span className="inline-flex items-center rounded-full border border-line bg-white dark:border-nightline dark:bg-nightcard">
                    <button
                      type="button"
                      aria-label={t("gb_decreaseQty")}
                      disabled={qty <= 1}
                      onClick={() => setQty((v) => Math.max(1, v - 1))}
                      className="grid h-10 w-10 place-items-center rounded-full text-forest disabled:opacity-40 dark:text-paper"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="min-w-10 text-center text-base font-extrabold text-ink dark:text-paper">
                      {fmtNum(qty)}
                    </span>
                    <button
                      type="button"
                      aria-label={t("gb_increaseQty")}
                      disabled={qty >= p.quantity}
                      onClick={() => setQty((v) => Math.min(p.quantity, v + 1))}
                      className="grid h-10 w-10 place-items-center rounded-full text-forest disabled:opacity-40 dark:text-paper"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </span>
                  <span className="text-sm font-bold text-ghorange">
                    {t("total")}: ৳{fmtNum(qty * p.price_per_unit)}
                  </span>
                </div>
                {/* Two main actions, both solid orange (GhorerBazar): Add
                    to Cart adds the chosen qty to the real cart; Buy Now
                    adds it and opens cart checkout immediately. Offer /
                    Message are real features, so they stay below as
                    secondary text links — buyer-only. */}
                <div className="mt-4 grid grid-cols-2 gap-3">
                  <Button size="lg" onClick={() => add(p, qty)}>
                    <ShoppingCart className="h-4 w-4" /> {t("gb_addToCart")}
                  </Button>
                  <Button
                    size="lg"
                    onClick={() => {
                      add(p, qty);
                      openCheckout();
                    }}
                  >
                    <Zap className="h-4 w-4" /> {t("gb_buyNow")}
                  </Button>
                </div>
                {user?.role === "buyer" && (
                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                    <Button variant="ghost" size="sm" onClick={() => setOfferOpen(true)}>
                      <Handshake className="h-4 w-4" /> {t("makeOffer")}
                    </Button>
                    <MessageButton
                      variant="ghost"
                      size="sm"
                      otherUserId={(p.farmer_id ?? p.farmer?.id) as number}
                      listingId={p.id}
                      label={t("messageFarmer")}
                    />
                  </div>
                )}
              </div>
            )}
            {/* Sold out: the action area never goes blank (audit v6 P1-6). */}
            {(user === null || user?.role === "buyer") && p.quantity === 0 && (
              <div className="mt-5">
                <Button size="lg" className="w-full" disabled>
                  {t("stockOut")}
                </Button>
              </div>
            )}
            {/* Role-appropriate hint instead of a blank action area
                (audit v6 P1-8): farmers see their own listing (or that
                buying is buyer-only); transporters/admins get one line. */}
            {user?.role === "farmer" && (
              <div className="mt-5 rounded-2xl bg-cream px-4 py-3 text-sm dark:bg-white/5">
                {(p.farmer_id ?? p.farmer?.id) === user.id ? (
                  <p className="font-bold text-ink dark:text-paper">
                    {t("detailOwnProduct")} —{" "}
                    <Link to="/listings/mine" className="text-ghorange hover:underline">
                      {t("navListings")}
                    </Link>
                  </p>
                ) : (
                  <p className="font-bold text-ink dark:text-paper">
                    {t("detailBuyerOnly")} — {t("detailFarmerHint")}
                  </p>
                )}
              </div>
            )}
            {(user?.role === "transporter" || user?.role === "admin") && (
              <div className="mt-5 rounded-2xl bg-cream px-4 py-3 text-sm dark:bg-white/5">
                <p className="font-bold text-ink dark:text-paper">{t("detailBuyerOnly")}</p>
              </div>
            )}

            <Card className="mt-5 p-4">
              <h2 className="font-display font-bold text-forest dark:text-paper">{t("marketComparison")}</h2>
              {latestMarket ? (
                <p className="mt-2 text-sm">
                  {t("marketPrice")}: <b>৳{fmtNum(latestMarket.price_per_unit)}/{unitLabel(latestMarket.unit, lang)}</b>{" "}
                  <span className="text-muted dark:text-nightmuted">
                    ({marketNameLabel(t, lang, latestMarket.market_name, latestMarket.district)} · {t("source")}: {sourceLabel(t, latestMarket.source)})
                  </span>
                </p>
              ) : hubMarket ? (
                <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                  {t("marketPrice")}:{" "}<b>৳{fmtNum(hubMarket.price)}/{unitLabel(hubMarket.unit, lang)}</b>{" "}
                  <span className="text-muted dark:text-nightmuted">
                    ({[hubLabel(t, hubMarket.hub, hubMarket.hub), hubSourceText ? `${t("source")}: ${hubSourceText}` : null].filter(Boolean).join(" · ")})
                  </span>
                  <PriceLabelBadge label={hubMarket.label} />
                </p>
              ) : (
                <p className="mt-2 text-sm text-muted dark:text-nightmuted">{t("noPrices")}</p>
              )}
              <p className="mt-3 text-xs text-muted dark:text-nightmuted">{t("priceNotice")}</p>
            </Card>

          </div>
        </div>
      </div>

      {/* Description / Reviews tabs. No reviews data exists anywhere in the
          app, so Reviews shows an honest empty state — never fabricated. */}
      <div className="mt-6 rounded-3xl border border-line bg-white p-5 shadow-card dark:border-nightline dark:bg-nightcard dark:shadow-none sm:p-6">
        <div className="flex gap-2 border-b border-line pb-3 dark:border-nightline" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "desc"}
            onClick={() => setTab("desc")}
            className={`rounded-full px-4 py-2 text-sm font-bold ${tab === "desc" ? "bg-ghorange text-white" : "text-muted hover:text-forest dark:text-nightmuted dark:hover:text-paper"}`}
          >
            {t("gb_description")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "reviews"}
            onClick={() => setTab("reviews")}
            className={`rounded-full px-4 py-2 text-sm font-bold ${tab === "reviews" ? "bg-ghorange text-white" : "text-muted hover:text-forest dark:text-nightmuted dark:hover:text-paper"}`}
          >
            {t("gb_reviews")}
          </button>
        </div>
        {tab === "desc" ? (
          <p className="mt-4 leading-relaxed text-muted dark:text-nightmuted">
            {p.description || t("gb_noDescription")}
          </p>
        ) : (
          <div className="mt-4">
            <p className="font-display text-lg font-bold text-ink dark:text-paper">{t("gb_noReviews")}</p>
            <p className="mt-1 text-sm text-muted dark:text-nightmuted">{t("gb_noReviewsHint")}</p>
          </div>
        )}
      </div>

      {/* Related products: same category, excluding this one, 4 per row.
          Omitted when the category has no other listing. */}
      {related.length > 0 && (
        <section className="mt-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 className="font-display text-[28px] font-extrabold leading-tight text-ink dark:text-paper">
              {t("gb_relatedProducts")}
              <span className="mt-2 block h-1 w-12 rounded-full bg-ghorange" aria-hidden />
            </h2>
            <Link to={`/marketplace?category=${cropCat(p.name)}`} className="inline-flex items-center gap-1.5 pb-1 text-sm font-bold text-ghorange hover:underline">
              {t("viewAll")}{" "}<ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 lg:gap-6">
            {related.map((r) => (
              <ProductCard key={r.id} product={r} />
            ))}
          </div>
        </section>
      )}
      <OfferModal open={offerOpen} onClose={() => setOfferOpen(false)} product={p} />
    </div>
  );
}
