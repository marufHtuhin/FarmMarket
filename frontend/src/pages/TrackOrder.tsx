import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Circle, ExternalLink, PackageSearch, SearchX } from "lucide-react";
import { ordersApi, type Order, type TrackedOrder } from "../services/api";
import { useLang } from "../i18n/LanguageContext";
import { useAuth } from "../contexts/AuthContext";
import { displayName } from "../utils/crops";
import { apiErrorMessage, unitLabel } from "../utils/format";
import { Button, Card, EmptyState, LinkButton, PageHeader, Spinner } from "../components/ui/core";
import { StatusBadge } from "../components/ui/misc";
import { Field, Input } from "../components/ui/fields";
import { isValidPhone, normalizePhone } from "../components/cart/CartDrawer";

/** Delivery state machine (backend/app/routers/deliveries.py):
 *  not_assigned -> assigned -> picked_up -> in_transit -> delivered. */
const DELIVERY_STEPS = ["not_assigned", "assigned", "picked_up", "in_transit", "delivered"] as const;

/** Five-step delivery timeline for one order: completed steps get a
 *  filled orange check, the current step is highlighted, the rest are
 *  plain. Courier name + tracking link show only when the order has them. */
function TrackResult({ order }: { order: TrackedOrder }) {
  const { t, fmtNum, lang } = useLang();
  const stepIndex = DELIVERY_STEPS.indexOf((order.delivery_status || "not_assigned") as (typeof DELIVERY_STEPS)[number]);
  const current = stepIndex < 0 ? 0 : stepIndex;
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-bold text-muted dark:text-nightmuted">
            {t("tr_orderId")} #{fmtNum(order.id, 0)}
          </p>
          <h2 className="mt-1 font-display text-xl font-extrabold text-ink dark:text-paper">{displayName(order.product_name, lang)}</h2>
          <p className="mt-1 text-sm font-semibold text-muted dark:text-nightmuted">
            {fmtNum(order.quantity, 0)} {unitLabel(order.unit, lang)} · ৳{fmtNum(order.unit_price)}/{unitLabel(order.unit, lang)}
          </p>
        </div>
        <StatusBadge status={order.status} label={t(order.status)} />
      </div>

      <ol className="mt-6 space-y-0">
        {DELIVERY_STEPS.map((step, i) => {
          const done = i < current;
          const isCurrent = i === current;
          return (
            <li key={step} className="relative flex gap-3 pb-5 last:pb-0">
              {i < DELIVERY_STEPS.length - 1 && (
                <span aria-hidden className={`absolute left-[11px] top-6 h-full w-0.5 ${done ? "bg-ghorange" : "bg-line dark:bg-nightline"}`} />
              )}
              <span
                className={`relative z-10 grid h-6 w-6 shrink-0 place-items-center rounded-full ${
                  done || isCurrent ? "bg-ghorange text-white" : "border-2 border-line bg-white text-muted dark:border-nightline dark:bg-nightcard"
                }`}
              >
                {done ? <CheckCircle2 className="h-4 w-4" /> : <Circle className="h-3 w-3" />}
              </span>
              <span className={`pt-0.5 text-sm font-bold ${isCurrent ? "text-ghorange" : "text-ink dark:text-paper"}`}>
                {step === "not_assigned" ? t("tr_stepPlaced") : t(`dlv_status_${step}`)}
              </span>
            </li>
          );
        })}
      </ol>

      <div className="mt-6 space-y-1 rounded-2xl bg-cream px-4 py-3 text-sm font-bold dark:bg-white/10 dark:text-paper">
        <p className="flex justify-between gap-2">
          <span>{t("cartSubtotal")}</span>
          <span>৳{fmtNum(order.total_amount)}</span>
        </p>
        <p className="flex justify-between gap-2">
          <span>{t("tr_deliveryFee")}</span>
          <span>{order.delivery_fee == null ? "—" : `৳${fmtNum(order.delivery_fee, 0)}`}</span>
        </p>
        <p className="flex justify-between gap-2 border-t border-line pt-2 text-base font-extrabold dark:border-nightline">
          <span>{t("co_total")}</span>
          <span>৳{fmtNum(order.total_amount + (order.delivery_fee ?? 0))}</span>
        </p>
      </div>

      {order.delivery_partner && (
        <p className="mt-4 text-sm">
          <span className="font-bold text-muted dark:text-nightmuted">{t("tr_courier")}:{" "}</span>
          <b className="text-ink dark:text-paper">{order.delivery_partner.name}</b>
          {order.tracking_id && (
            <>
              {" · "}
              {order.delivery_partner.website ? (
                <a
                  href={order.delivery_partner.website}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-bold text-ghorange hover:underline"
                >
                  {t("tr_trackingLink")} ({order.tracking_id}) <ExternalLink className="h-3.5 w-3.5" />
                </a>
              ) : (
                <span className="font-bold text-ink dark:text-paper">
                  {t("tr_trackingLink")}: {order.tracking_id}
                </span>
              )}
            </>
          )}
        </p>
      )}
    </Card>
  );
}

