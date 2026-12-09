import { useQuery } from "@tanstack/react-query";
import { Handshake } from "lucide-react";
import { matchesApi, type MatchReason } from "../services/api";
import { useLang } from "../i18n/LanguageContext";
import { useAuth } from "../contexts/AuthContext";
import { apiErrorMessage, unitLabel } from "../utils/format";
import { districtName } from "../utils/crops";
import { MessageButton } from "../components/MessageButton";
import { Button, LinkButton, Card, EmptyState, ErrorState, PageHeader, Spinner } from "../components/ui/core";

export function MatchesPage() {
  const { t, fmtNum, lang } = useLang();
  const { user } = useAuth();
  const q = useQuery({ queryKey: ["matches"], queryFn: matchesApi.list });

  // D10 (SQA, 4 Dec): reasons arrive as stable codes from the backend
  // and are translated here — a Bengali page never shows the old
  // English reason strings. Unknown codes fall back to the code itself.
  const reasonText = (r: MatchReason): string => {
    switch (r.code) {
      case "product_unit_match":
        return t("matchReasonProductUnit");
      case "full_quantity":
        return t("matchReasonFullQty");
      case "partial_quantity":
        return t("matchReasonPartialQty", { pct: r.pct ?? 0 });
      case "price_within_budget":
        return t("matchReasonPriceWithin");
      case "price_above_budget":
        return t("matchReasonPriceAbove", { pct: r.pct ?? 0 });
      case "same_district":
        return t("matchReasonSameDistrict");
      case "different_district":
        return t("matchReasonDiffDistrict");
      case "no_date_constraint":
        return t("matchReasonNoDate");
      case "available_before":
        return t("matchReasonAvailableBefore", { days: r.days ?? 0 });
      default:
        return r.code;
    }
  };

  return (
    <div>
      <PageHeader title={t("matchesTitle")} sub={t("matchSub")} />
      <div className="mb-5 rounded-2xl border border-[#f4e4bf] bg-[#fff8e9] px-4 py-3 text-[13px] text-[#80632d]">
        {t("matchNotice")}
      </div>
      {q.isLoading && <Spinner label={t("loading")} />}
      {q.isError && <ErrorState message={apiErrorMessage(q.error, t)} onRetry={() => q.refetch()} />}
      {q.isSuccess && q.data.length === 0 && (
        <EmptyState icon={<Handshake className="h-10 w-10 text-leaf" />} title={t("noMatches")} />
      )}
      {q.isSuccess && q.data.length > 0 && (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {q.data.map((m, i) => (
            <Card key={`${m.demand_id}-${m.product_id}-${i}`} className="p-5 transition hover:-translate-y-0.5 hover:shadow-lift">
              <div className="flex items-start justify-between gap-2.5">
                <span className="rounded-full bg-[#e8f6ec] px-2.5 py-1 text-[11px] font-bold text-forest">
                  {t("smartMatches")}
                </span>
                <span className="font-display text-[32px] font-extrabold leading-none text-leaf dark:text-[#4ADE80]">{fmtNum(m.score)}%</span>
              </div>
              <h3 className="my-2 font-display text-xl font-extrabold">{m.product_name}</h3>
              <p className="text-xs text-muted dark:text-nightmuted">
                {m.farmer_name} → {m.buyer_name} · {districtName(m.district, lang)}
              </p>
              <div className="my-3 h-2 overflow-hidden rounded-full bg-cream">
                <div className="h-full rounded-full bg-leaf" style={{ width: `${Math.max(0, Math.min(100, m.score))}%` }} />
              </div>
              <div className="grid grid-cols-2 gap-2 text-[13px] text-muted dark:text-nightmuted">
                <p>
                  {t("quantityLabel")}:{" "}<b className="text-ink dark:text-paper">{fmtNum(m.quantity)} {unitLabel(m.unit, lang)}</b>
                </p>
                <p>
                  {t("targetQuantity")}:{" "}<b className="text-ink dark:text-paper">{fmtNum(m.required_quantity)} {unitLabel(m.unit, lang)}</b>
                </p>
                <p>
                  {t("farmerPrice")}:{" "}<b className="text-ink dark:text-paper">৳{fmtNum(m.farmer_price)}</b>
                </p>
                <p>
                  {t("budget")}:{" "}<b className="text-ink dark:text-paper">৳{fmtNum(m.target_price)}</b>
                </p>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-[#6e7e72] dark:text-nightmuted">
                <b>{t("matchReasons")}:</b> {m.reasons.map(reasonText).join(" · ")}
              </p>
              <LinkButton to={`/marketplace/${m.product_id}`} variant="secondary" size="sm" className="mt-4 w-full">
                {t("viewProduct")}
              </LinkButton>
              {((user?.role === "farmer" && m.buyer_id) || (user?.role === "buyer" && m.farmer_id)) && (
                <div className="mt-3">
                  <MessageButton
                    size="sm"
                    otherUserId={(user?.role === "farmer" ? m.buyer_id : m.farmer_id) as number}
                    listingId={m.product_id}
                    label={t(user?.role === "farmer" ? "messageBuyer" : "messageFarmer")}
                  />
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
