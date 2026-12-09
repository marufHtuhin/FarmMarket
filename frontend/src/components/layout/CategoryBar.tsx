import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ChevronDown } from "lucide-react";
import { productsApi } from "../../services/api";
import { useCategories } from "../../hooks/useCategories";
import { useLang } from "../../i18n/LanguageContext";
import {
  CATEGORIES,
  CATEGORY_BUCKETS,
  categoryFilterValue,
  cropId,
  displayName,
  productInCategory,
} from "../../utils/crops";

interface DropdownItem {
  id: number;
  name: string;
}

/**
 * v7.28 (Maruf, 7 Dec): the top category bar, shared by the homepage and
 * the marketplace page. Hovering a category opens a white dropdown listing
 * that category's REAL products (from the live catalogue, grouped by
 * cropCat, one row per crop — a crop listed by several farmers appears
 * once, linked to its first listing). This is what Maruf asked for after
 * the v7.27 toggle fix: "cursor nile jeno eirokom hoi" — the reference
 * screenshot is a grocery nav bar whose Honey item drops down to
 * Sundarban Honey, Black Seed Honey, ... on hover.
 *
 * Interaction (hover must NOT be the only way in):
 * - Mouse: hovering the category (or the panel) opens it; leaving both
 *   closes it after a short delay, so the pointer can travel the gap.
 * - Touch: there is no hover — tapping the chevron toggles the panel
 *   (tap again, or tap elsewhere, closes it). Tapping the category NAME
 *   itself navigates, exactly as before.
 * - Keyboard: focusing the name or the chevron opens the panel; Escape
 *   or tabbing out of the bar closes it.
 * The desktop panel is positioned under the hovered item (measured
 * offsetLeft — the strip scrolls, so a plain left-0 panel would sit in
 * the wrong place); on mobile the same list renders as an inline white
 * panel under the strip instead, because an absolutely-positioned panel
 * inside a scrollable strip would clip or fly off-screen.
 *
 * The dropdown lists PRODUCTS (content), never nav destinations — the
 * no-duplicate-nav rule is untouched. The marketplace sidebar filter
 * toggles stay exactly as they are: the dropdown is navigation, the
 * sidebar is filtering.
 */
