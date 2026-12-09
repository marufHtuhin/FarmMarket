import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { Link, Navigate } from "react-router-dom";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Banknote, Car, Check, ClipboardList, Package, Pencil, PlusCircle, ShoppingBasket, Store, TrendingDown, TrendingUp, Truck, X } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../i18n/LanguageContext";
import { useToast } from "../contexts/ToastContext";
import {
  dashboardApi,
  demandsApi,
  deliveriesApi,
  ordersApi,
  pricesApi,
  productsApi,
  vehiclesApi,
  type DashboardData,
  type LatestPrice,
  type Order,
  type Product,
  type ProductIn,
} from "../services/api";
import { apiErrorMessage, unitLabel } from "../utils/format";
import { displayName, districtName } from "../utils/crops";
import { displayUserName } from "../utils/roles";
import { cropLabel, hubLabel } from "../utils/priceLabels";
import { Button, LinkButton, Card, EmptyState, PageHeader, Spinner } from "../components/ui/core";
import { ProductCard } from "../components/ProductCard";
import { Modal, StatusBadge, StatCard } from "../components/ui/misc";
import { Field, Input, Select, Textarea } from "../components/ui/fields";
import { ProductCardSkeleton, Skeleton } from "../components/ui/Skeleton";
import { PriceLabelBadge } from "../components/PriceBadge";

/**
 * Buyer + farmer dashboards. New user-visible strings use dash_* keys.
 */

// The backend returns `delivered_orders` on the buyer dashboard payload.
type BuyerDash = DashboardData;

const norm = (s: string | null | undefined) => (s || "").trim().toLowerCase();

const hubMatchesDistrict = (hub: string, district: string) => {
  const h = norm(hub);
  const d = norm(district);
  if (!h || !d) return false;
  if (h === d) return true;
  const alias = (v: string) => (v === "chittagong" ? "chattogram" : v);
  return alias(h) === alias(d);
};

const KNOWN_DELIVERY = new Set(["not_assigned", "assigned", "picked_up", "in_transit", "delivered"]);

function deliveryLabelKey(status: string | null | undefined): string {
  switch (status) {
    case "delivered":
      return "dash_delivered";
    case "in_transit":
      return "dash_inTransit";
    case "picked_up":
      return "dash_pickedUp";
    case "assigned":
      return "dash_assigned";
    default:
      return "dash_awaitingAssignment";
  }
}

function deliveryCounts(orders: Order[]) {
  return {
    assigned: orders.filter((o) => o.delivery_status === "assigned").length,
    inTransit: orders.filter((o) => o.delivery_status === "picked_up" || o.delivery_status === "in_transit").length,
    delivered: orders.filter((o) => o.delivery_status === "delivered").length,
  };
}

function StatSkeleton() {
  return (
    <div className="rounded-2xl bg-cream p-4 dark:bg-nightcard sm:p-5">
      <Skeleton className="h-4 w-24" />
      <Skeleton className="mt-2 h-8 w-16" />
    </div>
  );
}

