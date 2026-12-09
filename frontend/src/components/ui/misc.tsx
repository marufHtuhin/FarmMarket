import type { ReactNode } from "react";
import { X } from "lucide-react";
import { statusTone } from "../../utils/format";
import { useLang } from "../../i18n/LanguageContext";

export function Badge({
  children,
  tone = "gray",
  className = "",
}: {
  children: ReactNode;
  tone?: "green" | "amber" | "red" | "gray" | "marigold";
  className?: string;
}) {
  const tones: Record<string, string> = {
    green: "bg-mint text-forest",
    amber: "bg-sand text-amber-800",
    red: "bg-red-100 text-red-800",
    gray: "bg-cream text-muted",
    marigold: "bg-marigold text-forest",
  };
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-extrabold ${tones[tone]} ${className}`}>
      {children}
    </span>
  );
}

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  return <Badge tone={statusTone(status)}>{label ?? status}</Badge>;
}

export function Modal({
  open,
  onClose,
  title,
  children,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  wide?: boolean;
}) {
  const { t } = useLang();
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div
        className={`max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white shadow-lift dark:border dark:border-nightline dark:bg-nightcard sm:rounded-3xl ${wide ? "sm:max-w-2xl" : "sm:max-w-lg"}`}
      >
        <div className="sticky top-0 flex items-center justify-between gap-3 border-b border-line bg-white px-5 py-4 dark:border-nightline dark:bg-nightcard">
          <h2 className="font-display text-lg font-extrabold text-forest dark:text-paper">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("close")}
            className="rounded-full bg-cream p-2 text-muted hover:text-ink dark:bg-white/10 dark:text-nightmuted dark:hover:text-paper"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function Drawer({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  const { t } = useLang();
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[90] bg-black/45" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-y-0 left-0 flex w-[85vw] max-w-sm flex-col bg-white shadow-lift dark:bg-nightcard">
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4 dark:border-nightline">
          <h2 className="font-display text-lg font-extrabold text-forest dark:text-paper">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("close")}
            className="rounded-full bg-cream p-2 text-muted hover:text-ink dark:bg-white/10 dark:text-nightmuted dark:hover:text-paper"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="thin-scroll flex-1 overflow-y-auto p-5">{children}</div>
      </div>
      <button type="button" aria-label={t("close")} className="absolute inset-y-0 right-0 w-[15vw]" onClick={onClose} />
    </div>
  );
}

/**
 * Stat tile — deliberately NOT a Card: plain tinted tile, smaller radius,
 * no border, no shadow (audit v6 P2-14). Stats are numbers, not content
 * panels, so they must not wear the same rounded-3xl shadow-card as the
 * panels around them. The icon is plain forest text, not a leaf chip.
 */
export function StatCard({
  label,
  value,
  icon,
  tint = "bg-mint",
  count = false,
}: {
  label: string;
  value: string;
  icon: ReactNode;
  tint?: string;
  // D11 (SQA, 4 Dec): Hind Siliguri's Bengali ৫ is a near-homoglyph of
  // the Taka sign ৳ at display weight — a bare "৫" under "মোট অর্ডার"
  // read as currency. A count stat therefore carries its Bangla
  // classifier "টি" (৫টি অর্ডার), which can never be read as money.
  // Money stats (৳-prefixed) and quantities with their own unit (kg)
  // never set this.
  count?: boolean;
}) {
  const { lang } = useLang();
  const shown = count && lang === "bn" ? `${value}টি` : value;
  return (
    <div className={`${tint} rounded-2xl p-4 dark:bg-nightcard sm:p-5`}>
      <div className="flex items-start justify-between gap-3">
        <span className="block min-w-0 text-[13px] font-semibold text-muted dark:text-nightmuted">{label}</span>
        <span className="shrink-0 text-forest dark:text-paper" aria-hidden="true">
          {icon}
        </span>
      </div>
      <b className="mt-1 block truncate font-display text-[26px] leading-tight font-extrabold text-forest dark:text-paper">{shown}</b>
    </div>
  );
}
