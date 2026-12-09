import { useState } from "react";
import { Link } from "react-router-dom";
import { Handshake, MapPin, ShoppingCart } from "lucide-react";
import type { Product } from "../services/api";
import { useLang } from "../i18n/LanguageContext";
import { useAuth } from "../contexts/AuthContext";
import { useCart } from "../contexts/CartContext";
import { displayName, districtName, resolveProductImage } from "../utils/crops";
import { unitLabel } from "../utils/format";
import { Button } from "./ui/core";
import { ProductImage } from "./ui/ProductImage";
import { OfferModal } from "./OfferModal";

/**
 * Product card, GhorerBazar anatomy: white card with a 1px light-grey
 * border, 8px radius and a soft shadow; square-ish photo; "Best Selling"
 * orange pill top-left (only when the parent marks this product a top
 * seller from REAL sold_count data), "New Arrival" pill (only when the
 * parent marks this product one of the newest 4 by created_at — the
 * prop is the rule; without it, a 3-day fallback applies so a fresh
 * seed never lights up every card), weight badge (white pill, top
 * right), bold ORANGE price, and a full-width white button with an orange
 * border that adds the product to the real cart (CartContext).
 *
 * Deliberately absent: no discount/Save pill or struck old price — the
 * Product type carries no previous-price field, so no discount is ever
 * invented. No stars, no description, no emoji. The seller name IS
 * shown (v7): a card without one reads like a catalogue photo.
 *
 * The action button adds to the real cart (CartContext) — it does NOT
 * open any order modal (the old OrderModal was deleted in v5); the
 * single-item path is ProductDetail BUY NOW → cart checkout. Guests
 * can add to the cart too — checkout prompts sign-in. Offers stay
 * buyer-only.
 */
export function ProductCard({ product, bestSeller = false, newArrival }: { product: Product; bestSeller?: boolean; newArrival?: boolean }) {
  const { t, fmtNum, lang } = useLang();
  const { user } = useAuth();
  const { add } = useCart();
  const [offerOpen, setOfferOpen] = useState(false);

  const imgSrc = resolveProductImage(product);
  const sellerName = product.farmer?.name || product.farmer_name || "";
  const lowStock = product.quantity > 0 && product.quantity <= 5;
  // "New Arrival" = one of the newest 4 listings by created_at (parent
  // passes the prop, mirroring the bestSeller pattern). Without the prop,
  // fall back to a tight 3-day window — the old 14-day rule lit up all
  // 10 seed products at once, which is exactly the noise Maruf flagged.
  const isNew =
    newArrival ??
    (!!product.created_at &&
      Date.now() - new Date(product.created_at).getTime() < 3 * 24 * 60 * 60 * 1000);

  return (
    <article className="flex flex-col overflow-hidden rounded-lg border border-black/10 bg-white shadow-card transition-shadow hover:shadow-lift dark:border-nightline dark:bg-nightcard dark:shadow-none dark:hover:shadow-none">
      <Link to={`/marketplace/${product.id}`} className="relative block aspect-[4/3] shrink-0 overflow-hidden bg-cream">
        <ProductImage
          src={imgSrc}
          alt={displayName(product.name, lang)}
          className="absolute inset-0 h-full w-full object-cover"
        />
        <span className="absolute left-2.5 top-2.5 flex flex-col items-start gap-1.5">
          {bestSeller && (
            <span className="rounded-full bg-ghorange px-2.5 py-1 text-[11px] font-extrabold text-white shadow-sm">
              {t("gb_bestSelling")}
            </span>
          )}
          {isNew && (
            <span className="rounded-full border border-ghorange bg-white px-2.5 py-1 text-[11px] font-extrabold text-ghorange shadow-sm">
              {t("gb_newArrival")}
            </span>
          )}
          {lowStock && (
            <span className="rounded-full bg-red-600 px-2.5 py-1 text-[11px] font-extrabold text-white shadow-sm">
              {t("lowStock")}
            </span>
          )}
          {product.quantity === 0 && (
            <span className="rounded-full bg-ink px-2.5 py-1 text-[11px] font-extrabold text-white shadow-sm">
              {t("stockOut")}
            </span>
          )}
        </span>
        <span className="absolute right-2.5 top-2.5 rounded-full border border-black/10 bg-white px-2.5 py-1 text-[11px] font-bold text-forest shadow-sm">
          {unitLabel(product.unit, lang)}
        </span>
      </Link>
      <div className="flex flex-1 flex-col p-4">
        <Link to={`/marketplace/${product.id}`}>
          <h3 className="line-clamp-2 text-base font-bold leading-snug text-forest hover:text-ghorange dark:text-paper">
            {displayName(product.name, lang)}
          </h3>
        </Link>
        {/* Seller name on the card (v7): the detail page already shows
            it — a card without a seller reads like a catalogue photo. */}
        {sellerName && (
          <p className="mt-1 truncate text-xs font-semibold text-muted dark:text-nightmuted">
            {t("gb_seller")}:{" "}{sellerName}
          </p>
        )}
        <p className="mt-2 flex items-baseline gap-1">
          <span className="text-[17px] font-extrabold leading-none text-ghorange">
            ৳{fmtNum(product.price_per_unit)}
          </span>
          <span className="text-xs font-semibold text-muted dark:text-nightmuted">
            /{unitLabel(product.unit, lang)}
          </span>
        </p>
        <p className="mt-1.5 flex items-center gap-1 text-xs text-muted dark:text-nightmuted">
          <MapPin className="h-3 w-3 shrink-0" />
          <span className="truncate">{districtName(product.district, lang)}</span>
        </p>
        {(user === null || user?.role === "buyer") && product.quantity > 0 && (
          <div className="mt-3 flex flex-col gap-2">
            <Button className="h-11 w-full whitespace-nowrap" variant="outline" size="md" onClick={() => add(product, 1)}>
              <ShoppingCart className="h-4 w-4" /> {t("gb_addToCart")}
            </Button>
            {user?.role === "buyer" && (
              <Button className="w-full" variant="ghost" size="sm" onClick={() => setOfferOpen(true)}>
                <Handshake className="h-4 w-4" /> {t("makeOffer")}
              </Button>
            )}
          </div>
        )}
        {/* Sold out: the action area never goes blank — a disabled button
            says so in the UI's language (audit v6 P1-6). */}
        {(user === null || user?.role === "buyer") && product.quantity === 0 && (
          <div className="mt-3">
            <Button className="h-11 w-full whitespace-nowrap" variant="outline" size="md" disabled>
              {t("stockOut")}
            </Button>
          </div>
        )}
      </div>
      <OfferModal open={offerOpen} onClose={() => setOfferOpen(false)} product={product} />
    </article>
  );
}