function DeliverySummary({ orders, loading }: { orders: Order[]; loading: boolean }) {
  const { t, fmtNum, lang } = useLang();
  const c = deliveryCounts(orders);
  const cells: Array<{ value: number; label: string }> = [
    { value: c.assigned, label: t("dash_assigned") },
    { value: c.inTransit, label: t("dash_inTransit") },
    { value: c.delivered, label: t("dash_delivered") },
  ];
  return (
    <Card className="mt-6 p-5">
      <h2 className="flex items-center gap-2 font-display text-lg font-extrabold text-forest dark:text-cream">
        <Truck className="h-5 w-5 text-leaf" /> {t("dash_deliverySummary")}
      </h2>
      {loading ? (
        <Skeleton className="mt-4 h-12 w-full" />
      ) : (
        <div className="mt-4 grid grid-cols-3 gap-3 text-center">
          {cells.map((cell) => (
            <div key={cell.label} className="rounded-2xl bg-mint px-2 py-3 dark:bg-white/5">
              <b className="block font-display text-2xl font-extrabold text-forest dark:text-cream">{fmtNum(cell.value, 0)}</b>
              <span className="text-xs font-semibold text-muted dark:text-nightmuted">{cell.label}</span>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

function OrderRow({ o, actions }: { o: Order; actions?: ReactNode }) {
  const { t, fmtNum, lang } = useLang();
  const delivery = o.delivery_status || "not_assigned";
  return (
    <li className="py-3 text-sm">
      <div className="flex items-center justify-between gap-3">
        <Link to={`/orders/${o.id}`} className="min-w-0 truncate font-bold hover:text-ghorange">
          #{o.id} · {displayName(o.product_name, lang)}
        </Link>
        <span className="flex shrink-0 items-center gap-2">
          {/* v7.21 (live proof, 5 Dec): the payable total is items +
              the recorded delivery fee — the same amount the order
              detail and orders list show. */}
          <b>৳{fmtNum(o.total_amount + (o.delivery_fee ?? 0))}</b>
          <StatusBadge status={o.status} label={t(o.status)} />
        </span>
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted dark:text-nightmuted">
        <span>
          {fmtNum(o.quantity)} {unitLabel(o.unit, lang)}
        </span>
        <StatusBadge status={delivery} label={KNOWN_DELIVERY.has(delivery) ? t(deliveryLabelKey(delivery)) : delivery.replace(/_/g, " ")} />
        {o.delivery_partner && <span>{o.delivery_partner.name}</span>}
        {o.tracking_id && (
          <span>
            {t("dash_tracking")}: {o.tracking_id}
          </span>
        )}
        {o.delivery_fee != null && (
          <span>
            {t("dash_deliveryFee")}: ৳{fmtNum(o.delivery_fee)}
          </span>
        )}
      </div>
      {actions && <div className="mt-2 flex gap-2">{actions}</div>}
    </li>
  );
}

/** Latest price point vs ~7 days earlier, from a history series (oldest first). */
function weekDelta(points: LatestPrice[]): { pct: number } | null {
  const sorted = [...points]
    .filter((p) => p.observed_on)
    .sort((a, b) => (a.observed_on || "").localeCompare(b.observed_on || ""));
  if (sorted.length < 2) return null;
  const last = sorted[sorted.length - 1];
  const lastMs = new Date(last.observed_on as string).getTime();
  if (Number.isNaN(lastMs) || !last.price) return null;
  const cutoff = lastMs - 7 * 24 * 60 * 60 * 1000;
  let base = sorted[0];
  for (const p of sorted) {
    const ms = new Date(p.observed_on as string).getTime();
    if (ms <= cutoff) base = p;
    else break;
  }
  const baseMs = new Date(base.observed_on as string).getTime();
  if (lastMs - baseMs < 5 * 24 * 60 * 60 * 1000 || !base.price) return null;
  return { pct: ((last.price - base.price) / base.price) * 100 };
}

function DemandModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, lang } = useLang();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [form, setForm] = useState({
    product_name: "",
    required_quantity: 1,
    unit: "kg",
    target_price: 0,
    district: "",
    required_date: "",
    notes: "",
  });
  const mutation = useMutation({
    mutationFn: () =>
      demandsApi.create({
        ...form,
        required_date: form.required_date || null,
      }),
    onSuccess: () => {
      toast(t("demandPublishedMsg"), "success");
      qc.invalidateQueries({ queryKey: ["demands"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      onClose();
    },
    onError: (e) => toast(apiErrorMessage(e, t), "error"),
  });
  const set = (k: string, v: string | number) => setForm((f) => ({ ...f, [k]: v }));
  const valid = form.product_name.trim() && form.required_quantity > 0 && form.target_price > 0 && form.district.trim();
  return (
    <Modal open={open} onClose={onClose} title={t("postDemand")}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) mutation.mutate();
        }}
      >
        <Field label={t("productName")} required>
          <Input value={form.product_name} onChange={(e) => set("product_name", e.target.value)} required />
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label={t("quantity")} required>
            <Input type="number" min={0.1} step={0.1} value={form.required_quantity} onChange={(e) => set("required_quantity", Number(e.target.value))} required />
          </Field>
          <Field label={t("unit")} required>
            <Select value={form.unit} onChange={(e) => set("unit", e.target.value)}>
              <option value="kg">{unitLabel("kg", lang)}</option>
              <option value="quintal">{unitLabel("quintal", lang)}</option>
              <option value="ton">{unitLabel("ton", lang)}</option>
              <option value="piece">{unitLabel("piece", lang)}</option>
            </Select>
          </Field>
          <Field label={t("maxPrice")} required>
            <Input type="number" min={0.01} step={0.01} value={form.target_price} onChange={(e) => set("target_price", Number(e.target.value))} required />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("district")} required>
            <Input value={form.district} onChange={(e) => set("district", e.target.value)} required />
          </Field>
          <Field label={t("harvestDate")}>
            <Input type="date" value={form.required_date} onChange={(e) => set("required_date", e.target.value)} />
          </Field>
        </div>
        <Field label={t("notes")}>
          <Textarea rows={2} value={form.notes} onChange={(e) => set("notes", e.target.value)} />
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            {t("cancel")}
          </Button>
          <Button type="submit" loading={mutation.isPending} disabled={!valid}>
            {t("publishDemand")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function QuickEdit({ product }: { product: Product }) {
  const { t } = useLang();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [price, setPrice] = useState(product.price_per_unit);
  const [qty, setQty] = useState(product.quantity);
  const mutation = useMutation({
    mutationFn: () => {
      const data: ProductIn = {
        name: product.name,
        quantity: qty,
        unit: product.unit,
        price_per_unit: price,
        district: product.district,
        harvest_date: product.harvest_date ?? null,
        available_until: product.available_until ?? null,
        description: product.description,
        image_url: product.image_url,
        farm_id: product.farm?.id ?? null,
      };
      return productsApi.update(product.id, data);
    },
    onSuccess: () => {
      toast(t("dash_productUpdated"), "success");
      qc.invalidateQueries({ queryKey: ["products"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      setOpen(false);
    },
    onError: (e) => toast(apiErrorMessage(e, t), "error"),
  });
  if (!open) {
    return (
      <Button
        variant="secondary"
        size="sm"
        onClick={() => {
          setPrice(product.price_per_unit);
          setQty(product.quantity);
          setOpen(true);
        }}
      >
        <Pencil className="h-4 w-4" /> {t("dash_editPriceStock")}
      </Button>
    );
  }
  const valid = price > 0 && qty >= 0;
  return (
    <div className="rounded-2xl border border-line bg-white p-3 dark:border-nightline dark:bg-nightcard">
      <div className="grid grid-cols-2 gap-2">
        <Field label={t("dash_price")}>
          <Input type="number" min={0.01} step={0.01} value={price} onChange={(e) => setPrice(Number(e.target.value))} />
        </Field>
        <Field label={t("stock")}>
          <Input type="number" min={0} step={0.1} value={qty} onChange={(e) => setQty(Number(e.target.value))} />
        </Field>
      </div>
      <div className="mt-2 flex gap-2">
        <Button size="sm" loading={mutation.isPending} disabled={!valid} onClick={() => mutation.mutate()}>
          {t("save")}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
          {t("cancel")}
        </Button>
      </div>
    </div>
  );
}

function FarmerDashboard() {
  const { t, fmtNum, lang } = useLang();
  const { user } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const dashQ = useQuery({ queryKey: ["dashboard"], queryFn: dashboardApi.get });
  const ordersQ = useQuery({ queryKey: ["orders"], queryFn: ordersApi.listMine });
  const productsQ = useQuery({ queryKey: ["products"], queryFn: () => productsApi.list() });
  const latestQ = useQuery({ queryKey: ["prices-latest"], queryFn: () => pricesApi.latest(), retry: false });

  const d = dashQ.data;
  const orders = ordersQ.data || [];
  const myProducts = (productsQ.data || []).filter((p) => p.farmer_id === user?.id);
  const lowStock = myProducts.filter((p) => p.quantity > 0 && p.quantity <= 5);
  const pending = orders.filter((o) => o.status === "pending");
  const recent = orders.slice(0, 5);
  const statsLoading = dashQ.isLoading || ordersQ.isLoading;

  const statusMut = useMutation({
    mutationFn: (v: { id: number; status: string }) => ordersApi.setStatus(v.id, v.status),
    onSuccess: (_data, v) => {
      toast(t(v.status === "accepted" ? "dash_orderAccepted" : "dash_orderRejected"), "success");
      qc.invalidateQueries({ queryKey: ["orders"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (e) => toast(apiErrorMessage(e, t), "error"),
  });

  // Market price for a product: same crop in /prices/latest, preferring the
  // hub that matches the product's district. No match → no insight row
  // (never a fabricated price).
  const insights = useMemo(() => {
    const latest = latestQ.data?.prices || [];
    return myProducts.slice(0, 6).flatMap((p) => {
      const byCrop = latest.filter((lp) => norm(lp.crop) === norm(p.name));
      if (!byCrop.length) return [];
      const market = byCrop.find((lp) => hubMatchesDistrict(lp.hub, p.district)) || [...byCrop].sort((a, b) => (b.observed_on || "").localeCompare(a.observed_on || ""))[0];
      return [{ product: p, market }];
    });
  }, [myProducts, latestQ.data]);

  return (
    <div>
      <PageHeader title={`${t("welcomePrefix")}${displayUserName(user?.name, user?.role, t)}`} sub={t("dashboardFarmerSub")} action={
        // Farmer-dashboard follow-up (v7.15 notes): same Link-wrapped-
        // Button nesting as D12b — the link itself carries the
        // primary-button styling, so it looks identical with no nesting.
        <Link
          to="/listings/new"
          className="inline-flex items-center justify-center gap-2 rounded-full bg-ghorange px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:brightness-95"
        >
          <PlusCircle className="h-4 w-4" /> {t("addProduct")}
        </Link>
      } />
      {statsLoading ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          <StatSkeleton />
          <StatSkeleton />
          <StatSkeleton />
          <StatSkeleton />
          <StatSkeleton />
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          <StatCard label={t("products")} value={fmtNum(d?.total_products, 0)} count icon={<ShoppingBasket className="h-5 w-5" />} />
          <StatCard label={t("dash_pendingActions")} value={fmtNum(pending.length, 0)} count icon={<ClipboardList className="h-5 w-5" />} tint="bg-sand" />
          <StatCard label={t("activeOrders")} value={fmtNum(d?.active_orders, 0)} count icon={<Package className="h-5 w-5" />} tint="bg-mint" />
          <StatCard label={t("stock")} value={fmtNum(d?.available_quantity, 0)} icon={<TrendingUp className="h-5 w-5" />} tint="bg-sand" />
          {/* v7.20 (SQA, 5 Dec): the icon was a bare "৳" span sitting
              detached at the tile's top-right, away from the ৳-prefixed
              amount — it read as a stray currency symbol. Money tiles
              now use a Banknote glyph like every other tile's icon. */}
          <StatCard label={t("dash_earnings")} value={`৳${fmtNum(d?.total_sales)}`} icon={<Banknote className="h-5 w-5" />} tint="bg-mint" />
        </div>
      )}
      {pending.length > 0 && (
        <div className="mt-5 rounded-3xl border border-line bg-sand px-5 py-4 text-sm text-ink dark:border-nightline dark:bg-nightcard dark:text-cream">
          <p className="flex items-center gap-2 font-bold">
            <AlertTriangle className="h-4 w-4" /> {t("dash_pendingOrdersNote", { count: fmtNum(pending.length, 0) })}
          </p>
        </div>
      )}
      {lowStock.length > 0 && (
        <div className="mt-5 rounded-3xl border border-line bg-sand px-5 py-4 text-sm text-ink dark:border-nightline dark:bg-nightcard dark:text-cream">
          <p className="flex items-center gap-2 font-bold">
            <AlertTriangle className="h-4 w-4" /> {t("lowStockHint")}
          </p>
          <p className="mt-1">
            {lowStock.map((p) => `${p.name} (${fmtNum(p.quantity)} ${unitLabel(p.unit, lang)})`).join(" · ")}
          </p>
        </div>
      )}
      <DeliverySummary orders={orders} loading={ordersQ.isLoading} />
      {/* My products — same ["products"] cache as MyListings, no extra fetch.
          auto-fill grid: one product stretches to fill the row instead of
          leaving most of a fixed 4-column grid empty. */}
      <section className="mt-6">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-extrabold text-forest dark:text-cream">{t("myListings")}</h2>
          <Link to="/listings/mine" className="text-sm font-bold text-ghorange hover:underline">
            {t("viewAll")}
          </Link>
        </div>
        {productsQ.isLoading ? (
          <div className="mt-3 grid gap-5 [grid-template-columns:repeat(auto-fill,minmax(260px,1fr))]">
            <ProductCardSkeleton />
            <ProductCardSkeleton />
            <ProductCardSkeleton />
          </div>
        ) : myProducts.length === 0 ? (
          <Card className="mt-3 p-5">
            <p className="text-sm text-muted dark:text-nightmuted">{t("noListings")}</p>
            <LinkButton to="/listings/new" size="sm" className="mt-3">
              <PlusCircle className="h-4 w-4" /> {t("addProduct")}
            </LinkButton>
          </Card>
        ) : (
          <div className="mt-3 grid gap-5 [grid-template-columns:repeat(auto-fill,minmax(260px,1fr))]">
            {myProducts.slice(0, 6).map((p) => (
              <div key={p.id} className="flex flex-col gap-2">
                <ProductCard product={p} />
                <QuickEdit product={p} />
              </div>
            ))}
          </div>
        )}
      </section>
      {insights.length > 0 && (
        <Card className="mt-6 p-5">
          <h2 className="font-display text-lg font-extrabold text-forest dark:text-cream">{t("dash_priceInsight")}</h2>
          <ul className="mt-3 divide-y divide-line">
            {insights.map(({ product, market }) => {
              const pct = market.price ? ((product.price_per_unit - market.price) / market.price) * 100 : 0;
              const verdict = Math.abs(pct) < 0.5 ? t("dash_atMarket") : pct > 0 ? t("dash_aboveMarket") : t("dash_belowMarket");
              return (
                <li key={product.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3 text-sm">
                  <b className="min-w-0">{displayName(product.name, lang)}</b>
                  <span className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted dark:text-nightmuted">
                    <span>
                      {t("dash_myPrice")}:{" "}<b className="text-ink dark:text-cream">৳{fmtNum(product.price_per_unit)}</b>/{unitLabel(product.unit, lang)}
                    </span>
                    <span>
                      {t("dash_marketPrice")} ({hubLabel(t, market.hub, market.hub)}): <b className="text-ink dark:text-cream">৳{fmtNum(market.price)}</b>/{unitLabel(market.unit, lang)}
                    </span>
                    <span className={pct > 0.5 ? "font-bold text-red-700 dark:text-red-400" : "font-bold text-leaf"}>
                      {pct > 0 ? "+" : ""}
                      {fmtNum(pct, 1)}% · {verdict}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
      <Card className="mt-6 p-5">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-extrabold text-forest dark:text-cream">{t("recentOrders")}</h2>
          <Link to="/orders" className="text-sm font-bold text-ghorange hover:underline">
            {t("viewAll")}
          </Link>
        </div>
        {ordersQ.isLoading ? (
          <Spinner />
        ) : recent.length === 0 ? (
          <p className="mt-3 text-sm text-muted dark:text-nightmuted">{t("noOrders")}</p>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {recent.map((o) => (
              <OrderRow
                key={o.id}
                o={o}
                actions={
                  o.status === "pending" ? (
                    <>
                      <Button
                        size="sm"
                        disabled={statusMut.isPending && statusMut.variables?.id === o.id}
                        onClick={() => statusMut.mutate({ id: o.id, status: "accepted" })}
                      >
                        <Check className="h-4 w-4" /> {t("accept")}
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={statusMut.isPending && statusMut.variables?.id === o.id}
                        onClick={() => statusMut.mutate({ id: o.id, status: "rejected" })}
                      >
                        <X className="h-4 w-4" /> {t("reject")}
                      </Button>
                    </>
                  ) : undefined
                }
              />
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function BuyerDashboard() {
  const { t, fmtNum, fmtDate, lang } = useLang();
  const { user } = useAuth();
  const [demandOpen, setDemandOpen] = useState(false);
  const dashQ = useQuery({ queryKey: ["dashboard"], queryFn: dashboardApi.get });
  const ordersQ = useQuery({ queryKey: ["orders"], queryFn: ordersApi.listMine });
  const demandsQ = useQuery({ queryKey: ["demands"], queryFn: demandsApi.list });
  const productsQ = useQuery({ queryKey: ["products"], queryFn: () => productsApi.list(), retry: false });
  const latestQ = useQuery({ queryKey: ["prices-latest"], queryFn: () => pricesApi.latest(), retry: false });

  const d = dashQ.data as BuyerDash | undefined;
  const orders = ordersQ.data || [];
  const recent = orders.slice(0, 5);
  const demands = demandsQ.data || [];

  const recommended = useMemo(
    () => (productsQ.data || []).filter((p) => p.status !== "sold" && p.status !== "removed" && p.quantity > 0).slice(0, 6),
    [productsQ.data]
  );

  // Price watchlist: one row per distinct crop in /prices/latest (first hub
  // seen), with a week-over-week move from /prices/history for that hub+crop.
  const watchCrops = useMemo(() => {
    const seen = new Set<string>();
    const out: LatestPrice[] = [];
    for (const p of latestQ.data?.prices || []) {
      const key = norm(p.crop);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(p);
      if (out.length >= 5) break;
    }
    return out;
  }, [latestQ.data]);
  const histories = useQueries({
    queries: watchCrops.map((c) => ({
      queryKey: ["price-history", c.hub, c.crop],
      queryFn: () => pricesApi.history(c.hub, c.crop),
      retry: false,
    })),
  });

  return (
    <div>
      <PageHeader
        title={`${t("welcomePrefix")}${displayUserName(user?.name, user?.role, t)}`}
        sub={t("dashboardBuyerSub")}
        action={
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setDemandOpen(true)}>
              <ClipboardList className="h-4 w-4" /> {t("postDemand")}
            </Button>
            <LinkButton to="/marketplace">
              <Store className="h-4 w-4" /> {t("navMarket")}
            </LinkButton>
          </div>
        }
      />
      {dashQ.isLoading ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatSkeleton />
          <StatSkeleton />
          <StatSkeleton />
          <StatSkeleton />
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label={t("orders")} value={fmtNum(d?.total_orders, 0)} count icon={<Package className="h-5 w-5" />} />
          <StatCard label={t("dash_delivered")} value={fmtNum(d?.delivered_orders, 0)} count icon={<Truck className="h-5 w-5" />} tint="bg-sand" />
          <StatCard label={t("openDemands")} value={fmtNum(d?.open_demands, 0)} count icon={<ClipboardList className="h-5 w-5" />} tint="bg-mint" />
          <StatCard label={t("spent")} value={`৳${fmtNum(d?.total_spent)}`} icon={<Banknote className="h-5 w-5" />} tint="bg-sand" />
        </div>
      )}
      <DeliverySummary orders={orders} loading={ordersQ.isLoading} />
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-extrabold text-forest dark:text-cream">{t("recentOrders")}</h2>
            <Link to="/orders" className="text-sm font-bold text-ghorange hover:underline">
              {t("viewAll")}
            </Link>
          </div>
          {ordersQ.isLoading ? (
            <Spinner />
          ) : recent.length === 0 ? (
            <p className="mt-3 text-sm text-muted dark:text-nightmuted">{t("noOrders")}</p>
          ) : (
            <ul className="mt-3 divide-y divide-line">
              {recent.map((o) => (
                <OrderRow key={o.id} o={o} />
              ))}
            </ul>
          )}
        </Card>
        <Card className="p-5">
          <h2 className="font-display text-lg font-extrabold text-forest dark:text-cream">{t("myDemands")}</h2>
          {demandsQ.isLoading ? (
            <Spinner />
          ) : demands.length === 0 ? (
            <p className="mt-3 text-sm text-muted dark:text-nightmuted">{t("noDemands")}</p>
          ) : (
            <ul className="mt-3 divide-y divide-line">
              {demands.slice(0, 5).map((dm) => (
                <li key={dm.id} className="py-3 text-sm">
                  <b>{displayName(dm.product_name, lang)}</b>
                  <span className="text-muted dark:text-nightmuted">
                    {" "}
                    · {fmtNum(dm.required_quantity)} {unitLabel(dm.unit, lang)} · ৳{fmtNum(dm.target_price)}/{unitLabel(dm.unit, lang)} · {districtName(dm.district, lang)}
                    {dm.required_date ? (
                      <>
                        {" · "}
                        <span className="dark:text-paper/80">{fmtDate(dm.required_date)}</span>
                      </>
                    ) : (
                      ""
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      {/* Price watchlist — hidden when the prices API errors or is empty, so
          a prices outage never empties the dashboard. */}
      {latestQ.isLoading ? (
        <Card className="mt-6 p-5">
          <Skeleton className="h-6 w-44" />
          <Skeleton className="mt-4 h-10 w-full" />
          <Skeleton className="mt-2 h-10 w-full" />
        </Card>
      ) : latestQ.isError || watchCrops.length === 0 ? null : (
        <Card className="mt-6 p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-extrabold text-forest dark:text-cream">{t("dash_priceWatch")}</h2>
            <Link to="/prices" className="text-sm font-bold text-ghorange hover:underline">
              {t("viewAll")}
            </Link>
          </div>
          <p className="mt-1 text-sm text-muted dark:text-nightmuted">{t("dash_priceWatchHint")}</p>
          <ul className="mt-3 divide-y divide-line">
            {watchCrops.map((c, i) => {
              const delta = histories[i]?.data ? weekDelta(histories[i].data.points) : null;
              return (
                <li key={`${c.hub}-${c.crop}`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3 text-sm">
                  <span className="min-w-0">
                    <b>{cropLabel(t, c.crop, c.crop)}</b>
                    <span className="text-muted dark:text-nightmuted"> · {hubLabel(t, c.hub, c.hub)}</span>
                  </span>
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <PriceLabelBadge label={c.label} />
                    <b>
                      ৳{fmtNum(c.price)}/{unitLabel(c.unit, lang)}
                    </b>
                    {delta && (
                      <span className={`inline-flex items-center gap-1 font-bold ${delta.pct >= 0 ? "text-red-700 dark:text-red-400" : "text-leaf"}`}>
                        {delta.pct >= 0 ? <TrendingUp className="h-4 w-4" /> : <TrendingDown className="h-4 w-4" />}
                        {delta.pct > 0 ? "+" : ""}
                        {fmtNum(delta.pct, 1)}%
                      </span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
      {/* Recommended products — live listings via the same ["products"] cache
          as the marketplace; auto-fill grid fills the row at any count. */}
      {productsQ.isLoading ? (
        <section className="mt-6">
          <Skeleton className="h-6 w-48" />
          <div className="mt-3 grid gap-5 [grid-template-columns:repeat(auto-fill,minmax(260px,1fr))]">
            <ProductCardSkeleton />
            <ProductCardSkeleton />
            <ProductCardSkeleton />
          </div>
        </section>
      ) : recommended.length === 0 ? null : (
        <section className="mt-6">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-extrabold text-forest dark:text-cream">{t("dash_recommended")}</h2>
            <Link to="/marketplace" className="text-sm font-bold text-ghorange hover:underline">
              {t("viewAll")}
            </Link>
          </div>
          <div className="mt-3 grid gap-5 [grid-template-columns:repeat(auto-fill,minmax(260px,1fr))]">
            {recommended.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}
      <DemandModal open={demandOpen} onClose={() => setDemandOpen(false)} />
    </div>
  );
}

function TransporterDashboard() {
  const { t, fmtNum, lang } = useLang();
  const { user } = useAuth();
  const deliveriesQ = useQuery({ queryKey: ["deliveries"], queryFn: deliveriesApi.list, retry: false });
  const vehiclesQ = useQuery({ queryKey: ["vehicles"], queryFn: vehiclesApi.list, retry: false });
  const deliveries = deliveriesQ.data || [];
  const active = deliveries.filter((d) => ["assigned", "picked_up", "in_transit"].includes(d.delivery_status));

  return (
    <div>
      <PageHeader
        title={`${t("welcomePrefix")}${displayUserName(user?.name, user?.role, t)}`}
        sub={t("dashboardTransporterSub")}
        action={
          // D12b (SQA, 4 Dec): a <button> nested inside a <Link> is
          // invalid HTML (interactive content in interactive content).
          // The link itself carries the primary-button styling, so it
          // looks identical with no nesting.
          <Link
            to="/vehicles"
            className="inline-flex items-center justify-center gap-2 rounded-full bg-ghorange px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:brightness-95"
          >
            <Car className="h-4 w-4" /> {t("addVehicle")}
          </Link>
        }
      />
      {deliveriesQ.isLoading || vehiclesQ.isLoading ? (
        <Spinner label={t("loading")} />
      ) : (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label={t("activeDeliveries")} value={fmtNum(active.length, 0)} count icon={<Truck className="h-5 w-5" />} />
          <StatCard label={t("myVehicles")} value={fmtNum((vehiclesQ.data || []).length, 0)} count icon={<Car className="h-5 w-5" />} tint="bg-sand" />
          <StatCard label={t("completed")} value={fmtNum(deliveries.filter((d) => d.delivery_status === "delivered").length, 0)} count icon={<Package className="h-5 w-5" />} tint="bg-mint" />
          <StatCard label={t("deliveriesTitle")} value={fmtNum(deliveries.length, 0)} count icon={<ClipboardList className="h-5 w-5" />} tint="bg-sand" />
        </div>
      )}
      <Card className="mt-6 p-5">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-extrabold text-forest dark:text-cream">{t("deliveriesTitle")}</h2>
          <Link to="/deliveries" className="text-sm font-bold text-ghorange hover:underline">
            {t("viewAll")}
          </Link>
        </div>
        {deliveriesQ.isLoading ? (
          <Spinner />
        ) : deliveries.length === 0 ? (
          <p className="mt-3 text-sm text-muted dark:text-nightmuted">{t("noDeliveries")}</p>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {deliveries.slice(0, 5).map((d) => (
              <li key={d.order_id} className="flex items-center justify-between gap-3 py-3 text-sm">
                <b className="min-w-0">
                  #{d.order_id} · {displayName(d.product_name || "", lang)}
                </b>
                <StatusBadge status={d.delivery_status} label={t(`dlv_status_${d.delivery_status}`)} />
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

export function DashboardPage() {
  const { user, loading } = useAuth();
  const { t } = useLang();
  if (loading) return <Spinner label={t("loading")} />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role === "admin") return <Navigate to="/admin" replace />;
  if (user.role === "farmer") return <FarmerDashboard />;
  if (user.role === "buyer") return <BuyerDashboard />;
  if (user.role === "transporter") return <TransporterDashboard />;
  return <EmptyState title={t("errorGeneric")} />;
}
