import { useQuery } from "@tanstack/react-query";
import { Users, Package, ShoppingBasket, TrendingUp, Database, ScrollText, Tags, Truck } from "lucide-react";
import { adminApi } from "../services/api";
import { useLang } from "../i18n/LanguageContext";
import { apiErrorMessage, unitLabel } from "../utils/format";
import { districtName } from "../utils/crops";
import { roleLabel } from "../utils/roles";
import { Button, LinkButton, Card, ErrorState, PageHeader, Spinner } from "../components/ui/core";
import { StatCard } from "../components/ui/misc";

const activityKindLabel: Record<string, "usersTitle" | "orders" | "products"> = {
  user: "usersTitle",
  order: "orders",
  product: "products",
};

export function AdminDashboardPage() {
  const { t, lang, fmtNum, fmtDate } = useLang();
  const q = useQuery({ queryKey: ["admin-stats"], queryFn: adminApi.stats, retry: false });
  const s = q.data;

  return (
    <div>
      <PageHeader title={t("adminTitle")} sub={t("adminSub")} />
      {q.isLoading && <Spinner label={t("loading")} />}
      {q.isError && <ErrorState message={apiErrorMessage(q.error, t)} onRetry={() => q.refetch()} />}
      {q.isSuccess && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label={t("totalUsers")} value={fmtNum(s?.total_users, 0)} count icon={<Users className="h-5 w-5" />} />
          <StatCard label={t("products")} value={fmtNum(s?.total_products, 0)} count icon={<ShoppingBasket className="h-5 w-5" />} tint="bg-sand" />
          <StatCard label={t("orders")} value={fmtNum(s?.total_orders, 0)} count icon={<Package className="h-5 w-5" />} tint="bg-mint" />
          <StatCard label={t("totalRevenue")} value={`৳${fmtNum(s?.total_revenue)}`} icon={<TrendingUp className="h-5 w-5" />} tint="bg-sand" />
        </div>
      )}
      {s?.users_by_role && (
        <Card className="mt-6 p-5">
          <h2 className="font-display text-lg font-extrabold text-forest dark:text-paper">{t("usersTitle")}</h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {Object.entries(s.users_by_role).map(([role, count]) => (
              // N6 (SQA, 4 Dec): role codes are stored in English — show
              // the Bangla label, never the raw code.
              <span key={role} className="rounded-full bg-mint px-3.5 py-1.5 text-sm font-bold text-forest">
                {roleLabel(t, role)}: {fmtNum(count, 0)}
              </span>
            ))}
          </div>
        </Card>
      )}
      {q.isSuccess && (
        <Card className="mt-6 p-5">
          <h2 className="font-display text-lg font-extrabold text-forest dark:text-paper">{t("recentActivity")}</h2>
          {!s?.recent_activity?.length ? (
            <p className="mt-3 text-sm text-muted dark:text-nightmuted">{t("noRecentActivity")}</p>
          ) : (
            <ul className="mt-3 divide-y divide-border">
              {s.recent_activity.map((a, i) => {
                // ND-2 (SQA, 4 Dec): render the structured parts in the
                // page's language — role label, product + localized
                // quantity/unit, Bangla district — instead of the
                // backend's pre-formatted English `detail`. `detail`
                // stays as the fallback when a part is missing.
                let detail = a.detail;
                if (a.kind === "user" && a.detail_role) detail = roleLabel(t, a.detail_role);
                else if (a.kind === "order" && (a.detail_product || a.detail_quantity != null))
                  detail = [a.detail_product, a.detail_quantity != null ? `${fmtNum(a.detail_quantity)} ${unitLabel(a.detail_unit ?? "kg", lang)}` : ""]
                    .filter(Boolean)
                    .join(" · ");
                else if (a.kind === "product" && a.detail_district) detail = districtName(a.detail_district, lang);
                return (
                  <li key={`${a.kind}-${a.title}-${i}`} className="flex items-center justify-between gap-3 py-2">
                    <div className="min-w-0">
                      <span className="mr-2 rounded-full bg-mint px-2 py-0.5 text-xs font-bold text-forest">
                        {t(activityKindLabel[a.kind] ?? "orders")}
                      </span>
                      {/* ND-10(c): an explicit space node — the badge and
                          the title rendered as "মোট অর্ডার#9". */}
                      {" "}
                      <span className="font-bold">{a.title}</span>
                      {detail && <span className="text-sm text-muted dark:text-nightmuted"> · {detail}</span>}
                    </div>
                    {a.created_at && (
                      <span className="shrink-0 text-xs text-muted dark:text-paper/80">{fmtDate(a.created_at)}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      )}
      <Card className="mt-6 p-5">
        <h2 className="font-display text-lg font-extrabold text-forest dark:text-paper">{t("quickActions")}</h2>
        <div className="mt-4 flex flex-wrap gap-3">
          <LinkButton to="/admin/users" variant="secondary">
            <Users className="h-4 w-4" /> {t("navAdminUsers")}
          </LinkButton>
          <LinkButton to="/admin/data-sources" variant="secondary">
            <Database className="h-4 w-4" /> {t("navDataSources")}
          </LinkButton>
          <LinkButton to="/admin/audit-logs" variant="secondary">
            <ScrollText className="h-4 w-4" /> {t("navAuditLogs")}
          </LinkButton>
          <LinkButton to="/admin/delivery-partners" variant="secondary">
            <Truck className="h-4 w-4" /> {t("navDeliveryPartners")}
          </LinkButton>
          <LinkButton to="/admin/categories" variant="secondary">
            <Tags className="h-4 w-4" /> {t("navCategories")}
          </LinkButton>
        </div>
      </Card>
    </div>
  );
}
