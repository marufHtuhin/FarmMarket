import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Package } from "lucide-react";
import { ordersApi } from "../services/api";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../i18n/LanguageContext";
import { useToast } from "../contexts/ToastContext";
import { apiErrorMessage, hasActiveDelivery, unitLabel } from "../utils/format";
import { displayName } from "../utils/crops";
import { displayUserName } from "../utils/roles";
import { Button, LinkButton, Card, EmptyState, ErrorState, PageHeader, Spinner } from "../components/ui/core";
import { StatusBadge } from "../components/ui/misc";

export function OrdersPage() {
  const { t, fmtNum, fmtDateTime, lang } = useLang();
  const { user } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["orders"], queryFn: ordersApi.listMine });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: number; status: string }) => ordersApi.setStatus(id, status),
    onSuccess: () => {
      toast(t("updated"), "success");
      qc.invalidateQueries({ queryKey: ["orders"] });
    },
    onError: (e) => toast(apiErrorMessage(e, t), "error"),
  });

  return (
    <div>
      <PageHeader title={t("myOrders")} sub={t("orderSub")} />
      {q.isLoading && <Spinner label={t("loading")} />}
      {q.isError && <ErrorState message={apiErrorMessage(q.error, t)} onRetry={() => q.refetch()} />}
      {q.isSuccess && q.data.length === 0 && (
        <EmptyState
          icon={<Package className="h-10 w-10 text-leaf" />}
          title={t("noOrders")}
          action={
            user?.role === "buyer" ? (
              <LinkButton to="/marketplace">{t("exploreMarket")}</LinkButton>
            ) : undefined
          }
        />
      )}
      {q.isSuccess && q.data.length > 0 && (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {q.data.map((o) => (
            <Card key={o.id} className="p-5 transition hover:-translate-y-0.5 hover:shadow-lift">
              <div className="flex items-start justify-between gap-2.5">
                <Link to={`/orders/${o.id}`} className="font-bold hover:text-ghorange">
                  #{o.id} · {displayName(o.product_name, lang)}
                </Link>
                <StatusBadge status={o.status} label={t(o.status)} />
              </div>
              <p className="mt-2 text-xs text-muted dark:text-nightmuted">
                {fmtNum(o.quantity)} {unitLabel(o.unit, lang)} × ৳{fmtNum(o.unit_price)}
                {o.created_at ? (
                  <>
                    {" · "}
                    <span className="dark:text-paper/80">{fmtDateTime(o.created_at)}</span>
                  </>
                ) : (
                  ""
                )}
              </p>
              {/* v7.21 (live proof, 5 Dec): the payable total is items +
                  the recorded delivery fee — the same amount the buyer
                  agreed at checkout and the detail page shows. */}
              <h3 className="my-2 font-display text-xl font-extrabold">৳{fmtNum(o.total_amount + (o.delivery_fee ?? 0))}</h3>
              {(o.delivery_status || o.delivery_partner || o.transporter || o.tracking_id) && (
                <div className="mt-2 space-y-1 text-xs text-muted dark:text-nightmuted">
                  <p>
                    {t("deliveryStatus")}:{" "}
                    <span className="font-bold text-ink dark:text-paper">
                      {t(`dlv_status_${o.delivery_status ?? (o.delivery_partner || o.transporter ? "assigned" : "not_assigned")}`)}
                    </span>
                  </p>
                  {o.delivery_partner && (
                    <p>
                      {t("deliveryPartnerLabel")}:{" "}{o.delivery_partner.name}
                    </p>
                  )}
                  {!o.delivery_partner && o.transporter && (
                    <p>
                      {/* v7.24: stored name "Transporter" rendered raw in
                          the orders list — Bangla role label instead. */}
                      {t("transporterLabel")}:{" "}{displayUserName(o.transporter.name, "transporter", t)}
                    </p>
                  )}
                  {o.tracking_id && (
                    <p>
                      {t("trackingId")}:{" "}
                      {o.delivery_partner?.website ? (
                        <a
                          href={o.delivery_partner.website}
                          target="_blank"
                          rel="noreferrer"
                          className="font-bold text-ghorange hover:underline"
                        >
                          {o.tracking_id}
                        </a>
                      ) : (
                        <span className="font-bold text-ink dark:text-paper">{o.tracking_id}</span>
                      )}
                    </p>
                  )}
                </div>
              )}
              {user?.role === "farmer" && o.status === "pending" && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button size="sm" loading={statusMutation.isPending} onClick={() => statusMutation.mutate({ id: o.id, status: "accepted" })}>
                    {t("accept")}
                  </Button>
                  <Button variant="secondary" size="sm" loading={statusMutation.isPending} onClick={() => statusMutation.mutate({ id: o.id, status: "rejected" })}>
                    {t("reject")}
                  </Button>
                </div>
              )}
              {/* ND-5 (SQA, 4 Dec): no "সম্পন্ন" button while a delivery
                  is active — completing it would leave the order
                  completed with its delivery still "পথে আছে". The
                  order completes when the delivery is delivered. */}
              {user?.role === "farmer" && o.status === "accepted" && !hasActiveDelivery(o.delivery_status) && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button size="sm" loading={statusMutation.isPending} onClick={() => statusMutation.mutate({ id: o.id, status: "completed" })}>
                    {t("complete")}
                  </Button>
                </div>
              )}
              {user?.role === "buyer" && o.status === "pending" && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button variant="secondary" size="sm" loading={statusMutation.isPending} onClick={() => statusMutation.mutate({ id: o.id, status: "cancelled" })}>
                    {t("cancel")}
                  </Button>
                </div>
              )}
              <Link to={`/orders/${o.id}`} className="mt-3 block text-sm font-bold text-ghorange hover:underline">
                {t("orderDetail")} →
              </Link>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
