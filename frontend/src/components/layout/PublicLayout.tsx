import { Link, Outlet, useNavigate } from "react-router-dom";
import { useState } from "react";
import { PackageSearch, Search, X } from "lucide-react";
import { roleHome, useAuth } from "../../contexts/AuthContext";
import { useLang } from "../../i18n/LanguageContext";
import { LanguageToggle, Logo, ThemeToggle } from "./brand";
import { NotificationBell, UserMenu } from "./UserMenu";
import { TopNav, navForRole } from "./nav";
import { CategoryBar } from "./CategoryBar";
import { BottomNav } from "./BottomNav";
import { Button, LinkButton } from "../ui/core";
import { CartButton, CART_BAR_STACKED_BOTTOM, MobileCartBar, useCartBarVisible } from "../cart/CartDrawer";
import { FloatingCartPill } from "../cart/FloatingCartPill";
import { BackToTop } from "./BackToTop";
import { SiteFooter } from "./SiteFooter";

// Payment method the checkout records (see cart work): Cash on Delivery
// only. Do NOT add bKash/Nagad/Rocket/Visa/Mastercard — no such methods exist.
// v7.26: the "আরও" (More) menu is GONE — Contact + FAQ now live in the
// footer only (NO DUPLICATE NAV: each destination exactly once, footer
// only). About / How it works / Prices moved to the footer with them;
// Privacy / Terms / Refund were already footer-only.

