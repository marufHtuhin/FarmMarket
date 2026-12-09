import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Bell, ChevronDown, LogOut, User } from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import { useLang } from "../../i18n/LanguageContext";
import { displayUserName } from "../../utils/roles";
import { notificationsApi } from "../../services/api";

/** Avatar + profile dropdown (name/email/role, Profile, Logout) and the
 *  Notifications bell with its unread badge. Shared by AppLayout and
 *  PublicLayout (v7.8) — a logged-in user must see the same top-right
 *  profile menu on EVERY page, including the public homepage, not only
 *  inside the app shell. NO DUPLICATE NAV: Profile lives only here, and
 *  Notifications only on the bell — neither appears in any nav row,
 *  drawer or bottom bar. */
export function UserMenu() {
  const { user, logout } = useAuth();
  const { t } = useLang();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  if (!user) return null;
  // v7.23: a stored name that IS the role word ("Transporter", "Admin")
  // renders as the Bangla role label in the header, not Latin.
  const shownName = displayUserName(user.name, user.role, t);
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex items-center gap-2 rounded-full border border-line bg-white py-1.5 pl-1.5 pr-3 text-sm font-bold text-ink hover:border-leaf dark:border-nightline dark:bg-nightcard dark:text-[#EDEBE3]"
      >
        <span className="grid h-8 w-8 place-items-center rounded-full bg-leaf text-sm font-extrabold text-white">
          {shownName.charAt(0).toUpperCase()}
        </span>
        <span className="hidden max-w-[140px] truncate sm:block">{shownName}</span>
        <ChevronDown className="h-4 w-4 text-muted" />
      </button>
      {open && (
        <>
          <button type="button" aria-label={t("gb_closeMenu")} className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-20 mt-2 w-56 overflow-hidden rounded-2xl border border-line bg-white shadow-lift dark:border-nightline dark:bg-nightcard">
            <div className="border-b border-line px-4 py-3 dark:border-nightline">
              <p className="truncate text-sm font-bold dark:text-[#EDEBE3]">{shownName}</p>
              <p className="truncate text-xs text-muted dark:text-nightmuted">{user.email}</p>
              <p className="mt-1 text-xs font-semibold capitalize text-leaf">{t(`role${user.role[0].toUpperCase()}${user.role.slice(1)}`)}</p>
            </div>
            <Link
              to="/profile"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 px-4 py-3 text-sm font-semibold hover:bg-cream dark:text-[#EDEBE3] dark:hover:bg-white/10"
            >
              <User className="h-4 w-4" /> {t("navProfile")}
            </Link>
            <button
              type="button"
              onClick={async () => {
                setOpen(false);
                await logout();
                navigate("/login");
              }}
              className="flex w-full items-center gap-2 px-4 py-3 text-sm font-semibold text-red-700 hover:bg-cream dark:text-red-400 dark:hover:bg-white/10"
            >
              <LogOut className="h-4 w-4" /> {t("logout")}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

export function NotificationBell() {
  const { user } = useAuth();
  const { t } = useLang();
  const { data } = useQuery({
    queryKey: ["notifications"],
    queryFn: notificationsApi.list,
    enabled: !!user,
    staleTime: 60_000,
    retry: false,
  });
  const unread = (data || []).filter((n) => !n.is_read).length;
  return (
    <Link
      to="/notifications"
      aria-label={t("gb_notifications")}
      className="relative grid h-10 w-10 place-items-center rounded-full border border-line bg-white text-ink hover:border-leaf dark:border-nightline dark:bg-nightcard dark:text-[#EDEBE3] dark:hover:border-leaf"
    >
      <Bell className="h-5 w-5" />
      {unread > 0 && (
        <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-marigold px-1 text-[10px] font-extrabold text-[#2e2110]">
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </Link>
  );
}
