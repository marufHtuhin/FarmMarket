import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, Loader2, Minus, Plus, ShoppingCart, Trash2, X } from "lucide-react";
import { useCart, type CartLine } from "../../contexts/CartContext";
import { useAuth } from "../../contexts/AuthContext";
import { useLang } from "../../i18n/LanguageContext";
import { ordersApi } from "../../services/api";
import { displayName, resolveProductImage } from "../../utils/crops";
import { apiErrorMessage, unitLabel } from "../../utils/format";
import { Button } from "../ui/core";
import { Field, Input, Textarea } from "../ui/fields";
import { ProductImage } from "../ui/ProductImage";

/** Cash on Delivery is the only payment method: recorded on the order,
 *  no gateway is called. A selector for one option would be noise, so
 *  checkout states the method instead of offering a choice. The checkout
 *  endpoint hard-codes payment_method="cod" server-side. */

function lineImage(line: CartLine): string {
  return resolveProductImage(line.product) || "";
}

/** Client-side weight for the fee QUOTE only (display): kg-unit lines sum
 *  their quantity, any other unit counts 1 kg per unit — the same rule
 *  the server applies when it computes the real fee at checkout. */
export function cartWeightKg(lines: CartLine[]): number {
  return lines.reduce((s, l) => s + (String(l.product.unit || "kg").toLowerCase() === "kg" ? l.qty : l.qty * 1), 0);
}

/** Normalize a typed mobile to 01XXXXXXXXX (strips spaces, dashes and a
 *  +880/880 prefix); returns the digits when it cannot be a BD mobile. */
export function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 13 && digits.startsWith("880")) return `0${digits.slice(3)}`;
  return digits;
}

export function isValidPhone(raw: string): boolean {
  const digits = normalizePhone(raw);
  return digits.length === 11 && digits.startsWith("01");
}

/** Header cart button: orange count badge, hidden when the cart is empty.
 *  v7.12 (Maruf, 4 Dec): farmers (= sellers) and admins cannot order,
 *  so they get no cart button at all — the backend also 403s their
 *  POST /orders and /orders/checkout. v7.15 (SQA D12a): transporters
 *  cannot order either, so they get no cart button. Only buyers and
 *  guests see it. */
export function CartButton() {
  const { count, openCart } = useCart();
  const { user } = useAuth();
  const { t } = useLang();
  if (user?.role === "farmer" || user?.role === "admin" || user?.role === "transporter") return null;
  return (
    <button
      type="button"
      onClick={() => openCart("cart")}
      aria-label={t("cartTitle")}
      className="relative grid h-10 w-10 shrink-0 place-items-center rounded-full text-ink hover:bg-ghorange/10 dark:text-paper dark:hover:bg-white/10"
    >
      <ShoppingCart className="h-5 w-5" />
      {count > 0 && (
        <span className="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-ghorange px-1 text-[10px] font-extrabold text-white">
          {count > 99 ? "99+" : count}
        </span>
      )}
    </button>
  );
}

/** Bottom offset that clears the fixed bottom tab bar (60px + home-indicator
 *  safe area) with a 4px gap — the cart bar stacks ABOVE the tab bar
 *  instead of covering it. v7.11: both were `fixed bottom-0 z-40` and the
 *  bar renders after the tab bar in the DOM, so it painted over the whole
 *  tab bar — after adding to cart the menu vanished (only ~13px of icon
 *  tops peeked above the bar). */
export const CART_BAR_STACKED_BOTTOM = "bottom-[calc(4rem+env(safe-area-inset-bottom))]";

/** The sticky cart bar shows only on the public shopping pages (landing /
 *  marketplace / product detail) while the cart is non-empty — never
 *  inside dashboards. Shared by the bar itself and by the back-to-top
 *  button, which must sit above it (v7.26: the floating pill is gone).
 *  v7.12 (Maruf, 4 Dec): farmers (= sellers) and admins cannot order,
 *  so the bar never shows for them even with a stale cart in storage.
 *  v7.15 (SQA D12a): same for transporters — they cannot order either. */
