import { useLang } from "../i18n/LanguageContext";
import { Badge } from "./ui/misc";

/** v7.31 (Maruf, 8 Dec): one Bangla label + tone per product status,
 *  shared by the farmer's "আমার পণ্য" page and the admin approvals
 *  view, so a status never renders as a raw English code anywhere.
 *
 *  Meanings (POLISH_NOTES v7.31):
 *  - available = লাইভ (buyers can see + order it)
 *  - pending = অপেক্ষমাণ (waiting for admin approval, invisible to buyers)
 *  - rejected = প্রত্যাখ্যাত (admin refused it, with feedback)
 *  - hidden = লুকানো (admin hid it; plain visibility toggle, reversible)
 *  - restricted = সীমিত (admin policy hold with a written reason;
 *    invisible to buyers; a farmer edit re-submits it as pending)
 *  - removed = সরানো হয়েছে (soft-deleted) */
export function productStatusLabel(status: string | undefined, t: (key: string) => string): string {
  switch (status) {
    case "available":
      return t("statusLive");
    case "pending":
      return t("statusPending");
    case "rejected":
      return t("statusRejected");
    case "hidden":
      return t("statusHidden");
    case "restricted":
      return t("statusRestricted");
    case "removed":
      return t("statusRemoved");
    default:
      return t("statusLive");
  }
}

export function productStatusTone(status: string | undefined): "green" | "amber" | "red" | "gray" | "marigold" {
  switch (status) {
    case "available":
      return "green";
    case "pending":
      return "amber";
    case "rejected":
      return "red";
    case "hidden":
      return "gray";
    case "restricted":
      return "marigold";
    case "removed":
      return "gray";
    default:
      return "green";
  }
}

export function ProductStatusBadge({ status }: { status: string | undefined }) {
  const { t } = useLang();
  return <Badge tone={productStatusTone(status)}>{productStatusLabel(status, t)}</Badge>;
}