export function PublicLayout() {
  const { user } = useAuth();
  const { t } = useLang();
  const navigate = useNavigate();
  // v7.29 (Maruf, 8 Dec): the category bar (with its hover-dropdown
  // popups) is GUEST-ONLY. Logged-in users must never see it — on the
  // homepage, on /marketplace, anywhere. Their role nav (with বাজার +
  // বাজারদর, v7.27) is the only row. Guests keep the bar exactly as
  // in v7.28, on every public route.
  const [q, setQ] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  // v7.7: a logged-in user on a public route gets the SAME navigation as
  // in the app shell — the role nav row on desktop, the bottom tab bar +
  // drawer on mobile — so /marketplace, /prices or /weather never strands
  // them without a route to Dashboard / Orders / Matches. Guests keep the
  // category bar + category drawer below (no app routes to reach).
  // NO DUPLICATE NAV: the row owns Dashboard, so the header Dashboard
  // button is gone for logged-in users; the row owns Prices, so
  // the category bar must not show alongside it. The drawer owns the
  // role entries the bottom tab bar does not (same filter as AppLayout).
  const entries = navForRole(user?.role);
  // Same visibility as MobileCartBar (landing / marketplace, cart
  // non-empty): the fixed bar would otherwise cover the footer's bottom
  // row on mobile (audit v6 P1-12). The spacer only exists while the bar
  // does, and only below lg where the bar renders. v7.12: the shared
  // hook also hides the bar for farmers/admins (they cannot order).
  const cartBarVisible = useCartBarVisible();
  return (
    <div className="flex min-h-screen flex-col">
      {/* White top row: logo, wide pill search, actions. Scrolls away.
          relative z-50: the header owns the stacking context above the
          sticky nav bar (z-40) below it, so the "More" dropdown (absolute
          z-20 inside this header) paints ABOVE the nav instead of under
          it — same stacking bug as the AppLayout avatar dropdown. */}
      <header className="relative z-50 border-b border-line bg-white dark:border-nightline dark:bg-night">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-x-3 gap-y-3 px-4 py-3 sm:px-6">
          {/* v7.29 (Maruf, 8 Dec): NO header hamburger on mobile — the
              bottom tab bar's মেনু button is the single menu trigger
              (the old "guests have no bottom bar" reason died in v7.28,
              when guests got the tab bar too). Two ☰ on one screen was
              the bug. The drawer still opens from the tab bar's মেনু. */}
          {/* v7.29 (Maruf, 8 Dec): logged in, the logo goes to the
              user's dashboard (roleHome), not the bazar — the homepage
              is the guest landing, not home for a signed-in user. */}
          <Link to={user ? roleHome(user.role) : "/"} className="order-1 shrink-0">
            <Logo />
          </Link>
          {/* Prominent pill search — jumps to the marketplace with the query.
              Full-width second row on mobile, centred ~440px on desktop. */}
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
            {/* v7.26: the "আরও" (More) menu is gone — its links live in
                the footer only now. */}
            <ThemeToggle />
            <LanguageToggle />
            {/* v7.8: the profile menu lives in the header on EVERY page
                for logged-in users — the avatar dropdown (Profile /
                Logout) and the bell (Notifications), the same shared
                components as the app shell. Before this, public routes
                showed Login / Join here even while logged in, and the
                avatar only appeared after entering the dashboard. Guests
                still see Login / Join. NO DUPLICATE NAV: Profile owns
                the avatar dropdown only, Notifications the bell only. */}
            {user ? (
              <>
                <NotificationBell />
                <UserMenu />
              </>
            ) : (
              <>
                <LinkButton to="/login" variant="ghost" size="sm" className="hidden sm:block">
                  {t("login")}
                </LinkButton>
                <LinkButton to="/register" size="sm">{t("join")}</LinkButton>
              </>
            )}
          </div>
        </div>
      </header>
      {/* Sticky dark-green nav bar. Logged-in users see the role nav row
          ONLY (the same TopNav as AppLayout: Dashboard, Marketplace,
          Smart matches, Prices, Weather, Orders... — v7.7: the app
          navbar must never vanish on a sub-page). The category bar is
          GUEST-ONLY (v7.29, Maruf 8 Dec) — it must not show alongside
          the role nav on / or /marketplace for logged-in users. Guests
          see the category bar alone, as before — with hover dropdowns
          listing each category's real products. Desktop only for the
          role nav row (hidden lg:block) — below lg the bottom tab bar +
          drawer own these destinations, so the row must not repeat them
          a second time on phone/tablet (v7.4). The category bar itself
          shows on all sizes: on mobile it is a scrollable strip and
          tapping a category's chevron opens the product list inline
          (there is no hover on touch). */}
      {user ? (
        // v7.25 (SQA, 6 Dec): the dark strip must be FULL-BLEED — the
        // bg lives on this full-width wrapper, the inner container
        // only centres the links (same fix as AppLayout).
        <div className="sticky top-0 z-40 hidden bg-navgreen lg:block">
          <div className="mx-auto max-w-[1440px]">
            <TopNav entries={entries} />
          </div>
        </div>
      ) : (
        <div className="sticky top-0 z-40">
          <CategoryBar />
        </div>
      )}
      {/* Mobile drawer. Guests: nav categories + site links (the
          hamburger only shows below lg; the desktop nav bar stays as-is).
          Logged-in users: the role entries the bottom tab bar does not
          already own — the bottom bar's Menu button opens it. NO DUPLICATE
          NAV (v7.4): below lg the nav bar is hidden, so this drawer is
          the single mobile route for the links below — Track Order stays
          out (header icon) and Login shows only below sm for guests. */}
      {menuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-label={t("menu")}>
          <button
            type="button"
            aria-label={t("gb_closeMenu")}
            onClick={() => setMenuOpen(false)}
            className="absolute inset-0 bg-black/50"
          />
          <div className="thin-scroll absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col overflow-y-auto bg-white shadow-lift dark:bg-night">
            <div className="flex items-center justify-between border-b border-line px-4 py-3 dark:border-nightline">
              <Logo />
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                aria-label={t("gb_closeMenu")}
                className="grid h-10 w-10 place-items-center rounded-full text-ink hover:bg-ghorange/10 dark:text-paper"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex flex-col px-4 py-3 text-sm font-bold">
              {user ? (
                // v7.7: logged-in drawer = the role entries the bottom tab
                // bar does not already own (same filter as AppLayout) —
                // Dashboard, Weather, Offers, Messages, ... Profile stays
                // in the avatar dropdown and Notifications on the bell,
                // both now in this header too (v7.8), never in the drawer.
                // v7.32: BottomNav Home owns the role dashboard and its
                // বাজারদর tab owns /prices, so neither is duplicated here.
                // বাজার (/marketplace) stays in this drawer as the single
                // logged-in mobile nav route.
                entries
                  .filter((e) => !["/dashboard", "/admin", "/prices"].includes(e.to))
                  .map((e) => (
                    <Link
                      key={e.to}
                      to={e.to}
                      onClick={() => setMenuOpen(false)}
                      className="flex items-center justify-between rounded-lg px-2 py-2.5 text-ink hover:bg-ghorange/10 hover:text-ghorange dark:text-paper"
                    >
                      {t(e.labelKey)}
                    </Link>
                  ))
              ) : (
                <>
                  {/* v7.28: the category links are GONE from the guest
                      drawer — the category bar is now visible on mobile
                      too (scrollable strip, tap a chevron for the product
                      list), so the drawer copies were pure duplicates
                      (NO DUPLICATE NAV, Maruf 3 Dec). The drawer keeps
                      only Login (below sm). */}
                  {/* v7.26: বাজারদর / কীভাবে কাজ করে / আমাদের সম্পর্কে /
                      যোগাযোগ / FAQ moved to the footer. */}
                  {/* NO DUPLICATE NAV (Maruf, 3 Dec — v7.4): Track Order lives
                      in the header icon, so it stays out of the drawer. Login
                      shows here only below sm (sm:hidden) — from sm up the
                      header's Login button is the single route. */}
                  <Link to="/login" onClick={() => setMenuOpen(false)} className="rounded-lg px-2 py-2.5 text-ghorange hover:bg-ghorange/10 sm:hidden">
                    {t("login")}
                  </Link>
                </>
              )}
            </nav>
          </div>
        </div>
      )}
      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6">
        <Outlet />
      </main>
      {/* v7.28 (GhorerBazar mobile): the bottom tab bar is the primary
          mobile nav for EVERYONE now — guests get it too, not just
          logged-in users. Its Menu button is the drawer trigger. */}
      <BottomNav onMenu={() => setMenuOpen(true)} />
      {/* v7.28: guests have a tab bar now, so their cart bar stacks
          above it like everyone else's (bottom-0 would hide it under
          the bar). */}
      <MobileCartBar bottomClass={CART_BAR_STACKED_BOTTOM} />
      {/* v7.28: the floating cart pill is back, mobile-only, while the
          cart is non-empty (FloatingCartPill decides). */}
      <FloatingCartPill />
      <BackToTop />
      <SiteFooter />
      {cartBarVisible && <div aria-hidden className="h-14 shrink-0 lg:hidden" />}
      {/* v7.28: room for the fixed bottom tab bar on mobile (everyone):
          without it the bar would cover the footer's bottom row. */}
      <div aria-hidden className="h-16 shrink-0 lg:hidden" />
    </div>
  );
}