export function useCartBarVisible() {
  const { count } = useCart();
  const { user } = useAuth();
  const { pathname } = useLocation();
  if (user?.role === "farmer" || user?.role === "admin" || user?.role === "transporter") return false;
  const isShopping = pathname === "/" || pathname.startsWith("/marketplace");
  return count > 0 && isShopping;
}

/** Mobile sticky cart bar: count + subtotal, tap opens the drawer. Only
 *  on the public shopping pages (landing / marketplace / product detail)
 *  and only while the cart is non-empty — never inside dashboards.
 *  `bottomClass` stacks it above the bottom tab bar when the tab bar is
 *  present (logged-in users); guests have no tab bar, so it stays at
 *  bottom-0 for them. */
export function MobileCartBar({ bottomClass }: { bottomClass: string }) {
  const { count, subtotal, openCart } = useCart();
  const { t, fmtNum, lang } = useLang();
  const visible = useCartBarVisible();
  if (!visible) return null;
  return (
    <button
      type="button"
      onClick={() => openCart("cart")}
      aria-label={t("cartTitle")}
      className={`fixed inset-x-0 ${bottomClass} z-40 flex items-center justify-between gap-3 bg-ghorange px-4 py-3 text-sm font-bold text-white shadow-lift lg:hidden`}
    >
      <span className="inline-flex items-center gap-2">
        <ShoppingCart className="h-5 w-5" />
        {t("cartItems", { count: fmtNum(count, 0) })}
      </span>
      <span>
        {t("cartSubtotal")}: ৳{fmtNum(subtotal)}
      </span>
    </button>
  );
}

function LineRow({ line, onNavigate }: { line: CartLine; onNavigate: () => void }) {
  const { setQty, remove } = useCart();
  const { t, fmtNum, lang } = useLang();
  const p = line.product;
  return (
    <li className="flex gap-3 border-b border-line pb-4 last:border-b-0 dark:border-nightline">
      <Link to={`/marketplace/${p.id}`} onClick={onNavigate} className="shrink-0">
        <ProductImage src={lineImage(line)} alt={displayName(p.name, lang)} className="h-16 w-16 rounded-xl object-cover" />
      </Link>
      <div className="min-w-0 flex-1">
        <Link to={`/marketplace/${p.id}`} onClick={onNavigate} className="line-clamp-2 text-sm font-bold leading-snug text-ink hover:text-ghorange dark:text-paper">
          {displayName(p.name, lang)}
        </Link>
        <p className="mt-0.5 text-xs font-semibold text-muted dark:text-nightmuted">
          ৳{fmtNum(p.price_per_unit)}/{unitLabel(p.unit, lang)}
        </p>
        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="inline-flex items-center rounded-full border border-line bg-white dark:border-nightline dark:bg-nightcard">
            <button
              type="button"
              aria-label={t("gb_decreaseQty")}
              disabled={line.qty <= 1}
              onClick={() => setQty(p.id, line.qty - 1)}
              className="grid h-8 w-8 place-items-center rounded-full text-forest disabled:opacity-40 dark:text-paper"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <span className="min-w-8 text-center text-sm font-extrabold text-ink dark:text-paper">
              {fmtNum(line.qty)}
            </span>
            <button
              type="button"
              aria-label={t("gb_increaseQty")}
              disabled={line.qty >= p.quantity}
              onClick={() => setQty(p.id, line.qty + 1)}
              className="grid h-8 w-8 place-items-center rounded-full text-forest disabled:opacity-40 dark:text-paper"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </span>
          <b className="text-sm font-extrabold text-ghorange">৳{fmtNum(line.qty * p.price_per_unit)}</b>
        </div>
      </div>
      <button
        type="button"
        onClick={() => remove(p.id)}
        aria-label={`${t("cartRemove")} ${displayName(p.name, lang)}`}
        className="grid h-8 w-8 shrink-0 place-items-center self-start rounded-full text-muted hover:bg-red-50 hover:text-red-700 dark:text-nightmuted dark:hover:bg-white/10 dark:hover:text-red-400"
      >
        <Trash2 className="h-4 w-4" />
      </button>
    </li>
  );
}

