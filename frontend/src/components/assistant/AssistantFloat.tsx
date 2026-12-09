import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { Bot, X } from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import { useLang } from "../../i18n/LanguageContext";
import { useCartBarVisible } from "../cart/CartDrawer";
import { AssistantPage } from "../../pages/Assistant";

/** Shared float-stack math (v7.26): the floating KrishiBondhu button
 *  sits above the fixed bottom tab bar (logged-in users, 4rem) and above
 *  the mobile cart bar when it shows (3rem). Returns the mobile base in
 *  rem; the class helpers below add the gap and the safe area. All
 *  classes are literal strings so Tailwind JIT picks them up. */
export function floatStackBaseRem(hasUser: boolean, cartBarVisible: boolean): number {
  return (hasUser ? 4 : 0) + (cartBarVisible ? 3 : 0);
}

/** Bottom class for the assistant toggle button itself (1rem gap above
 *  the stack base; bottom-6 on desktop, where neither bar exists). */
export function assistantButtonBottomClass(baseRem: number): string {
  switch (baseRem) {
    case 0:
      return "bottom-[calc(1rem+env(safe-area-inset-bottom))] lg:bottom-6";
    case 3:
      return "bottom-[calc(4rem+env(safe-area-inset-bottom))] lg:bottom-6";
    case 4:
      return "bottom-[calc(5rem+env(safe-area-inset-bottom))] lg:bottom-6";
    default:
      return "bottom-[calc(8rem+env(safe-area-inset-bottom))] lg:bottom-6";
  }
}

/** Bottom class for anything floating directly above the toggle button
 *  (the chat panel, the back-to-top button): button height (3.5rem) +
 *  0.75rem gap on top of the button's own 1rem gap. Desktop: bottom-24
 *  (24px + 56px button + 16px gap). */
export function aboveAssistantBottomClass(baseRem: number): string {
  switch (baseRem) {
    case 0:
      return "bottom-[calc(5.25rem+env(safe-area-inset-bottom))] lg:bottom-24";
    case 3:
      return "bottom-[calc(8.25rem+env(safe-area-inset-bottom))] lg:bottom-24";
    case 4:
      return "bottom-[calc(9.25rem+env(safe-area-inset-bottom))] lg:bottom-24";
    default:
      return "bottom-[calc(12.25rem+env(safe-area-inset-bottom))] lg:bottom-24";
  }
}

/** v7.28 (GhorerBazar mobile): the floating cart pill is back, mobile
 *  only. The right-edge stack below lg, bottom-up (all + safe area):
 *  tab bar 4rem (everyone now — guests too, v7.28) → cart bar 3rem
 *  (shopping pages, cart non-empty) → KrishiBondhu button 3.5rem
 *  (logged-in) → cart pill ~3rem (cart non-empty, buyers/guests) →
 *  back-to-top. The pill sits directly above the assistant button for
 *  logged-in users and directly above the topmost bar for guests.
 *  Mobile-only: every class ends in lg:hidden. */
export function cartPillBottomClass(hasUser: boolean, cartBarVisible: boolean): string {
  if (hasUser) {
    return cartBarVisible
      ? "bottom-[calc(12.25rem+env(safe-area-inset-bottom))] lg:hidden"
      : "bottom-[calc(9.25rem+env(safe-area-inset-bottom))] lg:hidden";
  }
  return cartBarVisible
    ? "bottom-[calc(7.5rem+env(safe-area-inset-bottom))] lg:hidden"
    : "bottom-[calc(5rem+env(safe-area-inset-bottom))] lg:hidden";
}

/** Back-to-top bottom class (v7.28): rides above the cart pill when the
 *  pill shows, otherwise above the assistant button (logged-in) or the
 *  topmost bar (guests). Desktop is unaffected (the pill is mobile-only
 *  and the assistant button is the only float there). */
export function backToTopBottomClass(
  hasUser: boolean,
  cartBarVisible: boolean,
  pillVisible: boolean
): string {
  if (pillVisible) {
    if (hasUser) {
      return cartBarVisible
        ? "bottom-[calc(16rem+env(safe-area-inset-bottom))]"
        : "bottom-[calc(13rem+env(safe-area-inset-bottom))]";
    }
    return cartBarVisible
      ? "bottom-[calc(11.25rem+env(safe-area-inset-bottom))]"
      : "bottom-[calc(8.75rem+env(safe-area-inset-bottom))]";
  }
  if (hasUser) return aboveAssistantBottomClass(floatStackBaseRem(true, cartBarVisible));
  return cartBarVisible
    ? "bottom-[calc(8rem+env(safe-area-inset-bottom))]"
    : "bottom-[calc(5rem+env(safe-area-inset-bottom))]";
}

/** Floating KrishiBondhu toggle (v7.26): a bottom-right pill that opens
 *  the assistant as a floating panel on any page — mounted at the app
 *  root (main.tsx), so it survives route changes. Login-only: the
 *  /assistant route is protected, so guests have no assistant entry
 *  point anywhere; the full page owns the chat there, so the float
 *  hides on /assistant rather than running a second chat instance on
 *  the same conversation. */
export function AssistantFloat() {
  const { user } = useAuth();
  const { t } = useLang();
  const { pathname } = useLocation();
  const cartBarVisible = useCartBarVisible();
  const [open, setOpen] = useState(false);
  // Account isolation (v7.33): close the panel on any account change so
  // the previous account's chat is never left open under a new login.
  // (AssistantPage itself is also keyed by account id.)
  const userId = user?.id ?? null;
  useEffect(() => {
    setOpen(false);
  }, [userId]);
  if (!user || pathname === "/assistant") return null;
  const base = floatStackBaseRem(true, cartBarVisible);
  return (
    <>
      {open && (
        <div
          key={userId ?? "guest"}
          role="dialog"
          aria-label={t("assistantTitle")}
          className={`fixed right-4 z-50 flex h-[min(70vh,560px)] w-[min(92vw,380px)] flex-col overflow-hidden rounded-3xl border border-line bg-white shadow-lift dark:border-nightline dark:bg-night ${aboveAssistantBottomClass(base)}`}
        >
          <AssistantPage compact onClose={() => setOpen(false)} />
        </div>
      )}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={open ? t("closeAssistantPanel") : t("askKrishiBondhu")}
        className={`fixed right-4 z-40 flex h-14 items-center gap-2 rounded-full bg-leaf px-4 text-sm font-bold text-white shadow-lift transition hover:bg-forest ${assistantButtonBottomClass(base)}`}
      >
        {open ? <X className="h-5 w-5" /> : <Bot className="h-5 w-5" />}
        {t("askKrishiBondhu")}
      </button>
    </>
  );
}
