import { Moon, Sun } from "lucide-react";
import { useLang } from "../../i18n/LanguageContext";
import { useTheme } from "../../contexts/ThemeContext";

export function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  const { t } = useLang();
  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={theme === "dark" ? t("lightMode") : t("darkMode")}
      aria-pressed={theme === "dark"}
      className="grid h-10 w-10 place-items-center rounded-full border border-line bg-white text-ink transition hover:border-ghorange dark:border-nightline dark:bg-nightcard dark:text-[#EDEBE3] dark:hover:border-ghorange"
    >
      {theme === "dark" ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
    </button>
  );
}

export function LanguageToggle() {
  const { t, lang, setLang } = useLang();
  return (
    <div className="flex rounded-full border border-line bg-white p-0.5 text-[13px] font-bold dark:border-nightline dark:bg-nightcard" role="group" aria-label={t("language")}>
      <button
        type="button"
        onClick={() => setLang("bn")}
        aria-pressed={lang === "bn"}
        className={`rounded-full px-3 py-1.5 transition ${lang === "bn" ? "bg-navgreen text-white dark:bg-ghorange" : "text-muted hover:text-ink dark:text-nightmuted dark:hover:text-[#EDEBE3]"}`}
      >
        বাংলা
      </button>
      <button
        type="button"
        onClick={() => setLang("en")}
        aria-pressed={lang === "en"}
        className={`rounded-full px-3 py-1.5 transition ${lang === "en" ? "bg-navgreen text-white dark:bg-ghorange" : "text-muted hover:text-ink dark:text-nightmuted dark:hover:text-[#EDEBE3]"}`}
      >
        EN
      </button>
    </div>
  );
}

/**
 * Compact logo for the app topbar: on narrow phones the "FarmMarket"
 * wordmark would push the user menu past the viewport edge (measured
 * scrollWidth 414px at a 390px viewport), so only the icon shows below
 * 420px. The sidebar / public header / footer keep the full wordmark.
 */
export function Logo({ light = false, compact = false }: { light?: boolean; compact?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <img src="/icon.svg" alt="" className="h-9 w-9 rounded-xl" />
      <span
        className={`font-display text-xl font-extrabold tracking-tight ${light ? "text-white" : "text-forest dark:text-paper"} ${
          compact ? "hidden min-[420px]:inline" : ""
        }`}
      >
        Farm<span className="text-ghorange">Market</span>
      </span>
    </span>
  );
}
