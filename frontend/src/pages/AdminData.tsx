import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, Database, ScrollText } from "lucide-react";
import { adminApi, forecastApi, pricesApi } from "../services/api";
import { useLang } from "../i18n/LanguageContext";
import { useToast } from "../contexts/ToastContext";
import { apiErrorMessage, isNotFound, unitLabel } from "../utils/format";
import { displayName } from "../utils/crops";
import { displayUserName } from "../utils/roles";
import { countryLabel, hubLabel, translateOrFallback, type TFn } from "../utils/priceLabels";
import { FALLBACK_HUBS } from "../utils/geo";
import { Button, Card, EmptyState, ErrorState, PageHeader, Spinner } from "../components/ui/core";
import { Field, Input, Select } from "../components/ui/fields";
import { Badge } from "../components/ui/misc";
import { PriceLabelBadge, StaleWarning } from "../components/PriceBadge";
import { Pagination } from "../components/ui/Pagination";

/** Admin form for optional daily manual price entry
 *  (POST /api/v1/prices/manual). Division DAM prices arrive via Dordekha;
 *  this form remains for a verified manual price/correction with a source
 *  note. Re-entering the same day updates instead of duplicating it. */

// N3 (SQA, 4 Dec): the backend sends the source catalog in English —
// status codes, and the description keyed by the source kind. Map the
// fixed values to the dictionary so the Bangla UI never shows raw English.
// Unknown values fall back to the raw backend string (never invented).
const SOURCE_NOTE_KEYS: Record<string, string> = {
  bazardor: "dsNoteBazardor",
  dam: "dsNoteDam",
  openmeteo: "dsNoteOpenmeteo",
  worldbank: "dsNoteWorldbank",
  faostat: "dsNoteFaostat",
  cgiar: "dsNoteCgiar",
  plantvillage: "dsNotePlantvillage",
};

const CONFIGURED_SOURCE_KINDS = new Set(["bazardor", "dam", "openmeteo", "worldbank"]);

const STATUS_KEYS: Record<string, string> = {
  manual: "dsStatusManual",
  available: "dsStatusAvailable",
  ok: "dsStatusOk",
  error: "dsStatusError",
  healthy: "dsStatusHealthy",
};

function sourceNote(t: TFn, kind: string, notes?: string | null): string | null {
  const key = SOURCE_NOTE_KEYS[kind];
  if (key) return translateOrFallback(t, key, notes || "");
  return notes || null;
}

function sourceStatusLabel(t: TFn, status?: string | null): string {
  if (!status) return "—";
  const key = STATUS_KEYS[status];
  return key ? translateOrFallback(t, key, status) : status;
}

// Defect 5 (SQA, 5 Dec): the audit table showed raw action codes
// ("login_success"). Every action the backend writes maps to a
// dictionary label; an unknown code falls back to the raw string.
const AUDIT_ACTION_KEYS: Record<string, string> = {
  login_success: "auditLoginSuccess",
  login_failed: "auditLoginFailed",
  user_registered: "auditUserRegistered",
  email_verified: "auditEmailVerified",
  manual_price_created: "auditManualPriceCreated",
  manual_price_updated: "auditManualPriceUpdated",
  user_verified: "auditUserVerified",
  user_unverified: "auditUserUnverified",
  delivery_partner_created: "auditPartnerCreated",
  delivery_partner_deleted: "auditPartnerDeleted",
};

