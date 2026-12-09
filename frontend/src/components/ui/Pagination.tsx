import { useLang } from "../../i18n/LanguageContext";
import { Button } from "./core";

/** v7.33 (Maruf, 8 Dec): one visible pagination bar for the admin
 *  tables (Users / Categories / Audit log) — range + total on the
 *  left, Prev / page x-y / Next on the right, numbers in the UI
 *  language's digits (Bangla digits in Bangla mode). Rendered even
 *  for a single page so the control is always discoverable. */
export function Pagination({
  page,
  totalPages,
  total,
  pageSize,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  total: number;
  pageSize: number;
  onPageChange: (page: number) => void;
}) {
  const { t, fmtNum } = useLang();
  const safePage = Math.min(Math.max(1, page), Math.max(1, totalPages));
  const from = total === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const to = Math.min(total, safePage * pageSize);
  return (
    <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
      <span className="text-sm text-muted dark:text-nightmuted">
        {t("gb_showing", {
          from: fmtNum(from, 0),
          to: fmtNum(to, 0),
          total: fmtNum(total, 0),
        })}
      </span>
      <div className="flex items-center gap-3">
        <Button
          variant="secondary"
          size="sm"
          disabled={safePage <= 1}
          onClick={() => onPageChange(Math.max(1, safePage - 1))}
        >
          {t("previous")}
        </Button>
        <span className="text-sm font-bold">
          {t("pageOf")} {fmtNum(safePage, 0)} / {fmtNum(Math.max(1, totalPages), 0)}
        </span>
        <Button
          variant="secondary"
          size="sm"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(Math.min(totalPages, safePage + 1))}
        >
          {t("next")}
        </Button>
      </div>
    </div>
  );
}
