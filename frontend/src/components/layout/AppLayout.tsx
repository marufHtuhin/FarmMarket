import { useEffect, useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PackageSearch, Search, X } from "lucide-react";
import { roleHome, useAuth } from "../../contexts/AuthContext";
import { useLang } from "../../i18n/LanguageContext";
import { conversationsApi } from "../../services/api";
import { LanguageToggle, Logo, ThemeToggle } from "./brand";
import { NotificationBell, UserMenu } from "./UserMenu";
import { TopNav, navForRole } from "./nav";
import { BottomNav } from "./BottomNav";
import { CartButton, CART_BAR_STACKED_BOTTOM, MobileCartBar, useCartBarVisible } from "../cart/CartDrawer";
import { FloatingCartPill } from "../cart/FloatingCartPill";
import { BackToTop } from "./BackToTop";
import { SiteFooter } from "./SiteFooter";
import { EmailVerificationBanner } from "./EmailVerificationBanner";

/** App shell, v7: NO left sidebar — top-only navigation like GhorerBazar.
 *  White header row (logo, search, Track Order, cart, bell, account) +
 *  sticky dark-green nav row with the role-filtered links. Dashboards
 *  navigate from that row and from in-page tabs/cards. */
export function AppLayout() {
  const { user } = useAuth();
  const { t } = useLang();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [q, setQ] = useState("");
  const location = useLocation();
  const qc = useQueryClient();

  // Unread-message badge for the nav (farmer/buyer/transporter — v7.21:
  // transporters can message now). Refetched on every navigation so the
  // badge clears as soon as a thread is read elsewhere.
  const canChat = user?.role === "farmer" || user?.role === "buyer" || user?.role === "transporter";
  const unreadQ = useQuery({
    queryKey: ["conversations", "unread"],
    queryFn: conversationsApi.unreadCount,
    enabled: !!user && canChat,
    staleTime: 0,
    retry: false,
  });
  useEffect(() => {
    if (canChat) qc.invalidateQueries({ queryKey: ["conversations", "unread"] });
  }, [location.pathname, canChat, qc]);

  const entries = navForRole(user?.role).map((e) =>
    e.to === "/messages" ? { ...e, badge: unreadQ.data?.unread ?? 0 } : e
  );

  // Same visibility as MobileCartBar (landing / marketplace, cart
  // non-empty): the fixed bar would otherwise cover the footer's bottom
  // row on mobile. The spacer only exists while the bar does, and only
  // below lg where the bar renders. v7.12: the shared hook also hides
  // the bar for farmers/admins (they cannot order), so the spacer
  // follows it instead of duplicating the condition.
  const cartBarVisible = useCartBarVisible();

  return (
    <div className="flex min-h-screen flex-col">
      {/* White top row: logo, wide pill search, actions. Scrolls away.
          relative z-50: the header owns the stacking context above the
          sticky nav row (z-40) below it, so the avatar dropdown (absolute
          z-20 inside this header) paints ABOVE the nav instead of under
          it — on mobile the dropdown hangs down over the nav row. */}
      <header className="relative z-50 border-b border-line bg-white dark:border-nightline dark:bg-night">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-x-3 gap-y-3 px-4 py-3 sm:px-6">
          {/* NO DUPLICATE NAV (Maruf, 3 Dec — v7.4): below lg there is no
              header hamburger — the bottom tab bar's Menu button is the
              single trigger that opens the drawer. */}
          {/* v7.29 (Maruf, 8 Dec): logged in, the logo goes to the
              user's dashboard (roleHome), not the bazar — the homepage
              is the guest landing, not home for a signed-in user. */}
          <Link to={user ? roleHome(user.role) : "/"} className="order-1 shrink-0">
            <Logo />
          </Link>
          <form
            className="relative order-3 w-full sm:order-2 sm:mx-auto sm:w-0 sm:max-w-[440px] sm:flex-1"
            onSubmit={(e) => {
              e.preventDefault();
              navigate(q.trim() ? `/marketplace?q=${encodeURIComponent(q.trim())}` : "/marketplace");
            }}
          >
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted dark:text-nightmuted" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t("searchProduct")}
              aria-label={t("searchProduct")}
              className="w-full rounded-full border border-line bg-cream py-2.5 pl-10 pr-4 text-sm text-ink placeholder:text-muted focus:border-ghorange focus:outline-none focus:ring-2 focus:ring-ghorange/25 dark:border-nightline dark:bg-nightcard dark:text-paper dark:placeholder:text-nightmuted"
            />
          </form>
          <div className="order-2 ml-auto flex items-center gap-1.5 sm:order-3 sm:ml-0 sm:gap-2">
            <CartButton />
            <Link
              to="/track"
              aria-label={t("hf_trackOrder")}
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-2 text-sm font-bold text-forest hover:bg-ghorange/10 dark:text-paper dark:hover:bg-white/10"
            >
              <PackageSearch className="h-4 w-4" />
              <span className="hidden sm:inline">{t("hf_trackOrder")}</span>
            </Link>
            <ThemeToggle />
            <LanguageToggle />
            <NotificationBell />
            <UserMenu />
          </div>
        </div>
      </header>
      {/* Sticky dark-green nav row: the role-filtered links. Desktop
          only (hidden lg:block) — NO DUPLICATE NAV (Maruf, 3 Dec — v7.4):
          below lg every one of these destinations lives in the bottom tab
          bar or the drawer, so the row must not repeat them a second time
          on phone/tablet.
          v7.25 (SQA, 6 Dec): the dark strip must be FULL-BLEED — the
          bg lives on this full-width wrapper (like the guest category
          bar in PublicLayout), the inner container only centres the
          links. Before this the strip ended at the 1440px container
          and wide screens showed cream gaps at both edges. */}
      <div className="sticky top-0 z-40 hidden bg-navgreen lg:block">
        <div className="mx-auto max-w-[1440px]">
          <TopNav entries={entries} />
        </div>
      </div>
      {/* Mobile drawer: the same links, as a plain list — no sidebar
          content, no groups, no duplicates. */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-label={t("menu")}>
          <button type="button" aria-label={t("gb_closeMenu")} onClick={() => setDrawerOpen(false)} className="absolute inset-0 bg-black/50" />
          <div className="thin-scroll absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col overflow-y-auto bg-white shadow-lift dark:bg-night">
            <div className="flex items-center justify-between border-b border-line px-4 py-3 dark:border-nightline">
              <Logo />
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label={t("gb_closeMenu")}
                className="grid h-10 w-10 place-items-center rounded-full text-ink hover:bg-ghorange/10 dark:text-paper"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex flex-col px-4 py-3 text-sm font-bold">
              {/* NO DUPLICATE NAV (Maruf, 3 Dec — v7.4): on phone/tablet
                  each destination appears exactly once. The avatar
                  dropdown owns Profile, the bell owns Notifications, the
                  header icon owns Track Order, BottomNav Home owns the
                  role dashboard, and BottomNav বাজারদর owns /prices — so
                  those stay out of this list. বাজার (/marketplace) stays
                  here as its single logged-in mobile nav route. The sticky top nav row
                  is hidden below lg, so the entries left here are the
                  drawer's only route on mobile. */}
              {entries
                .filter((e) => !["/dashboard", "/admin", "/prices"].includes(e.to))
                .map((e) => (
                <Link
                  key={e.to}
                  to={e.to}
                  onClick={() => setDrawerOpen(false)}
                  className="flex items-center justify-between rounded-lg px-2 py-2.5 text-ink hover:bg-ghorange/10 hover:text-ghorange dark:text-paper"
                >
                  {t(e.labelKey)}
                  {e.badge ? (
                    <span className="grid h-5 min-w-5 place-items-center rounded-full bg-marigold px-1.5 text-[11px] font-extrabold text-[#2e2110]">
                      {e.badge > 99 ? "99+" : e.badge}
                    </span>
                  ) : null}
                </Link>
              ))}
            </nav>
          </div>
        </div>
      )}
      {/* v7.26: desktop bottom padding clears the KrishiBondhu float
          button (lg:bottom-6, 3.5rem tall — top edge 5rem up), so page-
          bottom controls like the prices pagination never slide under
          it at max scroll. Mobile keeps pb-28 for the tab/cart bars. */}
      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 pb-28 pt-5 sm:px-6 lg:pb-24">
        <EmailVerificationBanner />
        <Outlet />
      </main>
      <BottomNav onMenu={() => setDrawerOpen(true)} />
      {/* v7.11: the tab bar always renders in the app shell, so the cart
          bar stacks above it (never bottom-0, which covered the menu). */}
      <MobileCartBar bottomClass={CART_BAR_STACKED_BOTTOM} />
      {/* v7.28: the floating cart pill is back, mobile-only, while the
          cart is non-empty (FloatingCartPill decides). */}
      <FloatingCartPill />
      <BackToTop />
      {/* v7.26: the app shell finally has a footer — the single home of
          বাজার / বাজারদর / কীভাবে কাজ করে / আমাদের সম্পর্কে / যোগাযোগ /
          FAQ, which the top nav no longer carries. */}
      <SiteFooter />
      {cartBarVisible && <div aria-hidden className="h-14 shrink-0 lg:hidden" />}
      {/* Room for the fixed bottom tab bar on mobile: without it the bar
          would cover the footer's bottom row. */}
      <div aria-hidden className="h-16 shrink-0 lg:hidden" />
    </div>
  );
}
