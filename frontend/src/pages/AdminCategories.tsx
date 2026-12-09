import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, Pencil, PlusCircle, Trash2, X } from "lucide-react";
import { categoriesApi, type Category } from "../services/api";
import { useCategories } from "../hooks/useCategories";
import { CATEGORY_BUCKETS } from "../utils/crops";
import { useLang } from "../i18n/LanguageContext";
import { useToast } from "../contexts/ToastContext";
import { apiErrorMessage } from "../utils/format";
import { Button, Card, EmptyState, ErrorState, PageHeader, Spinner } from "../components/ui/core";
import { Field, Input } from "../components/ui/fields";
import { Badge, Modal } from "../components/ui/misc";
import { Pagination } from "../components/ui/Pagination";

const PAGE_SIZE = 10; // v7.33: admin lists paginate 10/page.

/** v7.29 (Maruf, 8 Dec): the admin manages categories here — create,
 *  rename and delete. The four built-in categories (সবজি/ফল/শস্য/
 *  অন্যান্য) are structural — the bar buckets are keyed by their
 *  names — so their edit/delete buttons stay disabled (the backend
 *  blocks them too). A category that still holds products cannot be
 *  deleted: the backend answers 409 with the product count, shown as
 *  a toast — the admin moves those products first (product form's
 *  live category list), then deletes. Every mutation invalidates the
 *  shared ["categories"] key, so the bar, dropdowns, filters and the
 *  product form pick the change up immediately. */
export function AdminCategoriesPage() {
  const { t, fmtNum } = useLang();
  const { toast } = useToast();
  const qc = useQueryClient();
  const q = useCategories();
  const [name, setName] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingName, setEditingName] = useState("");
  const [deleting, setDeleting] = useState<Category | null>(null);
  const [page, setPage] = useState(1);

  // v7.33: paginate only this admin list — the shared ["categories"]
  // query (bar/dropdowns/filters/product picker) stays whole.
  const all = q.data ?? [];
  const totalPages = Math.max(1, Math.ceil(all.length / PAGE_SIZE));
  const pageItems = all.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  // After a delete shrinks the list, never strand the admin on an
  // empty page.
  useEffect(() => {
    if (q.isSuccess && page > totalPages) setPage(totalPages);
  }, [q.isSuccess, page, totalPages]);

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["categories"] });
    qc.invalidateQueries({ queryKey: ["products"] });
  };

  const createMutation = useMutation({
    mutationFn: () => categoriesApi.create(name.trim()),
    onSuccess: () => {
      toast(t("categoryCreated"), "success");
      setName("");
      // New categories append at the end — jump to the last page so
      // the admin sees the one they just created.
      setPage(Math.max(1, Math.ceil((all.length + 1) / PAGE_SIZE)));
      invalidate();
    },
    onError: (e) => toast(apiErrorMessage(e, t), "error"),
  });

  const renameMutation = useMutation({
    mutationFn: ({ id, newName }: { id: number; newName: string }) =>
      categoriesApi.rename(id, newName),
    onSuccess: () => {
      toast(t("categoryRenamed"), "success");
      setEditingId(null);
      invalidate();
    },
    onError: (e) => toast(apiErrorMessage(e, t), "error"),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => categoriesApi.remove(id),
    onSuccess: () => {
      toast(t("categoryDeleted"), "success");
      setDeleting(null);
      invalidate();
    },
    onError: (e) => toast(apiErrorMessage(e, t), "error"),
  });

  const isBuiltin = (c: Category) => c.name in CATEGORY_BUCKETS;

  return (
    <div>
      <PageHeader title={t("adminCategoriesTitle")} sub={t("adminCategoriesSub")} />
      <Card className="p-5">
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) createMutation.mutate();
          }}
        >
          <div className="min-w-52 flex-1">
            <Field label={t("categoryName")}>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t("categoryNamePlaceholder")}
                maxLength={80}
              />
            </Field>
          </div>
          <Button type="submit" loading={createMutation.isPending} disabled={!name.trim()}>
            <PlusCircle className="h-4 w-4" /> {t("addCategory")}
          </Button>
        </form>
      </Card>

      <Card className="mt-6 p-5">
        <h2 className="font-display text-lg font-extrabold text-forest dark:text-paper">
          {t("categories")}
        </h2>
        {q.isLoading && <Spinner label={t("loading")} />}
        {q.isError && <ErrorState message={apiErrorMessage(q.error, t)} onRetry={() => q.refetch()} />}
        {q.isSuccess && q.data.length === 0 && <EmptyState title={t("noResults")} />}
        {q.isSuccess && q.data.length > 0 && (
          <ul className="mt-3 divide-y divide-border">
            {pageItems.map((c) => (
              <li key={c.id} className="flex items-center gap-3 py-2.5">
                {editingId === c.id ? (
                  <>
                    <Input
                      value={editingName}
                      onChange={(e) => setEditingName(e.target.value)}
                      maxLength={80}
                      aria-label={t("categoryName")}
                      className="min-w-0 flex-1"
                    />
                    <Button
                      size="sm"
                      loading={renameMutation.isPending}
                      disabled={!editingName.trim() || editingName.trim() === c.name}
                      onClick={() => renameMutation.mutate({ id: c.id, newName: editingName.trim() })}
                    >
                      <Check className="h-4 w-4" /> {t("save")}
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setEditingId(null)}>
                      <X className="h-4 w-4" /> {t("cancel")}
                    </Button>
                  </>
                ) : (
                  <>
                    <span className="min-w-0 flex-1 truncate font-bold text-ink dark:text-paper">
                      {c.name}
                    </span>
                    {isBuiltin(c) && (
                      <Badge>{t("categoryBuiltin")}</Badge>
                    )}
                    <span className="shrink-0 text-sm text-muted dark:text-nightmuted">
                      {t("categoryProductCount", { count: fmtNum(c.product_count ?? 0, 0) })}
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={isBuiltin(c)}
                      title={isBuiltin(c) ? t("categoryBuiltinHint") : t("edit")}
                      onClick={() => {
                        setEditingId(c.id);
                        setEditingName(c.name);
                      }}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={isBuiltin(c)}
                      title={isBuiltin(c) ? t("categoryBuiltinHint") : t("delete")}
                      onClick={() => setDeleting(c)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
        {q.isSuccess && q.data.length > 0 && (
          <Pagination
            page={page}
            totalPages={totalPages}
            total={all.length}
            pageSize={PAGE_SIZE}
            onPageChange={setPage}
          />
        )}
      </Card>

      <Modal open={!!deleting} onClose={() => setDeleting(null)} title={t("delete")}>
        <p className="px-5 py-4 text-sm text-ink dark:text-paper">
          {t("categoryDeleteConfirm", { name: deleting?.name ?? "" })}
        </p>
        {(deleting?.product_count ?? 0) > 0 && (
          <p className="px-5 pb-2 text-sm font-bold text-marigold">
            {t("categoryDeleteBlocked", { count: fmtNum(deleting?.product_count ?? 0, 0) })}
          </p>
        )}
        <div className="flex justify-end gap-3 px-5 pb-5">
          <Button variant="secondary" onClick={() => setDeleting(null)}>
            {t("cancel")}
          </Button>
          <Button
            variant="danger"
            loading={deleteMutation.isPending}
            onClick={() => deleting && deleteMutation.mutate(deleting.id)}
          >
            {t("delete")}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