function auditActionLabel(t: TFn, action: string): string {
  const key = AUDIT_ACTION_KEYS[action];
  return key ? translateOrFallback(t, key, action) : action;
}
export function ManualPriceForm() {
  const { t, fmtDateLong, fmtNum, lang } = useLang();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [hub, setHub] = useState("dhaka");
  const [crop, setCrop] = useState("tomato");
  const [price, setPrice] = useState("");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState("");

  const hubsQ = useQuery({ queryKey: ["forecast-hubs"], queryFn: forecastApi.hubs, retry: false });
  const recentQ = useQuery({ queryKey: ["manual-prices"], queryFn: () => pricesApi.manualList(10), retry: false });

  const hubs = hubsQ.data?.hubs || FALLBACK_HUBS;
  const crops = hubsQ.data?.crops || [
    { id: "tomato", name: "Tomato" },
    { id: "potato", name: "Potato" },
    { id: "onion", name: "Onion" },
    { id: "banana", name: "Banana" },
    { id: "maize", name: "Maize" },
  ];

  const save = useMutation({
    mutationFn: () =>
      pricesApi.manualEntry({ crop, hub, price: Number(price), date, note: note.trim() || undefined }),
    onSuccess: (r) => {
      toast(r.updated ? t("manualPriceUpdated") : t("manualPriceSaved"), "success");
      qc.invalidateQueries({ queryKey: ["manual-prices"] });
      qc.invalidateQueries({ queryKey: ["prices-latest"] });
      setPrice("");
    },
    onError: (e) => toast(apiErrorMessage(e, t), "error"),
  });

  return (
    <Card className="mb-6 p-5">
      <h2 className="font-display text-lg font-extrabold text-forest dark:text-paper">{t("manualPriceTitle")}</h2>
      <p className="mt-1 text-sm text-muted dark:text-nightmuted">{t("manualPriceHint")}</p>
      <form
        className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <Field label={t("fieldHub")} required>
          <Select value={hub} onChange={(e) => setHub(e.target.value)} aria-label={t("selectHub")}>
            {hubs.map((h) => (
              <option key={h.id} value={h.id}>
                {/* N3 follow-up: the hub names come from the API in
                    English — same Bangla labels as the weather page. */}
                {hubLabel(t, h.id, h.name)}, {countryLabel(t, h.country)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t("fieldCrop")} required>
          <Select value={crop} onChange={(e) => setCrop(e.target.value)} aria-label={t("selectCropLabel")}>
            {crops.map((c) => (
              <option key={c.id} value={c.id}>
                {/* N3: the crop options come from the backend in English
                    (Maize, Tomato, ...) — show the Bangla crop name. */}
                {displayName(c.name, lang)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t("fieldPrice")} required>
          <Input
            type="number"
            min="0.01"
            step="0.01"
            inputMode="decimal"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            required
          />
        </Field>
        <Field label={t("fieldDate")} required>
          {/* ND-10(b) (SQA, 5 Dec): lang="bn" on a native date input does
              nothing in Chrome — it renders in the browser's locale
              (12/05/2026). The visible face is now the Bangla long date;
              the native picker still opens on click (the opacity-0 input
              covers the face) and the submitted value stays ISO. */}
          <div className="relative">
            <div className="flex w-full items-center justify-between rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm font-bold text-ink focus-within:border-ghorange focus-within:ring-2 focus-within:ring-ghorange/25 dark:border-nightline dark:bg-night dark:text-[#EDEBE3]">
              <span>{fmtDateLong(date)}</span>
              <CalendarDays className="h-4 w-4 shrink-0 text-muted" />
            </div>
            <input
              type="date"
              aria-label={t("fieldDate")}
              value={date}
              max={new Date().toISOString().slice(0, 10)}
              onChange={(e) => setDate(e.target.value)}
              required
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
          </div>
        </Field>
        <Field label={t("manualPriceNoteLabel")} hint={t("manualPriceNotePlaceholder")}>
          <Input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder={t("manualPriceNotePlaceholder")} />
        </Field>
        <div className="flex items-end">
          <Button type="submit" loading={save.isPending} disabled={!price || Number(price) <= 0}>
            {t("save")}
          </Button>
        </div>
      </form>
      <h3 className="mt-6 font-display text-base font-extrabold text-forest dark:text-paper">{t("manualPriceRecent")}</h3>
      {recentQ.isLoading ? (
        <Spinner />
      ) : recentQ.isError ? (
        <ErrorState message={apiErrorMessage(recentQ.error, t)} onRetry={() => recentQ.refetch()} />
      ) : (recentQ.data?.items || []).length === 0 ? (
        <p className="mt-2 text-sm text-muted dark:text-nightmuted">{t("noLatestPrices")}</p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[520px] border-collapse text-[13px]">
            <tbody>
              {(recentQ.data?.items || []).map((p) => (
                <tr key={p.id}>
                  <td className="border-b border-line px-2 py-2 font-bold">
                    {hubLabel(t, p.hub, p.hub)} · {displayName(p.crop, lang)}
                  </td>
                  <td className="border-b border-line px-2 py-2">৳{fmtNum(p.price)}/{unitLabel("kg", lang)}</td>
                  <td className="border-b border-line px-2 py-2">{p.observed_on ? fmtDateLong(p.observed_on) : "—"}</td>
                  <td className="border-b border-line px-2 py-2 text-muted dark:text-nightmuted">{p.note || p.source}</td>
                  <td className="border-b border-line px-2 py-2">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <PriceLabelBadge label={p.label} />
                      <StaleWarning stale={p.stale} />
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

export function AdminDataSourcesPage() {
  const { t, fmtDateTimeLong } = useLang();
  const { toast } = useToast();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin-data-sources"], queryFn: adminApi.dataSources, retry: false });
  const check = useMutation({
    mutationFn: (id: number) => adminApi.syncDataSource(id),
    onSuccess: (r) => {
      toast(r.status === "ok" ? t("dsCheckOk") : t("dsCheckError"), r.status === "ok" ? "success" : "error");
      qc.invalidateQueries({ queryKey: ["admin-data-sources"] });
    },
    onError: (e) => toast(apiErrorMessage(e, t), "error"),
  });

  return (
    <div>
      <PageHeader title={t("dataSourcesTitle")} sub={t("dataSourcesSub")} />
      <ManualPriceForm />
      {q.isLoading && <Spinner label={t("loading")} />}
      {q.isError && isNotFound(q.error) && (
        <EmptyState icon={<Database className="h-10 w-10 text-leaf" />} title={t("dataSourcesNotConfigured")} />
      )}
      {q.isError && !isNotFound(q.error) && (
        <ErrorState message={apiErrorMessage(q.error, t)} onRetry={() => q.refetch()} />
      )}
      {q.isSuccess && q.data.length === 0 && (
        <EmptyState icon={<Database className="h-10 w-10 text-leaf" />} title={t("dataSourcesNotConfigured")} />
      )}
      {q.isSuccess && q.data.length > 0 && (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {q.data.map((ds) => {
            const note = sourceNote(t, ds.kind, ds.notes);
            return (
            <Card key={ds.name} className="p-5">
              <div className="flex items-start justify-between gap-3">
                <h3 className="font-display text-lg font-extrabold text-forest dark:text-paper">{ds.name}</h3>
                <Badge tone={ds.status === "available" || ds.status === "ok" || ds.status === "healthy" ? "green" : ds.status === "error" ? "red" : "gray"}>
                  {sourceStatusLabel(t, ds.status)}
                </Badge>
              </div>
              <p className="mt-1 text-sm text-muted dark:text-nightmuted">
                {ds.kind}
                {ds.countries?.length ? ` · ${ds.countries.join(", ")}` : ""}
              </p>
              {ds.endpoint && <p className="mt-2 break-all font-mono text-xs text-muted dark:text-nightmuted">{ds.endpoint}</p>}
              <p className="mt-2 text-[13px]">
                {t("lastSync")}:{" "}<b>{ds.last_sync_at ? fmtDateTimeLong(ds.last_sync_at) : t("neverSynced")}</b>
              </p>
              {note && (
                <p className="mt-2 text-[13px] leading-relaxed text-muted dark:text-nightmuted">{note}</p>
              )}
              {CONFIGURED_SOURCE_KINDS.has(ds.kind) && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="mt-4"
                  loading={check.isPending && check.variables === ds.id}
                  disabled={check.isPending}
                  onClick={() => check.mutate(ds.id)}
                >
                  {t("dsCheck")}
                </Button>
              )}
            </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

const AUDIT_PAGE_SIZE = 10; // v7.33: server-paginated, 10/page.

export function AdminAuditLogsPage() {
  const { t, fmtDateTimeLong } = useLang();
  const [page, setPage] = useState(1);
  const q = useQuery({
    queryKey: ["admin-audit-logs", page],
    queryFn: () => adminApi.auditLogs({ page, page_size: AUDIT_PAGE_SIZE }),
    retry: false,
  });
  const logs = q.data?.items ?? [];
  const total = q.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE));

  useEffect(() => {
    if (q.isSuccess && page > totalPages) setPage(totalPages);
  }, [q.isSuccess, page, totalPages]);

  return (
    <div>
      <PageHeader title={t("auditLogsTitle")} sub={t("auditLogsSub")} />
      {q.isLoading && <Spinner label={t("loading")} />}
      {q.isError && <ErrorState message={apiErrorMessage(q.error, t)} onRetry={() => q.refetch()} />}
      {q.isSuccess && total === 0 && (
        <EmptyState icon={<ScrollText className="h-10 w-10 text-leaf" />} title={t("noAuditLogs")} />
      )}
      {q.isSuccess && logs.length > 0 && (
        <>
        <div className="overflow-hidden rounded-3xl border border-line bg-white shadow-card dark:border-nightline dark:bg-nightcard dark:shadow-none">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead>
                <tr className="border-b border-line bg-cream text-xs uppercase tracking-wide text-muted dark:border-nightline dark:bg-white/5 dark:text-nightmuted">
                  <th className="px-4 py-3">{t("timestampLabel")}</th>
                  <th className="px-4 py-3">{t("actionLabel")}</th>
                  <th className="px-4 py-3">{t("actorLabel")}</th>
                  <th className="px-4 py-3">{t("detailsLabel")}</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => (
                  <tr key={log.id} className="border-b border-line last:border-0">
                    <td className="whitespace-nowrap px-4 py-3 text-muted dark:text-nightmuted">
                      {log.created_at ? fmtDateTimeLong(log.created_at) : "—"}
                    </td>
                    <td className="px-4 py-3 font-bold">{auditActionLabel(t, log.action)}</td>
                    {/* v7.24: stored name "Transporter"/"Admin" rendered
                        raw in the actor column — Bangla role label
                        instead (actor_role comes from the endpoint);
                        real names pass through. */}
                    <td className="px-4 py-3">{log.actor_name ? displayUserName(log.actor_name, log.actor_role, t) : (log.actor_id ? `#${log.actor_id}` : "—")}</td>
                    <td className="max-w-xs truncate px-4 py-3 text-muted dark:text-nightmuted">
                      {typeof log.details === "string" ? log.details : log.details ? JSON.stringify(log.details) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <Pagination
          page={page}
          totalPages={totalPages}
          total={total}
          pageSize={AUDIT_PAGE_SIZE}
          onPageChange={setPage}
        />
        </>
      )}
    </div>
  );
}
