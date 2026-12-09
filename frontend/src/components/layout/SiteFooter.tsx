import { Link } from "react-router-dom";
import { useLang } from "../../i18n/LanguageContext";
import { Logo } from "./brand";

const SUPPORT_EMAIL = "hasanmaru095@gmail.com";

/** Site footer (v7.26): the single home of the destinations Maruf moved
 *  out of the header nav — বাজার, বাজারদর, কীভাবে কাজ করে, আমাদের
 *  সম্পর্কে, যোগাযোগ, FAQ. NO DUPLICATE NAV (3 Dec rule, all devices):
 *  each of these exists ONLY here, never in the top nav, the category
 *  bar, the bottom tab bar or a drawer. Shared by the public layout and
 *  the app shell, so logged-in users reach them too (the app shell had
 *  no footer at all before v7.26). */
export function SiteFooter() {
  const { t } = useLang();
  return (
    <footer className="bg-navgreen text-white dark:bg-night">
      <div className="mx-auto grid max-w-[1440px] gap-10 px-4 py-12 sm:grid-cols-2 sm:px-6 lg:grid-cols-5">
        <div className="lg:col-span-2">
          <Logo light />
          <p className="mt-4 text-sm leading-relaxed text-white/75">{t("footerMission")}</p>
          <ul className="mt-4 space-y-2 text-sm text-white/75">
            <li>
              <a href={`mailto:${SUPPORT_EMAIL}`} className="hover:text-white">
                {SUPPORT_EMAIL}
              </a>
            </li>
            <li>{t("footerLocation")}</li>
          </ul>
        </div>
        <div className="text-sm">
          <p className="font-display text-base font-bold text-white">{t("footerShop")}</p>
          <ul className="mt-4 space-y-2 text-white/75">
            <li>
              <Link to="/marketplace" className="hover:text-white">
                {t("navMarket")}
              </Link>
            </li>
            <li>
              <Link to="/prices" className="hover:text-white">
                {t("navPrices")}
              </Link>
            </li>
            <li>
              <Link to="/how-it-works" className="hover:text-white">
                {t("navHowItWorks")}
              </Link>
            </li>
            <li>
              <Link to="/about" className="hover:text-white">
                {t("navAbout")}
              </Link>
            </li>
          </ul>
        </div>
        <div className="text-sm">
          <p className="font-display text-base font-bold text-white">{t("footerSupport")}</p>
          <ul className="mt-4 space-y-2 text-white/75">
            <li>
              <Link to="/contact" className="hover:text-white">
                {t("footerContact")}
              </Link>
            </li>
            <li>
              <Link to="/faq" className="hover:text-white">
                {t("footerFaq")}
              </Link>
            </li>
          </ul>
        </div>
        <div className="text-sm">
          <p className="font-display text-base font-bold text-white">{t("gb_footerConsumerPolicy")}</p>
          <ul className="mt-4 space-y-2 text-white/75">
            <li>
              <Link to="/privacy" className="hover:text-white">
                {t("footerPrivacy")}
              </Link>
            </li>
            <li>
              <Link to="/terms" className="hover:text-white">
                {t("footerTerms")}
              </Link>
            </li>
            <li>
              <Link to="/refund" className="hover:text-white">
                {t("footerRefund")}
              </Link>
            </li>
          </ul>
        </div>
      </div>
      <div className="border-t border-white/15">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <p className="text-xs text-white/70">{t("footerRights")}</p>
          <p className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-bold text-white/70">{t("gb_paymentMethods")}:</span>
            <span className="rounded-md border border-white/25 bg-white/10 px-2 py-1 font-bold text-white">
              {t("cartPayCod")}
            </span>
          </p>
        </div>
      </div>
    </footer>
  );
}
