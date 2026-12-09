import { Fragment, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, CheckCircle2, ClipboardList, ExternalLink, PackageCheck, Truck, UserCheck } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { deliveryPartnersApi, deliveriesApi, ordersApi, transportersApi } from "../services/api";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../i18n/LanguageContext";
import { useToast } from "../contexts/ToastContext";
import { apiErrorMessage, hasActiveDelivery, unitLabel } from "../utils/format";
import { displayName, districtName } from "../utils/crops";
import { displayUserName } from "../utils/roles";
import { Button, LinkButton, Card, EmptyState, ErrorState, Spinner } from "../components/ui/core";
import { StatusBadge } from "../components/ui/misc";
import { Field, Input, Select } from "../components/ui/fields";
import { MessageButton } from "../components/MessageButton";

/** Delivery state machine (backend/app/routers/deliveries.py):
 *  not_assigned -> assigned -> picked_up -> in_transit -> delivered. */
const DELIVERY_STEPS = ["not_assigned", "assigned", "picked_up", "in_transit", "delivered"] as const;
const DELIVERY_STEP_ICONS: LucideIcon[] = [ClipboardList, UserCheck, PackageCheck, Truck, CheckCircle2];

// Allowed next steps mirror the backend (deliveries.ALLOWED_TRANSITIONS)
// and the transporter Deliveries page: assigned -> picked_up;
// picked_up -> in_transit | delivered; in_transit -> delivered.
const NEXT_STATUS: Record<string, { status: string; labelKey: string }[]> = {
  assigned: [{ status: "picked_up", labelKey: "markPickedUp" }],
  picked_up: [
    { status: "in_transit", labelKey: "markInTransit" },
    { status: "delivered", labelKey: "markDelivered" },
  ],
  in_transit: [{ status: "delivered", labelKey: "markDelivered" }],
};

