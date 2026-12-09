import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgeCheck, Search, Users } from "lucide-react";
import { adminApi } from "../services/api";
import { useLang } from "../i18n/LanguageContext";
import { districtName } from "../utils/crops";
import { roleLabel, displayUserName } from "../utils/roles";
import { useToast } from "../contexts/ToastContext";
import { apiErrorMessage } from "../utils/format";
import { Button, EmptyState, ErrorState, PageHeader, Spinner } from "../components/ui/core";
import { Input, Select } from "../components/ui/fields";
import { Badge } from "../components/ui/misc";
import { Pagination } from "../components/ui/Pagination";

const PAGE_SIZE = 10; // v7.33: admin tables paginate 10/page, visibly.

export function AdminUsersPage() {
  const { t, fmtDate, lang } = useLang();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [role, setRole] = useState("");
  const [page, setPage] = useState(1);

  const q = useQuery({
    queryKey: ["admin-users", search, role, page],
    queryFn: () =>
      adminApi.users({ search: search || undefined, role: role || undefined, page, page_size: PAGE_SIZE }),
    retry: false,
  });

  const verifyMutation = useMutation({
    mutationFn: ({ id, verified }: { id: number; verified: boolean }) => adminApi.verifyUser(id, verified),
    onSuccess: () => {
      toast(t("userVerified"), "success");
      qc.invalidateQueries({ queryKey: ["admin-users"] });
    },
    onError: (e) => toast(apiErrorMessage(e, t), "error"),
  });

  const raw = q.data;
  const users = Array.isArray(raw) ? raw : raw?.items || [];
  const total = Array.isArray(raw) ? raw.length : raw?.total || 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  // Never strand the admin on an empty page if the list shrinks.
  useEffect(() => {
    if (q.isSuccess && page > totalPages) setPage(totalPages);
  }, [q.isSuccess, page, totalPages]);

  return (
    <div>
      <PageHeader title={t("usersTitle")} sub={t("adminSub")} />
      <div className="mb-5 grid gap-3 sm:grid-cols-[1fr_180px]">
        <div className="relative min-w-0">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder={t("searchUsers")}
            aria-label={t("searchUsers")}
            className="pl-10"
          />
        </div>
        <Select
          value={role}
          onChange={(e) => {
            setRole(e.target.value);
            setPage(1);
          }}
          aria-label={t("filterRole")}
        >
          <option value="">{t("filterRole")}:{" "}{t("all")}</option>
          <option value="farmer">{t("roleFarmer")}</option>
          <option value="buyer">{t("roleBuyer")}</option>
          <option value="transporter">{t("roleTransporter")}</option>
          <option value="admin">{t("roleAdmin")}</option>
        </Select>
      </div>
      {q.isLoading && <Spinner label={t("loading")} />}
      {q.isError && <ErrorState message={apiErrorMessage(q.error, t)} onRetry={() => q.refetch()} />}
      {q.isSuccess && users.length === 0 && (
        <EmptyState icon={<Users className="h-10 w-10 text-leaf" />} title={t("noResults")} />
      )}
      {q.isSuccess && users.length > 0 && (
        <>
          <div className="overflow-hidden rounded-3xl border border-line bg-white shadow-card dark:border-nightline dark:bg-nightcard dark:shadow-none">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead>
                  <tr className="border-b border-line bg-cream text-xs uppercase tracking-wide text-muted dark:border-nightline dark:bg-white/5 dark:text-nightmuted">
                    <th className="px-4 py-3">{t("fullName")}</th>
                    <th className="px-4 py-3">{t("email")}</th>
                    <th className="px-4 py-3">{t("role")}</th>
                    <th className="px-4 py-3">{t("districtLabel")}</th>
                    {/* SQA, 4 Dec: this column reads is_verified — the ADMIN-set
                        seller badge — not the email-verification state the
                        banner reads, so the header now says so. Demo
                        accounts were never admin-verified, which is why
                        every row shows "যাচাই হয়নি". */}
                    <th className="px-4 py-3">{t("adminVerifyHeader")}</th>
                    <th className="px-4 py-3">{t("memberSince")}</th>
                    <th className="px-4 py-3 text-right">{t("edit")}</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id} className="border-b border-line last:border-0">
                      {/* v7.24: the stored name "Transporter"/"Admin"
                          rendered raw in the users table — Bangla role
                          label instead; real names pass through. */}
                      <td className="px-4 py-3 font-bold">{displayUserName(u.name, u.role, t)}</td>
                      <td className="px-4 py-3 text-muted dark:text-nightmuted">{u.email}</td>
                      {/* D7 (SQA, 4 Dec): role codes + district names are
                          stored in English — display them through the
                          dictionary in the Bangla UI, never raw. */}
                      <td className="px-4 py-3">{roleLabel(t, u.role)}</td>
                      <td className="px-4 py-3">{districtName(u.district, lang) || "—"}</td>
                      {/* v7.23 (SQA, 6 Dec): is_verified is the admin-set
                          SELLER badge — it applies to farmers only.
                          Buyers and transporters are not sellers, so the
                          column showed them a misleading "যাচাই হয়নি"
                          even though there is nothing to verify about
                          them. Only farmer rows get the badge + toggle;
                          every other role gets "—" (admin rows already
                          did since v7.20). */}
                      <td className="px-4 py-3">
                        {u.role !== "farmer" ? (
                          <span className="text-muted dark:text-nightmuted">—</span>
                        ) : u.is_verified ? (
                          <Badge tone="green">
                            <BadgeCheck className="h-3.5 w-3.5" /> {t("verifiedBadge")}
                          </Badge>
                        ) : (
                          <Badge tone="gray">{t("notVerified")}</Badge>
                        )}
                      </td>
                      {/* v7.20 (SQA, 5 Dec): Hind Siliguri's Bangla digits
                          are thin strokes — in nightmuted at text-sm they
                          read dim in dark mode (the leading "৫" was barely
                          visible). Date cells use the brighter paper/80
                          in dark mode; light mode keeps muted. */}
                      <td className="px-4 py-3 text-muted dark:text-paper/80">{u.created_at ? fmtDate(u.created_at) : "—"}</td>
                      <td className="px-4 py-3 text-right">
                        {u.role === "farmer" && (
                          <Button
                            variant="secondary"
                            size="sm"
                            loading={verifyMutation.isPending}
                            onClick={() => verifyMutation.mutate({ id: u.id, verified: !u.is_verified })}
                          >
                            {u.is_verified ? t("unverifyUser") : t("verifyUser")}
                          </Button>
                        )}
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
            pageSize={PAGE_SIZE}
            onPageChange={setPage}
          />
        </>
      )}
    </div>
  );
}
