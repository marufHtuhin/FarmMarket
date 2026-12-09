import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, EyeOff, ShieldAlert, Trash2, Undo2, X } from "lucide-react";
import { adminApi, type AdminProduct, type ModerationStatus } from "../services/api";
import { useLang } from "../i18n/LanguageContext";
import { useToast } from "../contexts/ToastContext";
import { apiErrorMessage } from "../utils/format";
import { displayName, resolveProductImage } from "../utils/crops";
import { Button, Card, EmptyState, ErrorState, PageHeader, Spinner } from "../components/ui/core";
import { Field, Input, Select, Textarea } from "../components/ui/fields";
import { Modal } from "../components/ui/misc";
import { ProductStatusBadge } from "../components/ProductStatus";

/** v7.31 (Maruf, 8 Dec): the admin approval queue + post moderation.
 *  A verified farmer's new post waits here as "pending" — buyers never
 *  see it until the admin approves it (a post may contain vulgar
 *  content). The admin can approve, reject WITH a written reason the
 *  farmer sees, hide (plain visibility toggle), restrict (policy hold
 *  with a mandatory reason — invisible to buyers, and a farmer edit
 *  re-submits it as pending), or soft-delete any post. Hiding and
 *  restricting can be lifted back to available; deleting stays
 *  soft-deleted. The pending tab is the queue; "সব পণ্য" is every post
 *  with a status filter. This is the single entry point (nav "অনুমোদন",
 *  admin-only) — no duplicate links elsewhere. */
type Tab = "pending" | "all";
type FeedbackAction = "rejected" | "restricted";

const ALL_STATUSES: Array<{ value: string; labelKey: string }> = [
  { value: "", labelKey: "approvalsAllTab" },
  { value: "pending", labelKey: "statusPending" },
  { value: "available", labelKey: "statusLive" },
  { value: "rejected", labelKey: "statusRejected" },
  { value: "hidden", labelKey: "statusHidden" },
  { value: "restricted", labelKey: "statusRestricted" },
  { value: "removed", labelKey: "statusRemoved" },
];

