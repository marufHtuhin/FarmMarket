import { useEffect, useState } from "react";
import { ArrowUp } from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import { useLang } from "../../i18n/LanguageContext";
import { useCartBarVisible } from "../cart/CartDrawer";
import { useCartPillVisible } from "../cart/FloatingCartPill";
import { backToTopBottomClass } from "../assistant/AssistantFloat";

/** GhorerBazar-style back-to-top button (bottom-right, orange circle):
 *  appears once the page is scrolled, scrolls smoothly to the top.
 *  v7.28: the floating cart pill is back (mobile-only), so this button
 *  rides above the pill when it shows, otherwise above the assistant
 *  button (logged-in) or the topmost bar (guests) — shared stack math
 *  in AssistantFloat, so the floats never overlap; desktop unchanged. */
export function BackToTop() {
  const { t } = useLang();
  const { user } = useAuth();
  const cartBarVisible = useCartBarVisible();
  const pillVisible = useCartPillVisible();
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const onScroll = () => setVisible(window.scrollY > 600);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  if (!visible) return null;
  const bottom = backToTopBottomClass(!!user, cartBarVisible, pillVisible);
  return (
    <button
      type="button"
      onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
      aria-label={t("gb_backToTop")}
      className={`fixed ${bottom} right-4 z-40 grid h-11 w-11 place-items-center rounded-full bg-ghorange text-white shadow-lift transition hover:bg-[#e0751a]`}
    >
      <ArrowUp className="h-5 w-5" />
    </button>
  );
}