export function CategoryBar() {
  const { t, lang } = useLang();
  const q = useQuery({ queryKey: ["products"], queryFn: () => productsApi.list() });
  const catsQ = useCategories();
  // v7.29: the bar reads the LIVE category list — the four built-ins
  // (short key, i18n label) plus any admin-created category (its Bangla
  // name as the label, `cat-<id>` as the filter). A new category shows
  // up here the moment the admin saves it; with zero products its
  // dropdown honestly shows "no results".
  const barItems = useMemo(() => {
    const base = CATEGORIES.filter((c) => c.key !== "all").map((c) => ({
      key: c.key as string,
      label: t(c.labelKey),
      filter: c.key as string,
    }));
    const extra = (catsQ.data ?? [])
      .filter((c) => !(c.name in CATEGORY_BUCKETS))
      .map((c) => ({ key: categoryFilterValue(c), label: c.name, filter: categoryFilterValue(c) }));
    return [...base, ...extra];
  }, [catsQ.data, t]);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [panelLeft, setPanelLeft] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef(new Map<string, HTMLDivElement>());
  const closeTimer = useRef<number | null>(null);

  // One row per crop, first listing wins (deterministic: lowest id).
  // A product belongs to exactly one bar item (first match wins):
  // built-ins match by bucket, new categories by category_id.
  const groups = useMemo(() => {
    const out: Record<string, DropdownItem[]> = {};
    for (const item of barItems) out[item.key] = [];
    if (!q.data) return out;
    const seen = new Set<string>();
    for (const p of [...q.data].sort((a, b) => a.id - b.id)) {
      const key = cropId(p.name) ?? p.name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      for (const item of barItems) {
        if (productInCategory(p, item.filter)) {
          out[item.key].push({ id: p.id, name: p.name });
          break;
        }
      }
    }
    return out;
  }, [q.data, barItems]);

  const cancelClose = useCallback(() => {
    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  }, []);

  const scheduleClose = useCallback(() => {
    cancelClose();
    closeTimer.current = window.setTimeout(() => setOpenKey(null), 120);
  }, [cancelClose]);

  const open = useCallback(
    (key: string) => {
      cancelClose();
      const el = itemRefs.current.get(key);
      const rootW = rootRef.current?.clientWidth ?? 0;
      const left = el ? el.offsetLeft : 0;
      // Clamp so the 288px panel never runs off the bar's right edge.
      setPanelLeft(Math.max(0, Math.min(left, Math.max(0, rootW - 288 - 8))));
      setOpenKey(key);
    },
    [cancelClose]
  );

  const toggle = useCallback(
    (key: string) => {
      if (openKey === key) {
        cancelClose();
        setOpenKey(null);
      } else {
        open(key);
      }
    },
    [openKey, open, cancelClose]
  );

  // Close on Escape, on tapping/clicking outside the bar, and when focus
  // leaves the bar entirely (keyboard users tabbing past the panel).
  useEffect(() => {
    if (openKey === null) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpenKey(null);
    };
    const onFocusIn = (e: FocusEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpenKey(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenKey(null);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openKey ]);

  useEffect(() => () => cancelClose(), [cancelClose]);

  const openCat = openKey ? barItems.find((c) => c.key === openKey) : undefined;
  const openItems = openKey ? groups[openKey] ?? [] : [];

  const panelList = (
    <>
      {q.isLoading && (
        <p className="px-4 py-2.5 text-sm font-semibold text-muted dark:text-nightmuted">
          {t("loading")}
        </p>
      )}
      {q.isError && (
        <p className="px-4 py-2.5 text-sm font-semibold text-muted dark:text-nightmuted">
          {t("errorGeneric")}
        </p>
      )}
      {q.isSuccess && openItems.length === 0 && (
        <p className="px-4 py-2.5 text-sm font-semibold text-muted dark:text-nightmuted">
          {t("noResults")}
        </p>
      )}
      {q.isSuccess && openItems.length > 0 && (
        <ul>
          {openItems.map((item) => (
            <li key={item.id}>
              <Link
                to={`/marketplace/${item.id}`}
                onClick={() => setOpenKey(null)}
                className="block px-4 py-2 text-sm font-semibold text-ink hover:bg-cream hover:text-ghorange dark:text-paper dark:hover:bg-white/10 dark:hover:text-ghorange"
              >
                {displayName(item.name, lang)}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {openCat && (
        <Link
          to={`/marketplace?category=${openCat.filter}`}
          onClick={() => setOpenKey(null)}
          className="mt-1 block border-t border-line px-4 py-2.5 text-sm font-bold text-ghorange hover:bg-cream dark:border-nightline dark:hover:bg-white/10"
        >
          {t("viewAll")} ({openCat.label})
        </Link>
      )}
    </>
  );

  return (
    <div ref={rootRef} data-testid="category-bar" className="relative bg-navgreen text-white dark:bg-night">
      {/* Dark-green category strip — horizontally scrollable on small
          screens, like the v7.25 guest bar it replaces. */}
      <div className="no-scrollbar mx-auto flex max-w-[1440px] items-center gap-1 overflow-x-auto px-4 sm:px-6">
        <Link
          to="/marketplace"
          className="shrink-0 whitespace-nowrap rounded-full px-3 py-2.5 text-sm font-bold text-white hover:bg-white/10"
        >
          {t("hf_allCategories")}
        </Link>
        {barItems.map((c) => {
          const key = c.key;
          const isOpen = openKey === key;
          return (
            <div
              key={c.key}
              ref={(el) => {
                if (el) itemRefs.current.set(key, el);
                else itemRefs.current.delete(key);
              }}
              className="flex shrink-0 items-center"
              // Mouse hover only (pointerType guard): a touch tap also
              // synthesises pointerover, which would open the panel and
              // then let the tap's click toggle it straight closed.
              // Guard is !== "touch" (not === "mouse"): real browsers
              // always set pointerType, but synthetic/test events carry
              // none — a missing value behaves like a mouse here.
              onPointerEnter={(e) => {
                if (e.pointerType !== "touch") open(key);
              }}
              onPointerLeave={(e) => {
                if (e.pointerType !== "touch") scheduleClose();
              }}
            >
              {/* Focus opens the panel — but ONLY on this link, not on
                  the wrapper: a tap/click focuses the chevron button
                  first, and a wrapper-level onFocus would open the
                  panel a beat before the click toggles it straight
                  closed again (the first tap would visibly do nothing).
                  The button stays toggle-only; keyboard users tab to
                  this link first, so focus-open still works for them. */}
              <Link
                to={`/marketplace?category=${c.filter}`}
                onFocus={() => open(key)}
                // Navigating away closes the panel — without this the
                // dropdown would stay open over the filtered grid.
                onClick={() => setOpenKey(null)}
                className={`whitespace-nowrap rounded-full px-3 py-2.5 text-sm font-semibold transition hover:bg-white/10 hover:text-white ${
                  isOpen ? "bg-white/10 text-white" : "text-white/85"
                }`}
              >
                {c.label}
              </Link>
              <button
                type="button"
                aria-expanded={isOpen}
                aria-haspopup="true"
                aria-controls={`cat-panel-${key}`}
                aria-label={`${t("viewAll")} ${c.label}`}
                onClick={() => toggle(key)}
                className={`-ml-1 grid h-8 w-8 shrink-0 place-items-center rounded-full transition hover:bg-white/10 hover:text-white ${
                  isOpen ? "bg-white/10 text-white" : "text-white/70"
                }`}
              >
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${isOpen ? "rotate-180" : ""}`}
                />
              </button>
            </div>
          );
        })}
      </div>

      {/* Desktop dropdown: white panel under the hovered category. */}
      {openKey && (
        <div
          id={`cat-panel-${openKey}`}
          className="absolute z-50 hidden w-72 rounded-xl border border-line bg-white py-1 shadow-lift lg:block dark:border-nightline dark:bg-nightcard dark:shadow-none"
          style={{ left: panelLeft, top: "100%" }}
          onPointerEnter={(e) => {
            if (e.pointerType !== "touch") cancelClose();
          }}
          onPointerLeave={(e) => {
            if (e.pointerType !== "touch") scheduleClose();
          }}
        >
          <div className="max-h-80 overflow-y-auto thin-scroll">{panelList}</div>
        </div>
      )}

      {/* Mobile / touch: the same list as an inline white panel under the
          strip — an absolute panel would clip inside the scrollable strip
          or fly off a 390px viewport. */}
      {openKey && (
        <div
          data-testid="cat-panel-mobile"
          className="border-t border-white/10 bg-white px-2 py-1 shadow-lift lg:hidden dark:border-nightline dark:bg-nightcard"
        >  <div className="max-h-80 overflow-y-auto thin-scroll">{panelList}</div>
        </div>
      )}
    </div>
  );
}
