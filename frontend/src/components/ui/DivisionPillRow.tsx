import { useRef } from "react";
import { ChevronLeft, ChevronRight, Home } from "lucide-react";
import { useLang } from "../../i18n/LanguageContext";

export interface DivisionPillItem {
  id: string;
  label: string;
  /** Condition glyph (weather pills) — shown between the label and the temp. */
  glyph?: string;
  /** Pre-formatted temperature, e.g. "২১°" — omitted while its data
      loads, so a pill never shows a placeholder number. */
  temp?: string | null;
  /** Small home icon (the default/home division, Dhaka). */
  home?: boolean;
  /** Soft background tint for an UNSELECTED pill (condition colour on
      the weather page); selected pills are always orange. */
  tone?: string;
}

/** One-line horizontal row of division pills with < > scroll arrows
 *  (v7.28, Maruf's weather-widget reference): the row never wraps.
 *  v7.32: arrows are phone/tablet-only (lg:hidden) — on desktop the
 *  full row fits, so the arrows were pointless there.
 *  Shared by the weather page (name + condition icon + real temp) and
 *  the bazardor page (name only); both keep their existing selection
 *  behaviour, only the presentation changes. */
export function DivisionPillRow({
  items,
  selectedId,
  onSelect,
}: {
  items: DivisionPillItem[];
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  const { t } = useLang();
  const rowRef = useRef<HTMLDivElement>(null);
  const scroll = (dir: 1 | -1) => {
    const el = rowRef.current;
    if (el) el.scrollBy({ left: dir * 320, behavior: "smooth" });
  };
  return (
    <div className="flex items-center gap-2">
      <div
        ref={rowRef}
        className="no-scrollbar flex min-w-0 flex-1 flex-nowrap gap-2 overflow-x-auto scroll-smooth pb-1"
      >
        {items.map((item) => {
          const selected = item.id === selectedId;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item.id)}
              aria-pressed={selected}
              className={`flex shrink-0 snap-start items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-2 text-sm font-bold transition ${
                selected
                  ? "bg-ghorange text-white shadow-lift ring-2 ring-ghorange/40"
                  : `border border-line text-ink hover:border-ghorange dark:border-nightline dark:text-paper ${
                      item.tone ?? "bg-white dark:bg-nightcard"
                    }`
              }`}
            >
              {item.home && <Home className="h-3.5 w-3.5 shrink-0" aria-hidden />}
              <span>{item.label}</span>
              {item.glyph && <span aria-hidden>{item.glyph}</span>}
              {item.temp && <span className="font-extrabold">{item.temp}</span>}
            </button>
          );
        })}
      </div>
      <span className="flex shrink-0 gap-1.5 lg:hidden">
        <button
          type="button"
          onClick={() => scroll(-1)}
          aria-label={t("gb_scrollLeft")}
          className="grid h-9 w-9 place-items-center rounded-full border border-line bg-white text-forest shadow-sm transition hover:border-ghorange hover:text-ghorange dark:border-nightline dark:bg-nightcard dark:text-paper"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <button
          type="button"
          onClick={() => scroll(1)}
          aria-label={t("gb_scrollRight")}
          className="grid h-9 w-9 place-items-center rounded-full border border-line bg-white text-forest shadow-sm transition hover:border-ghorange hover:text-ghorange dark:border-nightline dark:bg-nightcard dark:text-paper"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      </span>
    </div>
  );
}
