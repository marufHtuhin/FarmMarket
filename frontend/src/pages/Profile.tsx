import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { BadgeCheck, LogOut, User } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { useLang } from "../i18n/LanguageContext";
import { districtName, upazilaName } from "../utils/crops";
import { farmsApi } from "../services/api";
import { roleLabel, displayUserName } from "../utils/roles";
import { Button, LinkButton, Card, PageHeader } from "../components/ui/core";
import { Badge } from "../components/ui/misc";
import { LanguageToggle } from "../components/layout/brand";

export function ProfilePage() {
  const { t, fmtDate, lang } = useLang();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  // Defect 5 (SQA, 5 Dec): demo farmers have no upazila on the user
  // row, so the profile showed "—" while their farms list
  // "Gazipur Sadar" / "Kapasia". Fall back to the first farm's upazila.
  const farmsQ = useQuery({
    queryKey: ["farms"],
    queryFn: farmsApi.list,
    retry: false,
    enabled: !!user && user.role === "farmer",
  });
  const upazila = user?.upazila || farmsQ.data?.find((f) => f.upazila)?.upazila;

  if (!user) return null;
  // v7.23: role-word stored name ("Transporter") -> Bangla role label.
  const shownName = displayUserName(user.name, user.role, t);

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t("profileTitle")} />
      <Card className="p-6">
        <div className="flex items-center gap-4">
          <span className="grid h-16 w-16 place-items-center rounded-full bg-leaf font-display text-2xl font-extrabold text-white">
            {shownName.charAt(0).toUpperCase()}
          </span>
          <div className="min-w-0">
            <h2 className="truncate font-display text-xl font-extrabold text-forest dark:text-paper">{shownName}</h2>
            <p className="truncate text-sm text-muted dark:text-nightmuted">{user.email}</p>
            <p className="mt-1">
              {user.is_verified ? (
                <Badge tone="green">
                  <BadgeCheck className="h-3.5 w-3.5" /> {t("verifiedBadge")}
                </Badge>
              ) : (
                <Badge tone="gray">{t("notVerified")}</Badge>
              )}
            </p>
          </div>
        </div>
        <dl className="mt-6 grid gap-3 text-sm sm:grid-cols-2">
          <div className="rounded-2xl bg-cream px-4 py-3 dark:bg-white/10">
            <dt className="text-xs text-muted dark:text-nightmuted">{t("role")}</dt>
            {/* D7 (SQA, 4 Dec): the stored role code is English — show
                the Bangla label, and the district in Bangla too. */}
            <dd className="font-bold">{roleLabel(t, user.role)}</dd>
          </div>
          <div className="rounded-2xl bg-cream px-4 py-3 dark:bg-white/10">
            <dt className="text-xs text-muted dark:text-nightmuted">{t("phone")}</dt>
            <dd className="font-bold">{user.phone || "—"}</dd>
          </div>
          <div className="rounded-2xl bg-cream px-4 py-3 dark:bg-white/10">
            <dt className="text-xs text-muted dark:text-nightmuted">{t("district")}</dt>
            <dd className="font-bold">{districtName(user.district, lang) || "—"}</dd>
          </div>
          <div className="rounded-2xl bg-cream px-4 py-3 dark:bg-white/10">
            <dt className="text-xs text-muted dark:text-nightmuted">{t("upazila")}</dt>
            <dd className="font-bold">{upazila ? upazilaName(upazila, lang) : "—"}</dd>
          </div>
          {user.business_name && (
            <div className="rounded-2xl bg-cream px-4 py-3 dark:bg-white/10">
              <dt className="text-xs text-muted dark:text-nightmuted">{t("business")}</dt>
              <dd className="font-bold">{user.business_name}</dd>
            </div>
          )}
          {user.created_at && (
            <div className="rounded-2xl bg-cream px-4 py-3 dark:bg-white/10">
              <dt className="text-xs text-muted dark:text-nightmuted">{t("memberSince")}</dt>
              <dd className="font-bold">{fmtDate(user.created_at)}</dd>
            </div>
          )}
        </dl>
      </Card>

      <Card className="mt-5 p-6">
        <h2 className="font-display text-lg font-extrabold text-forest dark:text-paper">{t("accountSettings")}</h2>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm font-bold">{t("changeLanguage")}</span>
          <LanguageToggle />
        </div>
        <div className="mt-5 flex flex-wrap gap-3 border-t border-line pt-5">
          <LinkButton to="/dashboard" variant="secondary">
            <User className="h-4 w-4" /> {t("dashboard")}
          </LinkButton>
          <Button
            variant="danger"
            onClick={async () => {
              await logout();
              navigate("/login");
            }}
          >
            <LogOut className="h-4 w-4" /> {t("logout")}
          </Button>
        </div>
      </Card>
    </div>
  );
}