function MyOrdersList({ orders }: { orders: Order[] }) {
  const { t, fmtNum, lang } = useLang();
  if (orders.length === 0) return null;
  return (
    <div className="space-y-3">
      {orders.map((o) => (
        <Card key={o.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="min-w-0">
            <p className="text-sm font-bold text-muted dark:text-nightmuted">
              {t("tr_orderId")} #{fmtNum(o.id, 0)}
            </p>
            <p className="truncate font-display font-extrabold text-ink dark:text-paper">{displayName(o.product_name, lang)}</p>
            <p className="text-sm font-semibold text-muted dark:text-nightmuted">
              {fmtNum(o.quantity, 0)} {unitLabel(o.unit, lang)} · {t(`dlv_status_${o.delivery_status ?? "not_assigned"}`)}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <StatusBadge status={o.status} label={t(o.status)} />
            <LinkButton to={`/orders/${o.id}`} size="sm" variant="secondary">
              {t("tr_viewOrder")}
            </LinkButton>
          </div>
        </Card>
      ))}
    </div>
  );
}

/** Public Track Order page: guests look an order up by order ID + the
 *  mobile number given at checkout; a wrong combination returns the same
 *  generic "not found" as a wrong ID (no enumeration). Logged-in users
 *  see their own orders on top, with links to the full detail page. */
export function TrackOrderPage() {
  const { t } = useLang();
  const { user } = useAuth();
  const [orderId, setOrderId] = useState("");
  const [phone, setPhone] = useState("");
  const [phoneTouched, setPhoneTouched] = useState(false);
  const [result, setResult] = useState<TrackedOrder | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [looking, setLooking] = useState(false);
  const [lookupError, setLookupError] = useState("");

  const mineQ = useQuery({
    queryKey: ["orders", "mine"],
    queryFn: () => ordersApi.listMine(),
    enabled: !!user,
    retry: false,
  });

  const phoneValid = isValidPhone(phone);
  const idValid = /^\d+$/.test(orderId.trim());

  // N1 (SQA, 4 Dec): the lookup needs the phone given at checkout, and
  // buyers could not find it anywhere — prefill it from their profile so
  // a logged-in buyer never has to remember or retype it.
  // v7.22 (SQA, 5 Dec): prefill ONLY for buyers. The checkout phone
  // belongs to the buyer — prefilling a farmer/transporter/admin's own
  // number made their first lookup fail with "not found" (the backend
  // now skips the phone match for any signed-in party, so their field
  // starts empty instead of wrong).
  useEffect(() => {
    if (user?.role === "buyer" && user?.phone && !phone) setPhone(user.phone);
  }, [user?.role, user?.phone]); // eslint-disable-line react-hooks/exhaustive-deps

  const lookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setPhoneTouched(true);
    // v7.22: a signed-in party to the order (buyer, farmer, assigned
    // transporter, admin) needs no phone at all — the backend skips the
    // match for them. Guests still need id + the checkout phone.
    if (!idValid || (!user && !phoneValid)) return;
    setLooking(true);
    setNotFound(false);
    setResult(null);
    setLookupError("");
    try {
      const res = await ordersApi.track(Number(orderId.trim()), normalizePhone(phone));
      setResult(res);
    } catch (err) {
      const status = (err as { response?: { status?: number } }).response?.status;
      if (status === 404) setNotFound(true);
      else setLookupError(apiErrorMessage(err, t));
    } finally {
      setLooking(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t("tr_title")} sub={t("tr_sub")} />

      {user && (
        <section className="mb-8">
          <h2 className="mb-3 font-display text-xl font-extrabold text-ink dark:text-paper">{t("tr_myOrders")}</h2>
          {mineQ.isLoading ? (
            <Spinner label={t("loading")} />
          ) : mineQ.isError ? (
            <p className="text-sm text-muted dark:text-nightmuted">{apiErrorMessage(mineQ.error, t)}</p>
          ) : (mineQ.data || []).length === 0 ? (
            <p className="text-sm text-muted dark:text-nightmuted">{t("tr_myOrdersHint")}</p>
          ) : (
            <MyOrdersList orders={mineQ.data || []} />
          )}
        </section>
      )}

      <section>
        <form onSubmit={lookup} className="space-y-4 rounded-3xl border border-line bg-white p-5 shadow-card dark:border-nightline dark:bg-nightcard dark:shadow-none">
          <Field label={t("tr_orderId")}>
            <Input
              type="text"
              inputMode="numeric"
              value={orderId}
              onChange={(e) => setOrderId(e.target.value)}
              placeholder={t("tr_orderIdHint")}
              aria-invalid={orderId !== "" && !idValid}
            />
          </Field>
          <Field label={t("tr_phone")}>
            <Input
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              onBlur={() => setPhoneTouched(true)}
              placeholder={t("tr_phoneHint")}
              aria-invalid={phoneTouched && phone !== "" && !phoneValid}
              aria-describedby={phoneTouched && phone !== "" && !phoneValid ? "track-phone-error" : undefined}
            />
          </Field>
          {phoneTouched && phone !== "" && !phoneValid && (
            <p id="track-phone-error" role="alert" className="-mt-2 text-sm font-semibold text-red-700 dark:text-red-300">
              {t("co_phoneInvalid")}
            </p>
          )}
          <Button type="submit" size="lg" className="w-full" loading={looking} disabled={!idValid || (!user && !phoneValid)}>
            <PackageSearch className="h-4 w-4" /> {t("tr_lookup")}
          </Button>
          {!user && <p className="text-center text-xs font-semibold text-muted dark:text-nightmuted">{t("tr_guestHint")}</p>}
          {user && <p className="text-center text-xs font-semibold text-muted dark:text-nightmuted">{t("tr_partyHint")}</p>}
        </form>

        <div className="mt-6">
          {lookupError && <EmptyState icon={<SearchX className="h-10 w-10 text-muted" />} title={lookupError} />}
          {notFound && (
            <EmptyState
              icon={<SearchX className="h-10 w-10 text-muted" />}
              title={t("tr_notFound")}
              hint={t("tr_notFoundHint")}
            />
          )}
          {result && <TrackResult order={result} />}
        </div>
      </section>
    </div>
  );
}
