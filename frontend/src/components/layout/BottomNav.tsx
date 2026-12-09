import { NavLink } from "react-router-dom";
import { Home, LineChart, Menu, ShoppingCart } from "lucide-react";
import { roleHome, useAuth } from "../../contexts/AuthContext";
import { useCart } from "../../contexts/CartContext";
import { useLang } from "../../i18n/LanguageContext";

/** Mobile bottom tab bar (v7.32): HOME, MENU, CART, বাজারদর — mobile
 *  only (lg:hidden). MENU opens the drawer. CART opens the cart drawer;
 *  its badge counts DISTINCT products, never total quantity. The old
 *  Search tab duplicated the header search, so বাজারদর owns the fourth
 *  tab and links to /prices. Home follows the logo rule: logged-in users
 *  go to their role dashboard, guests go to the homepage. There is no
 *  Account tab: profile stays in the avatar dropdown and guest login
 *  stays in the header/drawer. */
export function BottomNav({ onMenu }: { onMenu?: () => void }) {
  const { t, fmtNum } = useLang();
  const { user } = useAuth();
  const { count, openCart } = useCart();
  const canOrder = user === null || user?.role === "buyer";
  const homeTo = user ? roleHome(user.role) : "/";
  const cell =
    "flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-bold transition";
  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `${cell} ${isActive ? "bg-white/15 text-white" : "text-white/80 hover:text-white"}`;
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-[#d96f16] bg-ghorange pb-[env(safe-area-inset-bottom)] text-white lg:hidden">
      <div className="grid grid-cols-4">
        <NavLink to={homeTo} end className={linkClass} aria-label={t("navHome")}>
          <Home className="h-5 w-5" />
          <span className="min-w-0 max-w-full truncate px-1">{t("navHome")}</span>
        </NavLink>
        <button
          type="button"
          onClick={onMenu}
          aria-label={t("navMenu")}
          className={`${cell} text-white/80 hover:text-white`}
        >
          <Menu className="h-5 w-5" />
          <span className="min-w-0 max-w-full truncate px-1">{t("navMenu")}</span>
        </button>
        <button
          type="button"
          onClick={() => openCart("cart")}
          aria-label={t("cartTitle")}
          className={`${cell} relative text-white/80 hover:text-white`}
        >
          <span className="relative">
            <ShoppingCart className="h-5 w-5" />
            {canOrder && count > 0 && (
              <span className="absolute -right-2 -top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-white px-1 text-[9px] font-extrabold text-ghorange">
                {count > 99 ? "99+" : fmtNum(count, 0)}
              </span>
            )}
          </span>
          <span className="min-w-0 max-w-full truncate px-1">{t("cartTitle")}</span>
        </button>
        <NavLink to="/prices" className={linkClass} aria-label={t("navPrices")}>
          <LineChart className="h-5 w-5" />
          <span className="min-w-0 max-w-full truncate px-1">{t("navPrices")}</span>
        </NavLink>
      </div>
    </nav>
  );
}