export function AdminApprovalsPage() {
  const { t, fmtNum, fmtDate, lang } = useLang();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>("pending");
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [feedbackFor, setFeedbackFor] = useState<{ p: AdminProduct; action: FeedbackAction } | null>(null);
  const [feedback, setFeedback] = useState("");
  const [deleting, setDeleting] = useState<AdminProduct | null>(null);

  const status = tab === "pending" ? "pending" : statusFilter;
  const q = useQuery({
    queryKey: ["admin-products", status],
    queryFn: () => adminApi.moderationProducts(status || undefined),
  });
  const items = (q.data?.items || []).filter((p) =>
    search.trim() ? p.name.toLowerCase().includes(search.trim().toLowerCase()) : true,
  );

  const invalidate = () => qc.invalidateQueries({ queryKey: ["admin-products"] });

  const moderateMutation = useMutation({
    mutationFn: ({ id, modStatus, note }: { id: number; modStatus: ModerationStatus; note?: string }) =>
      adminApi.moderateProduct(id, { status: modStatus, note }),
    onSuccess: (_data, vars) => {
      const key =
        vars.modStatus === "available"
          ? "moderationApproved"
          : vars.modStatus === "rejected"
            ? "moderationRejected"
            : vars.modStatus === "hidden"
              ? "moderationHidden"
              : vars.modStatus === "restricted"
                ? "moderationRestricted"
                : "moderationDeleted";
      toast(t(key), "success");
      setFeedbackFor(null);
      setFeedback("");
      setDeleting(null);
      invalidate();
    },
    onError: (e) => toast(apiErrorMessage(e, t), "error"),
  });

  const moderate = (p: AdminProduct, modStatus: ModerationStatus, note?: string) =>
    moderateMutation.mutate({ id: p.id, modStatus, note });

  const submitFeedback = () => {
    if (!feedbackFor) return;
    if (!feedback.trim()) {
      toast(t("moderationFeedbackRequired"), "error");
      return;
    }
    moderate(feedbackFor.p, feedbackFor.action, feedback.trim());
  };

  return (
    <div>
      <PageHeader title={t("approvalsTitle")} sub={t("approvalsSub")} />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Button variant={tab === "pending" ? "primary" : "secondary"} size="sm" onClick={() => setTab("pending")}>
          {t("approvalsPendingTab")}
          {tab === "pending" && q.isSuccess ? ` (${fmtNum(q.data?.total ?? 0, 0)})` : ""}
        </Button>
        <Button variant={tab === "all" ? "primary" : "secondary"} size="sm" onClick={() => setTab("all")}>
          {t("approvalsAllTab")}
        </Button>
        {tab === "all" && (
          <Select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label={t("status")}
            className="w-44"
          >
            {ALL_STATUSES.map((s) => (
              <option key={s.value} value={s.value}>
                {t(s.labelKey)}
              </option>
            ))}
          </Select>
        )}
        <div className="min-w-48 flex-1">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("searchProduct")}
            aria-label={t("searchProduct")}
          />
        </div>
      </div>

      {tab === "pending" && (
        <p className="mb-4 text-sm text-muted dark:text-nightmuted">{t("approvalsSub")}</p>
      )}

      <Card className="p-5">
        {q.isLoading && <Spinner label={t("loading")} />}
        {q.isError && <ErrorState message={apiErrorMessage(q.error, t)} onRetry={() => q.refetch()} />}
        {q.isSuccess && items.length === 0 && (
          <EmptyState title={tab === "pending" ? t("approvalsEmptyPending") : t("noResults")} />
        )}
        {q.isSuccess && items.length > 0 && (
          <ul className="divide-y divide-border">
            {items.map((p) => {
              const img = resolveProductImage(p);
              return (
                <li key={p.id} className="py-4 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-start gap-3">
                    {img ? (
                      <img src={img} alt="" className="h-14 w-14 shrink-0 rounded-2xl object-cover" />
                    ) : (
                      <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-mint text-2xl">🥬</span>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-ink dark:text-paper">{displayName(p.name, lang)}</p>
                      <p className="text-sm text-muted dark:text-nightmuted">
                        {t("approvalsFarmer")}: {p.farmer_name ?? "—"}
                        {p.farmer_verified ? ` ✓` : ""} · ৳{fmtNum(p.price_per_unit)}/{p.unit} ·{" "}
                        {p.category_name ?? "—"} · {p.created_at ? fmtDate(p.created_at) : "—"}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2">
                        <ProductStatusBadge status={p.status} />
                        {p.moderation_note && (
                          <span className="text-sm text-muted dark:text-nightmuted">
                            {t("moderationNoteTitle")}: {p.moderation_note}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {p.status === "pending" && (
                        <>
                          <Button
                            size="sm"
                            loading={moderateMutation.isPending}
                            onClick={() => moderate(p, "available")}
                          >
                            <Check className="h-4 w-4" /> {t("moderationApprove")}
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => {
                              setFeedbackFor({ p, action: "rejected" });
                              setFeedback("");
                            }}
                          >
                            <X className="h-4 w-4" /> {t("moderationReject")}
                          </Button>
                        </>
                      )}
                      {p.status === "rejected" && (
                        <Button size="sm" loading={moderateMutation.isPending} onClick={() => moderate(p, "available")}>
                          <Check className="h-4 w-4" /> {t("moderationApprove")}
                        </Button>
                      )}
                      {(p.status === "available" || p.status === "hidden" || p.status === "restricted") && (
                        <>
                          {p.status !== "available" && (
                            <Button
                              size="sm"
                              loading={moderateMutation.isPending}
                              onClick={() => moderate(p, "available")}
                            >
                              <Undo2 className="h-4 w-4" /> {t("moderationLift")}
                            </Button>
                          )}
                          {p.status === "available" && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => moderate(p, "hidden")}
                            >
                              <EyeOff className="h-4 w-4" /> {t("moderationHide")}
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setFeedbackFor({ p, action: "restricted" });
                              setFeedback("");
                            }}
                          >
                            <ShieldAlert className="h-4 w-4" /> {t("moderationRestrict")}
                          </Button>
                        </>
                      )}
                      {p.status !== "removed" && (
                        <Button size="sm" variant="ghost" onClick={() => setDeleting(p)}>
                          <Trash2 className="h-4 w-4" /> {t("moderationDelete")}
                        </Button>
                      )}
                      {p.status === "removed" && (
                        <Button size="sm" loading={moderateMutation.isPending} onClick={() => moderate(p, "available")}>
                          <Undo2 className="h-4 w-4" /> {t("moderationLift")}
                        </Button>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Modal
        open={!!feedbackFor}
        onClose={() => setFeedbackFor(null)}
        title={feedbackFor ? t(feedbackFor.action === "rejected" ? "moderationReject" : "moderationRestrict") : ""}
      >
        <div className="px-5 py-4">
          <p className="text-sm font-bold text-ink dark:text-paper">
            {feedbackFor ? displayName(feedbackFor.p.name, lang) : ""}
          </p>
          {feedbackFor?.action === "restricted" && (
            <p className="mt-1 text-sm text-muted dark:text-nightmuted">{t("restrictMeaning")}</p>
          )}
          <div className="mt-3">
            <Field label={t("moderationFeedbackLabel")}>
              <Textarea
                rows={3}
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
                placeholder={t("moderationFeedbackPlaceholder")}
                maxLength={1000}
              />
            </Field>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setFeedbackFor(null)}>
              {t("cancel")}
            </Button>
            <Button
              variant={feedbackFor?.action === "rejected" ? "danger" : "primary"}
              loading={moderateMutation.isPending}
              disabled={!feedback.trim()}
              onClick={submitFeedback}
            >
              {feedbackFor ? t(feedbackFor.action === "rejected" ? "moderationReject" : "moderationRestrict") : ""}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={!!deleting} onClose={() => setDeleting(null)} title={t("delete")}>
        <p className="px-5 py-4 text-sm text-ink dark:text-paper">
          {t("moderationDeleteConfirm", { name: deleting ? displayName(deleting.name, lang) : "" })}
        </p>
        <div className="flex justify-end gap-3 px-5 pb-5">
          <Button variant="secondary" onClick={() => setDeleting(null)}>
            {t("cancel")}
          </Button>
          <Button
            variant="danger"
            loading={moderateMutation.isPending}
            onClick={() => deleting && moderate(deleting, "removed")}
          >
            {t("delete")}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