export function OrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const orderId = Number(id);
  const { t, fmtNum, fmtDateTime, lang } = useLang();
  const { user } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [transporterId, setTransporterId] = useState("");
  const [assignMode, setAssignMode] = useState<"transporter" | "courier">("transporter");
  const [partnerId, setPartnerId] = useState("");
  const [deliveryFee, setDeliveryFee] = useState("");
  const [trackingId, setTrackingId] = useState("");

  // GET /orders/{id} is in the shared contract; fall back to /orders/my.
  const q = useQuery({
    queryKey: ["order", orderId],
    queryFn: async () => {
      try {
        return await ordersApi.get(orderId);
      } catch (e) {
        const status = (e as { response?: { status?: number } }).response?.status;
        if (status === 404) {
          const mine = await ordersApi.listMine();
          const found = mine.find((o) => o.id === orderId);
          if (found) return found;
        }
        throw e;
      }
    },
    enabled: Number.isFinite(orderId),
    retry: false,
  });

  // Public transporter directory (no contact details) — the backend lets the
  // order's farmer or an admin assign, so the picker must work for both.
  const transportersQ = useQuery({
    queryKey: ["transporters"],
    queryFn: () => transportersApi.list(),
    enabled: user?.role === "admin" || user?.role === "farmer",
    retry: false,
  });

  // Active third-party courier partners (Steadfast, Pathao, ...). The public
  // list also feeds the delivery section below: buyers need the full partner
  // record (coverage, COD, per-kg fee) that the order itself does not carry.
  const partnersQ = useQuery({
    queryKey: ["delivery-partners"],
    queryFn: () => deliveryPartnersApi.list(),
    enabled: user?.role === "admin" || user?.role === "farmer" || !!q.data?.delivery_partner,
    retry: false,
  });

  const statusMutation = useMutation({
    mutationFn: (status: string) => ordersApi.setStatus(orderId, status),
    onSuccess: () => {
      toast(t("updated"), "success");
      qc.invalidateQueries({ queryKey: ["order", orderId] });
      qc.invalidateQueries({ queryKey: ["orders"] });
    },
    onError: (e) => toast(apiErrorMessage(e, t), "error"),
  });

  // v7.12 (Maruf, 4 Dec): an admin may advance the delivery status by
  // hand — the interim manual step until courier APIs arrive. A
  // courier-assigned order has no transporter, so without this its
  // timeline stalled at "assigned"; the backend enforces the same
  // state machine for admin as for the transporter.
  const deliveryMutation = useMutation({
    mutationFn: (status: string) => deliveriesApi.setStatus(orderId, status),
    onSuccess: () => {
      toast(t("updated"), "success");
      qc.invalidateQueries({ queryKey: ["order", orderId] });
      qc.invalidateQueries({ queryKey: ["orders"] });
    },
    onError: (e) => toast(apiErrorMessage(e, t), "error"),
  });

  const assignMutation = useMutation({
    mutationFn: () =>
      assignMode === "courier"
        ? ordersApi.assign(orderId, {
            partner_id: Number(partnerId),
            delivery_fee: deliveryFee === "" ? undefined : Number(deliveryFee),
            tracking_id: trackingId.trim() || undefined,
          })
        : ordersApi.assign(orderId, { transporter_id: Number(transporterId) }),
    onSuccess: () => {
      toast(t(assignMode === "courier" ? "partnerAssigned" : "transporterAssigned"), "success");
      qc.invalidateQueries({ queryKey: ["order", orderId] });
    },
    onError: (e) => toast(apiErrorMessage(e, t), "error"),
  });

  if (q.isLoading) return <Spinner label={t("loading")} />;
  if (q.isError) return <ErrorState message={apiErrorMessage(q.error, t)} onRetry={() => q.refetch()} />;
  const o = q.data;
  if (!o)
    return (
      <EmptyState
        title={t("orderNotFound")}
        action={
          <LinkButton to="/orders" variant="secondary">{t("back")}</LinkButton>
        }
      />
    );

  const transporters = transportersQ.data || [];
  const canAssign =
    (user?.role === "farmer" || user?.role === "admin") &&
    o.status === "accepted" &&
    // NEW DEFECT 5 (SQA, 5 Dec): the assignment section stayed visible
    // while a delivery was already assigned and in transit. It shows
    // only while no delivery is active (the API still permits a
    // re-assignment while merely "assigned", but the UI no longer
    // offers it — an active delivery is never re-offered for
    // reassignment from the detail page).
    !hasActiveDelivery(o.delivery_status);
  // The partner chosen in the assign form (fee nudge below needs its
  // base_fee — seed partners carry none until an admin sets one).
  const selectedPartner = (partnersQ.data || []).find((p) => String(p.id) === partnerId);
  // Audit v6 P1-10: a partner with no base fee must not be assigned with
  // an empty fee and no nudge — the fee would stay null forever.
  const feeRequired =
    assignMode === "courier" && !!selectedPartner && selectedPartner.base_fee == null && deliveryFee.trim() === "";
  // Effective delivery status: the backend defaults to "not_assigned", but
  // older rows may carry null — a partner/transporter on the order means it
  // was assigned even if the status field is empty.
  const deliveryStatus =
    o.delivery_status ?? (o.delivery_partner || o.transporter ? "assigned" : "not_assigned");
  const stepIndex = Math.max(0, (DELIVERY_STEPS as readonly string[]).indexOf(deliveryStatus));
  // Full partner record (coverage / COD / per-kg fee) — the order only
  // carries id, name, slug and website.
  const partnerDetails = (partnersQ.data ?? []).find((p) => p.id === o.delivery_partner?.id);
  // The order's other party (nested buyer/farmer objects from GET /orders/{id}).
  const otherParty =
    user?.role === "farmer" ? o.buyer : user?.role === "buyer" ? o.farmer : undefined;

  return (
    <div className="mx-auto max-w-2xl">
      <Link to="/orders" className="mb-4 inline-flex items-center gap-2 text-sm font-bold text-ghorange hover:underline">
        <ArrowLeft className="h-4 w-4" /> {t("back")}
      </Link>
      <Card className="p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-extrabold text-forest dark:text-paper">
              {t("orderId")} #{o.id}
            </h1>
            <p className="mt-1 text-sm text-muted dark:text-nightmuted">
              {displayName(o.product_name, lang)} · {o.created_at ? fmtDateTime(o.created_at) : ""}
            </p>
          </div>
          <StatusBadge status={o.status} label={t(o.status)} />
        </div>
        <dl className="mt-5 grid grid-cols-2 gap-3 text-sm">
          <div className="rounded-2xl bg-cream px-4 py-3 dark:bg-white/10">
            <dt className="text-xs text-muted dark:text-nightmuted">{t("quantityLabel")}</dt>
            <dd className="font-bold">
              {fmtNum(o.quantity)} {unitLabel(o.unit, lang)}
            </dd>
          </div>
          <div className="rounded-2xl bg-cream px-4 py-3 dark:bg-white/10">
            <dt className="text-xs text-muted dark:text-nightmuted">{t("pricePerUnit")}</dt>
            <dd className="font-bold">৳{fmtNum(o.unit_price)}</dd>
          </div>
          {/* v7.21 (live proof, 5 Dec): this tile showed the items-only
              total (৳৩৮) while the buyer had agreed ৳১০৮ at checkout
              (items + delivery fee) — the payable total is items plus
              the recorded delivery fee. The items subtotal is broken
              out in the delivery section below. */}
          <div className="rounded-2xl bg-cream px-4 py-3 dark:bg-white/10">
            <dt className="text-xs text-muted dark:text-nightmuted">{t("totalAmount")}</dt>
            <dd className="font-display text-lg font-extrabold text-ghorange">৳{fmtNum(o.total_amount + (o.delivery_fee ?? 0))}</dd>
          </div>
          <div className="rounded-2xl bg-cream px-4 py-3 dark:bg-white/10">
            <dt className="text-xs text-muted dark:text-nightmuted">{t("deliveryStatus")}</dt>
            <dd className="font-bold">{t(`dlv_status_${deliveryStatus}`)}</dd>
          </div>
          {o.buyer?.name && (
            <div className="rounded-2xl bg-cream px-4 py-3 dark:bg-white/10">
              <dt className="text-xs text-muted dark:text-nightmuted">{t("buyerName")}</dt>
              <dd className="font-bold">{displayUserName(o.buyer.name, "buyer", t)}</dd>
            </div>
          )}
          {o.farmer?.name && (
            <div className="rounded-2xl bg-cream px-4 py-3 dark:bg-white/10">
              <dt className="text-xs text-muted dark:text-nightmuted">{t("farmerLabel")}</dt>
              <dd className="font-bold">{displayUserName(o.farmer.name, "farmer", t)}</dd>
            </div>
          )}
          {o.transporter?.name && (
            <div className="rounded-2xl bg-cream px-4 py-3 dark:bg-white/10">
              <dt className="text-xs text-muted dark:text-nightmuted">{t("transporterLabel")}</dt>
              {/* v7.24: the stored name "Transporter" rendered raw here
                  (and in the Delivery section below) — the v7.23 fix only
                  covered the assign dropdown. Role-word names render as
                  the Bangla role label; real names pass through. */}
              <dd className="font-bold">{displayUserName(o.transporter.name, "transporter", t)}</dd>
            </div>
          )}
        </dl>
        {o.delivery_address && (
          <p className="mt-4 text-sm">
            {t("deliveryAddress")}:{" "}<b>{o.delivery_address}</b>
          </p>
        )}
        {/* N1 (SQA, 4 Dec): track lookup needs the checkout phone, and
            buyers could not find it anywhere — show it on their own order
            (the parties to this order already see each other's names). */}
        {o.phone && (
          <p className="mt-2 text-sm">
            {t("phone")}:{" "}<b>{o.phone}</b>
          </p>
        )}
        {o.product_id && (
          <Link to={`/marketplace/${o.product_id}`} className="mt-4 block text-sm font-bold text-ghorange hover:underline">
            {t("viewProduct")} →
          </Link>
        )}

        {/* Delivery tracking — visible to every party on the order. The
            tracking id links only to the partner's real website; no tracking
            URL is ever constructed. The breakdown below is the amount the
            buyer agreed at checkout: items + the recorded delivery fee. */}
        <section aria-label={t("dlv_deliverySection")} className="mt-6 border-t border-line pt-5">
          <h2 className="flex items-center gap-2 font-display font-bold text-forest dark:text-paper">
            <Truck className="h-5 w-5 text-leaf" /> {t("dlv_deliverySection")}
          </h2>
          <div className="mt-4 flex items-start" role="list" aria-label={t("deliveryStatus")}>
            {DELIVERY_STEPS.map((step, i) => {
              const StepIcon = DELIVERY_STEP_ICONS[i];
              const done = i < stepIndex;
              const current = i === stepIndex;
              return (
                <Fragment key={step}>
                  {i > 0 && (
                    <div aria-hidden className={`mt-3.5 h-0.5 min-w-3 flex-1 ${i <= stepIndex ? "bg-leaf" : "bg-line"}`} />
                  )}
                  <div
                    role="listitem"
                    aria-current={current ? "step" : undefined}
                    className="flex w-14 shrink-0 flex-col items-center text-center sm:w-24"
                  >
                    <span
                      className={`grid h-7 w-7 place-items-center rounded-full ${
                        done || current
                          ? "bg-leaf text-white"
                          : "border border-line bg-cream text-muted dark:border-nightline dark:bg-nightcard dark:text-nightmuted"
                      }`}
                    >
                      {done ? <Check className="h-4 w-4" /> : <StepIcon className="h-4 w-4" />}
                    </span>
                    {/* v7.20 (SQA, 5 Dec): the current step was dark-green
                        text-forest with no dark variant — nearly illegible
                        on the dark background ("পথে আছে"). Current step
                        is orange in dark mode (same as /track); the other
                        steps get the muted dark token. */}
                    <span className={`mt-1.5 whitespace-nowrap text-[10px] leading-tight sm:text-xs ${current ? "font-bold text-forest dark:text-ghorange" : "text-muted dark:text-nightmuted"}`}>
                      {step === "not_assigned" ? t("tr_stepPlaced") : t(`dlv_status_${step}`)}
                    </span>
                  </div>
                </Fragment>
              );
            })}
          </div>
          <dl className="mt-5 space-y-2 text-sm">
            {o.delivery_partner ? (
              <>
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-muted dark:text-nightmuted">{t("deliveryPartnerLabel")}</dt>
                  <dd className="text-right font-bold">{o.delivery_partner.name}</dd>
                </div>
                {o.delivery_partner.website && (
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-muted dark:text-nightmuted">{t("partnerWebsite")}</dt>
                    <dd className="text-right">
                      <a
                        href={o.delivery_partner.website}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-bold text-ghorange hover:underline"
                      >
                        {t("dlv_visitWebsite")}
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </dd>
                  </div>
                )}
                {o.tracking_id && (
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-muted dark:text-nightmuted">{t("trackingId")}</dt>
                    <dd className="text-right font-bold">
                      {o.delivery_partner.website ? (
                        <a href={o.delivery_partner.website} target="_blank" rel="noreferrer" className="text-ghorange hover:underline">
                          {o.tracking_id}
                        </a>
                      ) : (
                        o.tracking_id
                      )}
                    </dd>
                  </div>
                )}
                {partnerDetails?.coverage && (
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-muted dark:text-nightmuted">{t("partnerCoverage")}</dt>
                    <dd className="text-right font-bold">{partnerDetails.coverage}</dd>
                  </div>
                )}
                {partnerDetails && (
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-muted dark:text-nightmuted">{t("dlv_cod")}</dt>
                    <dd className="text-right font-bold">
                      {partnerDetails.cod_supported
                        ? `${t("dlv_codAvailable")}${partnerDetails.cod_fee != null ? ` · ৳${fmtNum(partnerDetails.cod_fee)}` : ""}`
                        : t("dlv_codUnavailable")}
                    </dd>
                  </div>
                )}
                {partnerDetails?.per_kg_fee != null && (
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-muted dark:text-nightmuted">{t("perKgFee")}</dt>
                    <dd className="text-right font-bold">৳{fmtNum(partnerDetails.per_kg_fee)}</dd>
                  </div>
                )}
              </>
            ) : o.transporter ? (
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-muted dark:text-nightmuted">{t("transporterLabel")}</dt>
                <dd className="text-right font-bold">{displayUserName(o.transporter.name, "transporter", t)}</dd>
              </div>
            ) : (
              <p className="text-sm text-muted dark:text-nightmuted">{t("dlv_noPartner")}</p>
            )}
            {/* v7.21 (live proof, 5 Dec): the old "estimated total" row
                said the fee was NOT added to the order total — but the
                buyer agreed items + fee at checkout (৳৩৮ + ৳৭০ = ৳১০৮).
                The breakdown is now explicit: items, fee, and the
                payable grand total. No fee recorded (e.g. an accepted
                offer, or an old order) still shows the items total and
                "fee not set". */}
            <div className="flex items-baseline justify-between gap-3 border-t border-line pt-2">
              <dt className="text-muted dark:text-nightmuted">{t("itemsTotal")}</dt>
              <dd className="text-right font-bold">৳{fmtNum(o.total_amount)}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-muted dark:text-nightmuted">{t("deliveryFee")}</dt>
              <dd className="text-right font-bold">
                {o.delivery_fee != null ? `৳${fmtNum(o.delivery_fee)}` : t("dlv_feeNotSet")}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="font-bold">{t("totalAmount")}</dt>
              <dd className="font-display text-lg font-extrabold text-ghorange">৳{fmtNum(o.total_amount + (o.delivery_fee ?? 0))}</dd>
            </div>
          </dl>
          {o.tracking_id && o.delivery_partner?.website && (
            <p className="mt-2 text-xs text-muted dark:text-nightmuted">{t("dlv_trackingHint")}</p>
          )}
          {/* v7.12: admin-only manual status advance — only the valid next
              step(s) for the current delivery status are offered. The
              transporter advances from their own Deliveries page; the
              buyer sees each step on /track. */}
          {user?.role === "admin" && (NEXT_STATUS[deliveryStatus] || []).length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {(NEXT_STATUS[deliveryStatus] || []).map((n) => (
                <Button
                  key={n.status}
                  size="sm"
                  variant={n.status === "delivered" ? "primary" : "secondary"}
                  loading={deliveryMutation.isPending}
                  onClick={() => deliveryMutation.mutate(n.status)}
                >
                  {t(n.labelKey)}
                </Button>
              ))}
            </div>
          )}
        </section>

        <div className="mt-6 flex flex-wrap gap-2">
          {user?.role === "farmer" && o.status === "pending" && (
            <>
              <Button loading={statusMutation.isPending} onClick={() => statusMutation.mutate("accepted")}>
                {t("accept")}
              </Button>
              <Button variant="secondary" loading={statusMutation.isPending} onClick={() => statusMutation.mutate("rejected")}>
                {t("reject")}
              </Button>
            </>
          )}
          {/* ND-5: same gating as Orders.tsx — no "সম্পন্ন" while a
              delivery is active; the order completes on delivery. */}
          {user?.role === "farmer" && o.status === "accepted" && !hasActiveDelivery(o.delivery_status) && (
            <Button loading={statusMutation.isPending} onClick={() => statusMutation.mutate("completed")}>
              {t("complete")}
            </Button>
          )}
          {user?.role === "buyer" && o.status === "pending" && (
            <Button variant="secondary" loading={statusMutation.isPending} onClick={() => statusMutation.mutate("cancelled")}>
              {t("cancel")}
            </Button>
          )}
          {otherParty && (
            <MessageButton
              otherUserId={otherParty.id}
              listingId={o.product_id}
              offerId={o.offer_id}
              label={t(user?.role === "farmer" ? "messageBuyer" : "messageFarmer")}
            />
          )}
          {/* v7.21: the buyer/farmer messages the transporter assigned to
              this order, about this order. */}
          {(user?.role === "buyer" || user?.role === "farmer") && o.transporter && (
            <MessageButton
              otherUserId={o.transporter.id}
              orderId={o.id}
              label={t("messageTransporter")}
            />
          )}
        </div>

        {canAssign && (
          <div className="mt-6 border-t border-line pt-5">
            <h2 className="flex items-center gap-2 font-display font-bold text-forest dark:text-paper">
              <Truck className="h-5 w-5 text-leaf" /> {t("assignDelivery")}
            </h2>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                size="sm"
                variant={assignMode === "transporter" ? undefined : "secondary"}
                onClick={() => setAssignMode("transporter")}
              >
                {t("ownTransporter")}
              </Button>
              <Button
                size="sm"
                variant={assignMode === "courier" ? undefined : "secondary"}
                onClick={() => setAssignMode("courier")}
              >
                {t("courierPartner")}
              </Button>
            </div>
            {assignMode === "transporter" ? (
              transportersQ.isLoading ? (
                <Spinner />
              ) : transporters.length === 0 ? (
                <p className="mt-3 text-sm text-muted dark:text-nightmuted">{t("noTransporters")}</p>
              ) : (
                <div className="mt-3 flex flex-wrap items-end gap-3">
                  <div className="min-w-[220px] flex-1">
                    <Field label={t("selectTransporter")}>
                      <Select value={transporterId} onChange={(e) => setTransporterId(e.target.value)}>
                        <option value="">{t("selectTransporter")}</option>
                        {transporters.map((u) => (
                          <option key={u.id} value={u.id}>
                            {/* v7.23: role-word stored name ("Transporter")
                                -> Bangla role label, not Latin; district
                                through the dictionary too (was raw "Dhaka"). */}
                            {displayUserName(u.name, "transporter", t)}
                            {u.district ? ` — ${districtName(u.district, lang)}` : ""}
                            {u.business_name ? ` (${u.business_name})` : ""}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  </div>
                  <Button loading={assignMutation.isPending} disabled={!transporterId} onClick={() => assignMutation.mutate()}>
                    {t("assignTransporter")}
                  </Button>
                </div>
              )
            ) : partnersQ.isLoading ? (
              <Spinner />
            ) : (partnersQ.data || []).length === 0 ? (
              <p className="mt-3 text-sm text-muted dark:text-nightmuted">{t("noActivePartners")}</p>
            ) : (
              <div className="mt-3 space-y-3">
                <Field label={t("selectPartner")}>
                  <Select
                    value={partnerId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setPartnerId(id);
                      const p = (partnersQ.data || []).find((x) => String(x.id) === id);
                      if (p?.base_fee != null) setDeliveryFee(String(p.base_fee));
                    }}
                  >
                    <option value="">{t("selectPartner")}</option>
                    {(partnersQ.data || []).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                        {p.coverage ? ` — ${p.coverage}` : ""}
                      </option>
                    ))}
                  </Select>
                </Field>
                <div className="flex flex-wrap items-end gap-3">
                  <div className="min-w-[160px] flex-1">
                    <Field label={t("deliveryFee")}>
                      <Input
                        type="number"
                        min="0"
                        step="any"
                        value={deliveryFee}
                        onChange={(e) => setDeliveryFee(e.target.value)}
                        aria-invalid={feeRequired}
                        aria-describedby={feeRequired ? "assign-fee-warning" : undefined}
                      />
                    </Field>
                  </div>
                  <div className="min-w-[200px] flex-1">
                    <Field label={t("trackingIdOptional")}>
                      <Input value={trackingId} onChange={(e) => setTrackingId(e.target.value)} />
                    </Field>
                  </div>
                  <Button loading={assignMutation.isPending} disabled={!partnerId || feeRequired} onClick={() => assignMutation.mutate()}>
                    {t("courierPartner")}
                  </Button>
                </div>
                {feeRequired && (
                  <p id="assign-fee-warning" role="alert" className="rounded-2xl bg-sand px-4 py-3 text-sm font-semibold text-ink dark:bg-white/10 dark:text-paper">
                    {t("deliveryFeeMissing")}
                    {user?.role === "admin" && (
                      <>
                        {" — "}
                        <Link to="/admin/delivery-partners" className="text-ghorange hover:underline">
                          {t("deliveryFeeSetInAdmin")}
                        </Link>
                      </>
                    )}
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
