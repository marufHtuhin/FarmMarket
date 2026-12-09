import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, PlusCircle, Trash2, Truck } from "lucide-react";
import { deliveryPartnersApi, type DeliveryPartner, type DeliveryPartnerIn } from "../services/api";
import { useLang } from "../i18n/LanguageContext";
import { useToast } from "../contexts/ToastContext";
import { apiErrorMessage } from "../utils/format";
import { Button, EmptyState, ErrorState, PageHeader, Spinner } from "../components/ui/core";
import { Field, Input } from "../components/ui/fields";
import { Badge, Modal } from "../components/ui/misc";

interface PartnerForm {
  name: string;
  slug: string;
  website: string;
  coverage: string;
  base_fee: string;
  per_kg_fee: string;
  cod_fee: string;
  cod_supported: boolean;
  is_active: boolean;
}

const emptyForm: PartnerForm = {
  name: "",
  slug: "",
  website: "",
  coverage: "",
  base_fee: "",
  per_kg_fee: "",
  cod_fee: "",
  cod_supported: true,
  is_active: true,
};

function slugify(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function toPayload(f: PartnerForm): DeliveryPartnerIn {
  const num = (v: string) => (v.trim() === "" ? undefined : Number(v));
  return {
    name: f.name.trim(),
    slug: f.slug.trim(),
    website: f.website.trim() || undefined,
    coverage: f.coverage.trim() || undefined,
    base_fee: num(f.base_fee) ?? null,
    per_kg_fee: num(f.per_kg_fee) ?? null,
    cod_fee: num(f.cod_fee) ?? null,
    cod_supported: f.cod_supported,
    is_active: f.is_active,
  };
}

export function AdminPartnersPage() {
  const { t, fmtNum } = useLang();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [editing, setEditing] = useState<DeliveryPartner | "new" | null>(null);
  const [deleting, setDeleting] = useState<DeliveryPartner | null>(null);
  const [form, setForm] = useState<PartnerForm>(emptyForm);
  const [slugTouched, setSlugTouched] = useState(false);

  const q = useQuery({ queryKey: ["admin-partners"], queryFn: deliveryPartnersApi.listAdmin, retry: false });

  const invalidate = () => qc.invalidateQueries({ queryKey: ["admin-partners"] });

  const saveMutation = useMutation({
    mutationFn: () =>
      editing === "new"
        ? deliveryPartnersApi.create(toPayload(form))
        : deliveryPartnersApi.update((editing as DeliveryPartner).id, toPayload(form)),
    onSuccess: () => {
      toast(t("partnerSaved"), "success");
      setEditing(null);
      invalidate();
    },
    onError: (e) => toast(apiErrorMessage(e, t), "error"),
  });

  const toggleMutation = useMutation({
    mutationFn: (p: DeliveryPartner) => deliveryPartnersApi.update(p.id, { is_active: !p.is_active }),
    onSuccess: () => invalidate(),
    onError: (e) => toast(apiErrorMessage(e, t), "error"),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => deliveryPartnersApi.remove(id),
    onSuccess: () => {
      toast(t("partnerDeleted"), "success");
      setDeleting(null);
      invalidate();
    },
    onError: (e) => toast(apiErrorMessage(e, t), "error"),
  });

  const openNew = () => {
    setForm(emptyForm);
    setSlugTouched(false);
    setEditing("new");
  };

  const openEdit = (p: DeliveryPartner) => {
    setForm({
      name: p.name,
      slug: p.slug,
      website: p.website || "",
      coverage: p.coverage || "",
      base_fee: p.base_fee != null ? String(p.base_fee) : "",
      per_kg_fee: p.per_kg_fee != null ? String(p.per_kg_fee) : "",
      cod_fee: p.cod_fee != null ? String(p.cod_fee) : "",
      cod_supported: p.cod_supported,
      is_active: p.is_active ?? true,
    });
    setSlugTouched(true);
    setEditing(p);
  };

  const set = <K extends keyof PartnerForm>(key: K, value: PartnerForm[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  // D6 (SQA, 4 Dec): a bare "—" read as missing data. Fees are set by
  // the admin in the edit form below — never invented — so an unset fee
  // says so explicitly.
  const fee = (v?: number | null) => (v != null ? `৳${fmtNum(v)}` : t("dlv_feeNotSet"));
  const valid = form.name.trim().length > 0 && form.slug.trim().length > 0;

  return (
    <div>
      <PageHeader
        title={t("partnersTitle")}
        sub={t("partnersSub")}
        action={
          <Button onClick={openNew}>
            <PlusCircle className="h-4 w-4" /> {t("addPartner")}
          </Button>
        }
      />
      {q.isLoading && <Spinner label={t("loading")} />}
      {q.isError && <ErrorState message={apiErrorMessage(q.error, t)} onRetry={() => q.refetch()} />}
      {q.isSuccess && q.data.length === 0 && (
        <EmptyState
          icon={<Truck className="h-10 w-10 text-leaf" />}
          title={t("noPartners")}
          action={<Button onClick={openNew}>{t("addPartner")}</Button>}
        />
      )}
      {/* Defect 6 (SQA, 5 Dec — v7.19): an unset fee is a data gap (the
          admin sets it in the edit form), but nothing on the page said
          so — the table just showed "এখনো নির্ধারণ হয়নি". Say it
          outright and point at the edit button. */}
      {q.isSuccess && q.data.length > 0 &&
        q.data.some((p) => p.base_fee == null || p.per_kg_fee == null || p.cod_fee == null) && (
          <p className="mb-4 rounded-2xl border border-marigold/50 bg-sand px-4 py-3 text-[13px] font-semibold text-ink dark:border-marigold/40 dark:bg-white/10 dark:text-paper">
            {t("partnersFeesHint")}
          </p>
        )}
      {q.isSuccess && q.data.length > 0 && (
        <div className="overflow-hidden rounded-3xl border border-line bg-white shadow-card dark:border-nightline dark:bg-nightcard dark:shadow-none">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead>
                <tr className="border-b border-line bg-cream text-xs uppercase tracking-wide text-muted dark:border-nightline dark:bg-white/5 dark:text-nightmuted">
                  <th className="px-4 py-3">{t("partnerName")}</th>
                  <th className="px-4 py-3">{t("partnerWebsite")}</th>
                  <th className="px-4 py-3">{t("partnerCoverage")}</th>
                  <th className="px-4 py-3">{t("baseFee")}</th>
                  <th className="px-4 py-3">{t("perKgFee")}</th>
                  <th className="px-4 py-3">{t("codFee")}</th>
                  <th className="px-4 py-3">{t("dlv_cod")}</th>
                  <th className="px-4 py-3">{t("partnerActive")}</th>
                  <th className="px-4 py-3 text-right">{t("edit")}</th>
                </tr>
              </thead>
              <tbody>
                {q.data.map((p) => (
                  <tr key={p.id} className="border-b border-line last:border-0">
                    <td className="px-4 py-3">
                      <div className="font-bold">{p.name}</div>
                      <div className="text-xs text-muted dark:text-nightmuted">{p.slug}</div>
                    </td>
                    <td className="px-4 py-3">
                      {p.website ? (
                        <a href={p.website} target="_blank" rel="noreferrer" className="font-bold text-ghorange hover:underline">
                          {p.website.replace(/^https?:\/\//, "")}
                        </a>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-4 py-3">{p.coverage || "—"}</td>
                    <td className="px-4 py-3">{fee(p.base_fee)}</td>
                    <td className="px-4 py-3">{fee(p.per_kg_fee)}</td>
                    <td className="px-4 py-3">{fee(p.cod_fee)}</td>
                    <td className="px-4 py-3">
                      <Badge tone={p.cod_supported ? "green" : "gray"}>
                        {p.cod_supported ? t("yes") : t("no")}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={p.is_active ? "green" : "gray"}>
                        {p.is_active ? t("partnerActive") : t("partnerInactive")}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1">
                        <button
                          type="button"
                          aria-label={t("edit")}
                          onClick={() => openEdit(p)}
                          className="rounded-full p-2 text-muted hover:bg-cream hover:text-ink dark:text-nightmuted dark:hover:bg-white/10 dark:hover:text-paper"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <Button
                          variant="secondary"
                          size="sm"
                          loading={toggleMutation.isPending}
                          onClick={() => toggleMutation.mutate(p)}
                        >
                          {p.is_active ? t("deactivatePartner") : t("activatePartner")}
                        </Button>
                        <button
                          type="button"
                          aria-label={t("delete")}
                          onClick={() => setDeleting(p)}
                          className="rounded-full p-2 text-muted hover:bg-cream hover:text-red-700 dark:text-nightmuted dark:hover:bg-white/10 dark:hover:text-red-300"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={editing !== null} onClose={() => setEditing(null)} title={t(editing === "new" ? "addPartner" : "editPartner")} wide>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (valid) saveMutation.mutate();
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("partnerName")} required>
              <Input
                value={form.name}
                onChange={(e) => {
                  const name = e.target.value;
                  set("name", name);
                  if (!slugTouched) set("slug", slugify(name));
                }}
                required
              />
            </Field>
            <Field label={t("partnerSlug")} required>
              <Input value={form.slug} onChange={(e) => { setSlugTouched(true); set("slug", e.target.value); }} required />
            </Field>
            <Field label={t("partnerWebsite")}>
              <Input value={form.website} onChange={(e) => set("website", e.target.value)} placeholder="https://" />
            </Field>
            <Field label={t("partnerCoverage")}>
              <Input value={form.coverage} onChange={(e) => set("coverage", e.target.value)} />
            </Field>
            <Field label={t("baseFee")}>
              <Input type="number" min="0" step="any" value={form.base_fee} onChange={(e) => set("base_fee", e.target.value)} />
            </Field>
            <Field label={t("perKgFee")}>
              <Input type="number" min="0" step="any" value={form.per_kg_fee} onChange={(e) => set("per_kg_fee", e.target.value)} />
            </Field>
            <Field label={t("codFee")}>
              <Input type="number" min="0" step="any" value={form.cod_fee} onChange={(e) => set("cod_fee", e.target.value)} />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input
              type="checkbox"
              checked={form.cod_supported}
              onChange={(e) => set("cod_supported", e.target.checked)}
              className="h-4 w-4 accent-[#1E7A4C]"
            />
            {t("codSupported")}
          </label>
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input
              type="checkbox"
              checked={form.is_active}
              onChange={(e) => set("is_active", e.target.checked)}
              className="h-4 w-4 accent-[#1E7A4C]"
            />
            {t("partnerActive")}
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" type="button" onClick={() => setEditing(null)}>
              {t("cancel")}
            </Button>
            <Button type="submit" loading={saveMutation.isPending} disabled={!valid}>
              {t("save")}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={!!deleting} onClose={() => setDeleting(null)} title={t("delete")}>
        <p className="text-sm text-muted dark:text-nightmuted">{t("confirmDelete")}</p>
        <p className="mt-2 font-bold">{deleting?.name}</p>
        <p className="mt-2 text-sm text-muted dark:text-nightmuted">{t("partnerInUse")}</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setDeleting(null)}>
            {t("cancel")}
          </Button>
          <Button variant="danger" loading={deleteMutation.isPending} onClick={() => deleting && deleteMutation.mutate(deleting.id)}>
            {t("delete")}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
