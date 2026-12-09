import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, PlusCircle, Trash2 } from "lucide-react";
import { productsApi, type Product } from "../services/api";
import { useLang } from "../i18n/LanguageContext";
import { useToast } from "../contexts/ToastContext";
import { apiErrorMessage, unitLabel } from "../utils/format";
import { displayName, resolveProductImage } from "../utils/crops";
import { Button, LinkButton, EmptyState, ErrorState, PageHeader, Spinner } from "../components/ui/core";
import { Modal } from "../components/ui/misc";
import { ListingForm } from "../components/ListingForm";
import { ProductStatusBadge } from "../components/ProductStatus";

export function MyListingsPage() {
  const { t, fmtNum, lang } = useLang();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [editing, setEditing] = useState<Product | null>(null);
  const [deleting, setDeleting] = useState<Product | null>(null);

  // v7.31: the farmer's OWN posts, every status except removed, with
  // the admin's moderation note — the public list is live-only, so a
  // pending/rejected post would never show up here from that endpoint.
  const q = useQuery({ queryKey: ["my-products"], queryFn: () => productsApi.mine() });
  const mine = q.data || [];

  const deleteMutation = useMutation({
    mutationFn: (id: number) => productsApi.remove(id),
    onSuccess: () => {
      toast(t("listingDeleted"), "success");
      qc.invalidateQueries({ queryKey: ["my-products"] });
      qc.invalidateQueries({ queryKey: ["products"] });
      setDeleting(null);
    },
    onError: (e) => toast(apiErrorMessage(e, t), "error"),
  });

  return (
    <div>
      <PageHeader
        title={t("myListings")}
        sub={t("myListingsSub")}
        action={
          <LinkButton to="/listings/new">
            <PlusCircle className="h-4 w-4" /> {t("newListing")}
          </LinkButton>
        }
      />
      {q.isLoading && <Spinner label={t("loading")} />}
      {q.isError && <ErrorState message={apiErrorMessage(q.error, t)} onRetry={() => q.refetch()} />}
      {q.isSuccess && mine.length === 0 && (
        <EmptyState
          title={t("noListings")}
          action={
            <LinkButton to="/listings/new">{t("publishFirst")}</LinkButton>
          }
        />
      )}
      {q.isSuccess && mine.length > 0 && (
        <div className="overflow-hidden rounded-3xl border border-line bg-white shadow-card dark:border-nightline dark:bg-nightcard dark:shadow-none">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead>
                <tr className="border-b border-line bg-cream text-xs uppercase tracking-wide text-muted dark:border-nightline dark:bg-white/5 dark:text-nightmuted">
                  <th className="px-4 py-3">{t("productName")}</th>
                  <th className="px-4 py-3">{t("quantity")}</th>
                  <th className="px-4 py-3">{t("price")}</th>
                  <th className="px-4 py-3">{t("districtLabel")}</th>
                  <th className="px-4 py-3">{t("status")}</th>
                  <th className="px-4 py-3 text-right">{t("edit")}</th>
                </tr>
              </thead>
              <tbody>
                {mine.map((p) => {
                  const img = resolveProductImage(p);
                  return (
                    <tr key={p.id} className="border-b border-line last:border-0 dark:border-nightline">
                      <td className="px-4 py-3">
                        <Link to={`/marketplace/${p.id}`} className="flex items-center gap-3 font-bold hover:text-ghorange">
                          {img ? (
                            <img src={img} alt="" className="h-11 w-11 shrink-0 rounded-xl object-cover" />
                          ) : (
                            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-mint text-xl">🥬</span>
                          )}
                          <span className="min-w-0 truncate">{displayName(p.name, lang)}</span>
                        </Link>
                      </td>
                      <td className="px-4 py-3">
                        {fmtNum(p.quantity)} {unitLabel(p.unit, lang)}
                      </td>
                      <td className="px-4 py-3 font-bold">৳{fmtNum(p.price_per_unit)}</td>
                      <td className="px-4 py-3">{p.district}</td>
                      <td className="px-4 py-3">
                        <ProductStatusBadge status={p.status} />
                        {/* v7.31: a rejected/restricted post shows the
                            admin's feedback here, so the farmer knows
                            what to fix before re-submitting. */}
                        {p.moderation_note && (p.status === "rejected" || p.status === "restricted" || p.status === "hidden") && (
                          <p className="mt-1 max-w-56 text-xs text-muted dark:text-nightmuted">
                            {t("moderationNoteTitle")}: {p.moderation_note}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1">
                          <button
                            type="button"
                            aria-label={t("edit")}
                            onClick={() => setEditing(p)}
                            className="rounded-full p-2 text-muted hover:bg-cream hover:text-ink dark:text-nightmuted dark:hover:bg-white/10 dark:hover:text-[#EDEBE3]"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            aria-label={t("delete")}
                            onClick={() => setDeleting(p)}
                            className="rounded-full p-2 text-muted hover:bg-cream hover:text-red-700 dark:text-nightmuted dark:hover:bg-white/10 dark:hover:text-red-400"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <Modal open={!!editing} onClose={() => setEditing(null)} title={t("editListing")} wide>
        {editing && <ListingForm product={editing} onDone={() => setEditing(null)} />}
      </Modal>
      <Modal open={!!deleting} onClose={() => setDeleting(null)} title={t("delete")}>
        <p className="text-sm text-muted dark:text-nightmuted">{t("deleteListingConfirm")}</p>
        <p className="mt-2 font-bold">{deleting ? displayName(deleting.name, lang) : ""}</p>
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