/** Right slide-in cart drawer: lines, checkout (address + phone + delivery
 *  zone + fee breakdown), and the post-order confirmation. Checkout is ONE
 *  server call (POST /api/v1/orders/checkout): the fee is computed
 *  server-side, one fee per checkout, and the whole checkout is atomic —
 *  a failure leaves the cart untouched. */
export function CartDrawer() {
  const { lines, count, subtotal, drawerOpen, drawerView, setDrawerView, closeCart, remove, clear, revalidate, revalidating } = useCart();
  const { t, fmtNum, lang } = useLang();
  const { user } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [address, setAddress] = useState("");
  const [addressTouched, setAddressTouched] = useState(false);
  const [zone, setZone] = useState<"dhaka" | "outside">("dhaka");
  const [phone, setPhone] = useState("");
  const [phoneTouched, setPhoneTouched] = useState(false);
  const [guestName, setGuestName] = useState("");
  const [guestNameTouched, setGuestNameTouched] = useState(false);
  const [feeQuote, setFeeQuote] = useState<number | null>(null);
  const [feeLoading, setFeeLoading] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [placedSummary, setPlacedSummary] = useState<{
    orderIds: number[];
    subtotal: number;
    deliveryFee: number;
    total: number;
  } | null>(null);
  const [placeError, setPlaceError] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);
  const [revalidateNotes, setRevalidateNotes] = useState<string[]>([]);

  const weightKg = cartWeightKg(lines);
  const phoneValid = isValidPhone(phone);
  const guestNameValid = user != null || guestName.trim().length >= 2;

  // Delivery-charge quote (display only): refetch when the zone or the
  // cart weight changes. The real fee is computed by the server at
  // checkout — this number is never sent with the order.
  useEffect(() => {
    if (!drawerOpen || lines.length === 0) {
      setFeeQuote(null);
      setFeeLoading(false);
      return;
    }
    let cancelled = false;
    setFeeLoading(true);
    ordersApi
      .deliveryFeeQuote(zone, weightKg)
      .then((q) => {
        if (!cancelled) {
          setFeeQuote(q.delivery_fee);
          setFeeLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFeeQuote(null);
          setFeeLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [drawerOpen, zone, weightKg, lines.length]);

  // A fresh open always starts from the cart view (or the requested view);
  // the success screen never survives a close.
  useEffect(() => {
    if (!drawerOpen) {
      setPlacedSummary(null);
      setPlaceError("");
      setConfirmClear(false);
      setRevalidateNotes([]);
      setAddressTouched(false);
      setPhoneTouched(false);
    }
  }, [drawerOpen]);

  // Checkout revalidation (audit v6 P0-4): opening checkout refetches
  // every line's live price + stock, so the subtotal shown before Place
  // Order is never the stale add-time snapshot. Sold-out lines are
  // dropped with a notice; price changes are announced, not silent.
  const revalidatedFor = useRef("");
  useEffect(() => {
    if (!drawerOpen || drawerView !== "checkout" || lines.length === 0) {
      // Leaving checkout resets the dedupe key, so reopening checkout
      // always refetches — otherwise a qty change made in the cart view
      // would show a stale subtotal (verify v6 Low #2).
      if (drawerView !== "checkout") revalidatedFor.current = "";
      return;
    }
    const key = lines.map((l) => `${l.product.id}:${l.qty}`).join(",");
    if (revalidatedFor.current === key) return;
    revalidatedFor.current = key;
    let cancelled = false;
    revalidate().then((r) => {
      if (cancelled) return;
      const notes: string[] = [];
      if (r.removedNames.length > 0)
        notes.push(t("cartRemovedSoldOut", { names: r.removedNames.map((n) => displayName(n, lang)).join(", ") }));
      if (r.priceChanged) {
        notes.push(t("cartPricesRefreshed"));
        // The detail page behind the drawer still shows the cached price;
        // invalidate so it refetches the fresh one (verify v6 Low #4).
        qc.invalidateQueries({ queryKey: ["products"] });
      }
      for (const a of r.qtyAdjusted)
        notes.push(t("cartQtyAdjusted", { name: displayName(a.name, lang), qty: fmtNum(a.qty, 0) }));
      if (r.refreshFailed) notes.push(t("cartRefreshFailed"));
      if (notes.length > 0) setRevalidateNotes(notes);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawerOpen, drawerView]);

  if (!drawerOpen) return null;

  const addressValid = address.trim().length >= 5;

  const placeOrder = async () => {
    if (lines.length === 0 || placing || !addressValid || !phoneValid || !guestNameValid) return;
    setPlacing(true);
    setPlaceError("");
    try {
      const res = await ordersApi.checkout({
        lines: lines.map((l) => ({ product_id: l.product.id, quantity: l.qty })),
        delivery_address: address.trim(),
        delivery_zone: zone,
        phone: normalizePhone(phone),
        ...(user ? {} : { guest_name: guestName.trim() }),
      });
      qc.invalidateQueries({ queryKey: ["products"] });
      qc.invalidateQueries({ queryKey: ["orders"] });
      // v7.21 (live proof, 5 Dec): placing an order creates fresh
      // notifications, and the bell badge + notifications page must
      // show them immediately — not after a manual reload.
      qc.invalidateQueries({ queryKey: ["notifications"] });
      clear();
      setPlacedSummary({
        orderIds: res.order_ids,
        subtotal: res.subtotal,
        deliveryFee: res.delivery_fee,
        total: res.total,
      });
    } catch (e) {
      // Atomic checkout: a failure means NO order was created, so the
      // cart stays exactly as it was — nothing to keep or drop per line.
      setPlaceError(apiErrorMessage(e, t));
    } finally {
      setPlacing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90]" role="dialog" aria-modal="true" aria-label={t("cartTitle")}>
      <button type="button" aria-label={t("close")} onClick={closeCart} className="absolute inset-0 bg-black/45" />
      <div className="absolute inset-y-0 right-0 flex w-full max-w-md flex-col bg-white shadow-lift dark:bg-nightcard">
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4 dark:border-nightline">
          <h2 className="font-display text-lg font-extrabold text-forest dark:text-paper">
            {placedSummary ? t("orderSuccess") : drawerView === "checkout" ? t("cartCheckout") : t("cartTitle")}
          </h2>
          <button
            type="button"
            onClick={closeCart}
            aria-label={t("close")}
            className="rounded-full bg-cream p-2 text-muted hover:text-ink dark:bg-white/10 dark:text-nightmuted dark:hover:text-paper"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="thin-scroll flex-1 overflow-y-auto p-5">
          {/* Revalidation notes live above the branch: when every line is
              dropped as sold out the checkout branch unmounts (empty
              state), but the notice must still be visible. */}
          {!placedSummary && drawerView === "checkout" && (
            <div className="mb-5 space-y-3">
              {revalidating && (
                <p role="status" className="rounded-2xl bg-cream px-4 py-3 text-sm font-bold text-muted dark:bg-white/10 dark:text-nightmuted">
                  {t("cartRevalidating")}
                </p>
              )}
              {revalidateNotes.map((note) => (
                <p key={note} role="status" className="rounded-2xl bg-sand px-4 py-3 text-sm font-semibold text-ink dark:bg-white/10 dark:text-paper">
                  {note}
                </p>
              ))}
            </div>
          )}
          {placedSummary ? (
            /* ---- Confirmation: order numbers + the real breakdown
                (subtotal + one delivery fee = total), straight from the
                server's checkout response — nothing invented. ---- */
            <div className="flex flex-col items-center py-6 text-center">
              <CheckCircle2 className="h-12 w-12 text-leaf" />
              <p className="mt-4 font-display text-lg font-extrabold text-forest dark:text-paper">{t("orderSuccess")}</p>
              <p className="mt-2 text-sm font-bold text-muted dark:text-nightmuted">
                {t("cartOrderNumbers", { ids: placedSummary.orderIds.map((id) => `#${id}`).join(", ") })}
              </p>
              <ul className="mt-3 w-full space-y-1 text-sm">
                <li className="flex justify-between gap-2 rounded-2xl bg-cream px-4 py-2 font-bold dark:bg-white/10 dark:text-paper">
                  <span>{t("cartSubtotal")}</span>
                  <span>৳{fmtNum(placedSummary.subtotal)}</span>
                </li>
                <li className="flex justify-between gap-2 rounded-2xl bg-cream px-4 py-2 font-bold dark:bg-white/10 dark:text-paper">
                  <span>{t("co_deliveryFee")}</span>
                  <span>৳{fmtNum(placedSummary.deliveryFee, 0)}</span>
                </li>
                <li className="flex justify-between gap-2 rounded-2xl bg-ghorange/10 px-4 py-2 font-extrabold text-ink dark:bg-white/10 dark:text-paper">
                  <span>{t("co_total")}</span>
                  <span>৳{fmtNum(placedSummary.total)}</span>
                </li>
              </ul>
              <div className="mt-6 flex w-full flex-col gap-2">
                <Button
                  className="w-full"
                  onClick={() => {
                    closeCart();
                    navigate(user ? "/orders" : "/track");
                  }}
                >
                  {user ? t("cartViewOrders") : t("hf_trackOrder")}
                </Button>
                {!user && (
                  <p className="text-sm font-semibold text-muted dark:text-nightmuted">{t("cartTrackHint")}</p>
                )}
                <Button
                  variant="ghost"
                  className="w-full"
                  onClick={() => {
                    closeCart();
                    navigate("/marketplace");
                  }}
                >
                  {t("cartBrowse")}
                </Button>
              </div>
            </div>
          ) : drawerView === "checkout" && lines.length > 0 ? (
            /* ---- Checkout: address + phone + delivery zone + fee
                breakdown, then one atomic checkout call. ---- */
            <div className="space-y-5">
              <button
                type="button"
                onClick={() => setDrawerView("cart")}
                className="inline-flex items-center gap-1.5 text-sm font-bold text-ghorange hover:underline"
              >
                <ArrowLeft className="h-4 w-4" /> {t("back")}
              </button>
              <ul className="space-y-2 text-sm">
                {lines.map((line) => (
                  <li key={line.product.id} className="flex justify-between gap-2">
                    <span className="min-w-0 truncate text-ink dark:text-paper">
                      {displayName(line.product.name, lang)} × {fmtNum(line.qty, 0)}
                    </span>
                    <b className="shrink-0 text-ink dark:text-paper">৳{fmtNum(line.qty * line.product.price_per_unit)}</b>
                  </li>
                ))}
              </ul>
              {/* Fee breakdown (GhorerBazar checkout summary): subtotal +
                  one delivery fee = total. The fee shown here is the
                  server quote for this zone + weight; checkout recomputes
                  it server-side from the live cart. */}
              <div className="space-y-1 rounded-2xl bg-cream px-4 py-3 text-sm font-bold dark:bg-white/10 dark:text-paper">
                <p className="flex justify-between gap-2">
                  <span>{t("cartSubtotal")}</span>
                  <span>৳{fmtNum(subtotal)}</span>
                </p>
                <p className="flex justify-between gap-2">
                  <span>{t("co_deliveryFee")}</span>
                  {/* ND-10(d) (SQA, 4 Dec): the fee briefly showed a bare
                      "—" while the quote was in flight. Show a loading
                      state instead; the dash only remains when the quote
                      genuinely failed. */}
                  <span>
                    {feeQuote == null ? (
                      feeLoading ? (
                        <span className="inline-flex items-center gap-1 text-muted dark:text-nightmuted">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          {t("loading")}
                        </span>
                      ) : (
                        "—"
                      )
                    ) : (
                      `৳${fmtNum(feeQuote, 0)}`
                    )}
                  </span>
                </p>
                <p className="flex justify-between gap-2 border-t border-line pt-2 text-base font-extrabold dark:border-nightline">
                  <span>{t("co_total")}</span>
                  <span>৳{fmtNum(subtotal + (feeQuote ?? 0))}</span>
                </p>
                <p className="pt-1 text-xs font-semibold text-muted dark:text-nightmuted">
                  {t("co_weight", { weight: fmtNum(weightKg, weightKg % 1 === 0 ? 0 : 1) })}
                </p>
              </div>
              {/* Delivery zone: the fee depends on it (Dhaka ৳70 / outside
                  ৳120 to 5 kg, +৳5 per extra kg — buyer pays). */}
              <fieldset>
                <legend className="mb-2 text-sm font-bold text-ink dark:text-paper">{t("co_zone")}</legend>
                <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t("co_zone")}>
                  {(["dhaka", "outside"] as const).map((z) => (
                    <button
                      key={z}
                      type="button"
                      role="radio"
                      aria-checked={zone === z}
                      onClick={() => setZone(z)}
                      className={`rounded-2xl border px-3 py-2.5 text-sm font-bold transition ${
                        zone === z
                          ? "border-ghorange bg-ghorange/10 text-ghorange"
                          : "border-line bg-white text-muted hover:border-ghorange/50 dark:border-nightline dark:bg-nightcard dark:text-nightmuted"
                      }`}
                    >
                      {t(z === "dhaka" ? "co_zoneDhaka" : "co_zoneOutside")}
                    </button>
                  ))}
                </div>
              </fieldset>
              {!user && (
                <>
                  <Field label={t("co_guestName")}>
                    <Input
                      autoComplete="name"
                      value={guestName}
                      onChange={(e) => setGuestName(e.target.value)}
                      onBlur={() => setGuestNameTouched(true)}
                      placeholder={t("co_guestName")}
                      aria-invalid={guestNameTouched && !guestNameValid}
                    />
                    <p className="mt-1 text-xs font-semibold text-muted dark:text-nightmuted">{t("co_guestNameHint")}</p>
                  </Field>
                  {guestNameTouched && !guestNameValid && (
                    <p role="alert" className="-mt-3 text-sm font-semibold text-red-700 dark:text-red-300">{t("co_guestNameInvalid")}</p>
                  )}
                </>
              )}
              <Field label={t("co_phone")}>
                <Input
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  onBlur={() => setPhoneTouched(true)}
                  placeholder={t("co_phoneHint")}
                  aria-invalid={phoneTouched && !phoneValid}
                  aria-describedby={phoneTouched && !phoneValid ? "cart-phone-error" : "cart-phone-hint"}
                />
                <p id="cart-phone-hint" className="mt-1 text-xs font-semibold text-muted dark:text-nightmuted">
                  {t("co_phoneWhy")}
                </p>
              </Field>
              {phoneTouched && !phoneValid && (
                <p id="cart-phone-error" role="alert" className="-mt-3 text-sm font-semibold text-red-700 dark:text-red-300">
                  {t("co_phoneInvalid")}
                </p>
              )}
              <Field label={t("deliveryAddress")}>
                <Textarea
                  rows={2}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  onBlur={() => setAddressTouched(true)}
                  placeholder={t("deliveryAddress")}
                  aria-invalid={addressTouched && !addressValid}
                  aria-describedby={addressTouched && !addressValid ? "cart-address-error" : undefined}
                />
              </Field>
              {addressTouched && !addressValid && (
                <p id="cart-address-error" role="alert" className="-mt-3 text-sm font-semibold text-red-700 dark:text-red-300">
                  {t("cartAddressRequired")}
                </p>
              )}
              <p className="rounded-2xl border border-line bg-cream px-4 py-3 text-sm font-bold dark:border-nightline dark:bg-white/10 dark:text-paper">
                {t("cartPaymentMethod")}:{" "}{t("cartPayCod")}
              </p>
              {placeError && (
                <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700 dark:bg-white/10 dark:text-red-300">
                  {placeError}
                </p>
              )}
              {(
                <Button
                  className="w-full"
                  size="lg"
                  loading={placing}
                  disabled={lines.length === 0 || revalidating || !addressValid || !phoneValid || !guestNameValid}
                  onClick={() => {
                    if (!addressValid) setAddressTouched(true);
                    if (!phoneValid) setPhoneTouched(true);
                    if (!guestNameValid) setGuestNameTouched(true);
                    if (!addressValid || !phoneValid || !guestNameValid) return;
                    placeOrder();
                  }}
                >
                  {placing ? t("cartPlacingOrder") : t("placeOrder")}
                </Button>
              )}
            </div>
          ) : lines.length === 0 ? (
            /* ---- Empty cart ---- */
            <div className="flex flex-col items-center py-10 text-center">
              <ShoppingCart className="h-12 w-12 text-muted dark:text-nightmuted" />
              <p className="mt-4 font-display text-lg font-extrabold text-forest dark:text-paper">{t("cartEmpty")}</p>
              <p className="mt-1 text-sm text-muted dark:text-nightmuted">{t("cartEmptyHint")}</p>
              <Button
                className="mt-6"
                onClick={() => {
                  closeCart();
                  navigate("/marketplace");
                }}
              >
                {t("cartBrowse")}
              </Button>
            </div>
          ) : (
            /* ---- Cart lines ---- */
            <div className="flex flex-col gap-4">
              <ul className="space-y-4">
                {lines.map((line) => (
                  <LineRow key={line.product.id} line={line} onNavigate={closeCart} />
                ))}
              </ul>
              <div className="space-y-2 rounded-2xl bg-cream px-4 py-3 text-sm font-bold dark:bg-white/10 dark:text-paper">
                <p className="flex items-center justify-between">
                  <span>
                    {t("cartSubtotal")} ({t("cartItems", { count: fmtNum(count, 0) })})
                  </span>
                  <span>৳{fmtNum(subtotal)}</span>
                </p>
                {/* Fee estimate in the cart itself (GhorerBazar shows the
                    charge before checkout): server quote for the Dhaka
                    zone at the current weight — the zone picker at
                    checkout can change it. */}
                <p className="flex items-center justify-between text-xs font-semibold text-muted dark:text-nightmuted">
                  <span>
                    {t("co_deliveryFeeEstimate")} ({t(zone === "dhaka" ? "co_zoneDhaka" : "co_zoneOutside")})
                  </span>
                  {/* ND-10(d): same loading state as the checkout breakdown
                      — a bare "—" while the quote is in flight. */}
                  <span>
                    {feeQuote == null ? (
                      feeLoading ? (
                        <span className="inline-flex items-center gap-1">
                          <Loader2 className="h-3 w-3 animate-spin" />
                          {t("loading")}
                        </span>
                      ) : (
                        "—"
                      )
                    ) : (
                      `৳${fmtNum(feeQuote, 0)}`
                    )}
                  </span>
                </p>
              </div>
              <Button className="w-full" size="lg" onClick={() => setDrawerView("checkout")}>
                {t("cartCheckout")}
              </Button>
              <div className="flex items-center justify-between gap-2">
                <button type="button" onClick={closeCart} className="shrink-0 text-sm font-bold text-ghorange hover:underline">
                  {t("cartBrowse")}
                </button>
                {/* Clear cart needs an inline confirm (audit v6 P1-9):
                    one tap must never wipe every line. The ToastContext
                    has no action/undo support, so inline confirm it is. */}
                {confirmClear ? (
                  <span className="flex items-center gap-2 text-sm">
                    <span className="font-bold text-ink dark:text-paper">{t("cartClearAsk")}</span>
                    <button
                      type="button"
                      onClick={() => {
                        clear();
                        setConfirmClear(false);
                      }}
                      className="font-bold text-red-700 hover:underline dark:text-red-400"
                    >
                      {t("cartClearYes")}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClear(false)}
                      className="font-bold text-muted hover:underline dark:text-nightmuted"
                    >
                      {t("cartClearCancel")}
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClear(true)}
                    className="text-sm font-bold text-muted hover:text-red-700 dark:text-nightmuted dark:hover:text-red-400"
                  >
                    {t("cartClear")}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
