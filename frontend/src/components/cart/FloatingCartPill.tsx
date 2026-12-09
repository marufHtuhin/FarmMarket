import { ShoppingCart } from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import { useCart } from "../../contexts/CartContext";
import { useLang } from "../../i18n/LanguageContext";
import { useCartBarVisible } from "./CartDrawer";
import { cartPillBottomClass } from "../assistant/AssistantFloat";

/** Whether the floating cart pill shows: cart non-empty, and only for
 *  accounts that can order (guests + buyers). Farmers, admins and
 *  transporters cannot order (v7.12/v7.15), so they get no pill — the
 *  backend also 403s their checkout. Shared with BackToTop, which must
 *  ride above the pill when it shows. */
export function useCartPillVisible(): boolean {
  const { count } = useCart();
  const { user } = useAuth();
  if (user?.role === "farmer" || user?.role === "admin" || user?.role === "transporter") return false;
  return count > 0;
}

/** GhorerBazar-style floating cart pill (v7.28): distinct-product count
 *  + subtotal, opens the cart drawer. MOBILE ONLY (lg:hidden) — v7.26
 *  removed the all-devices pill, and Maruf's GhorerBazar mobile
 *  reference shows it as part of the mobile look, so it is back on
 *  phones/tablets only. It shows only while the cart is non-empty (an
 *  empty "০টি / ৳০" pill is noise), and its bottom offset stacks above
 *  the tab bar / cart bar / KrishiBondhu button (shared stack math in
 *  AssistantFloat) so it never covers them. Desktop keeps the header
 *  cart icon + drawer only. */
export function FloatingCartPill() {
  const { count, subtotal, openCart } = useCart();
  const { t, fmtNum } = useLang();
  const { user } = useAuth();
  const cartBarVisible = useCartBarVisible();
  const visible = useCartPillVisible();
  if (!visible) return null;
  return (
    <button
      type="button"
      onClick={() => openCart()}
      aria-label={t("cartTitle")}
      className={`fixed ${cartPillBottomClass(!!user, cartBarVisible)} right-4 z-40 flex max-w-[calc(100vw-2rem)] items-center gap-2 rounded-2xl bg-ghorange py-3 pl-4 pr-3 text-sm font-extrabold text-white shadow-lift transition hover:bg-[#e0751a]`}
    >
      <ShoppingCart className="h-5 w-5 shrink-0" />
      <span className="whitespace-nowrap">
        {t("cartItems", { count: fmtNum(count, 0) })} / ৳{fmtNum(subtotal)}
      </span>
    </button>
  );
}
