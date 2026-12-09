import { NavLink } from "react-router-dom";
import {
  LayoutDashboard,
  Store,
  Sprout,
  ClipboardList,
  LineChart,
  Handshake,
  Package,
  MessageSquareHeart,
  ShieldCheck,
  Users,
  Database,
  ScrollText,
  PackageCheck,
  PackageSearch,
  ClipboardCheck,
  Tags,
  Car,
  CloudSun,
  MessageSquare,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useLang } from "../../i18n/LanguageContext";
import type { Role } from "../../services/api";

export interface NavEntry {
  to: string;
  labelKey: string;
  icon: LucideIcon;
  roles?: Role[];
  end?: boolean;
  /** Unread count badge, attached by AppLayout (messages only). */
  badge?: number;
}

/** Top-only navigation (v7 — the left sidebar is gone, GhorerBazar-style).
 *  One flat, role-filtered list; the AppLayout renders it as a scrollable
 *  dark-green row under the header, the mobile drawer as a plain link list.
 *  Every entry must have a real route. */
export const NAV_ENTRIES: NavEntry[] = [
  // v7.14 (Maruf, 4 Dec): /admin (ড্যাশবোর্ড) is FIRST in the admin nav —
  // the entry is admin-only, so moving it to the top of this list moves
  // it for the admin role alone; every other role's order is untouched.
  { to: "/admin", labelKey: "navAdmin", icon: ShieldCheck, roles: ["admin"], end: true },
  // v7.12 (Maruf, 4 Dec): /dashboard is NOT in the admin nav — for an
  // admin the Dashboard page redirects to /admin, so the two entries
  // landed on the same page (a duplicate for that role).
  { to: "/dashboard", labelKey: "dashboard", icon: LayoutDashboard, end: true, roles: ["farmer", "buyer", "transporter"] },
  // v7.27 (Maruf, 7 Dec — v7.26 regression): /marketplace (বাজার) and
  // /prices (বাজারদর) are BACK in the logged-in role navs, in their
  // v7.25 positions. The v7.26 "move to footer" instruction was about
  // the GUEST homepage header only, but it was over-applied to the role
  // navs too. The footer KEEPS both links as well (guests need them
  // there) — this restoration overrides the no-duplicate rule for
  // these two links, at Maruf's explicit request.
  { to: "/marketplace", labelKey: "navMarket", icon: Store },
  // v7.13 (Maruf, 4 Dec): /matches is NOT in the admin nav — an admin
  // has no use for Smart Matches. Every other role keeps it as before.
  { to: "/matches", labelKey: "navMatches", icon: Handshake, roles: ["farmer", "buyer", "transporter"] },
  { to: "/prices", labelKey: "navPrices", icon: LineChart },
  { to: "/weather", labelKey: "navWeather", icon: CloudSun },
  { to: "/orders", labelKey: "navOrders", icon: Package },
  // v7.12 (Maruf, 4 Dec): /offers is farmer/buyer-only — the route guard
  // shows admin a forbidden page, so the entry must not appear in the
  // admin nav (it was listed for every role before).
  { to: "/offers", labelKey: "navOffers", icon: ClipboardList, roles: ["farmer", "buyer"] },
  // v7.21 (SQA, 5 Dec — transporter had no messaging access at all):
  // transporters message the buyer/farmer of their assigned deliveries,
  // so /messages is in the transporter nav too. It is the single entry
  // point — no other chrome links to it for this role.
  { to: "/messages", labelKey: "navMessages", icon: MessageSquare, roles: ["farmer", "buyer", "transporter"] },
  { to: "/farms", labelKey: "navFarms", icon: Sprout, roles: ["farmer"] },
  // v7.8 (Maruf, 3 Dec): /listings/mine (আমার পণ্য) and /listings/new
  // (নতুন পণ্য) are GONE from the farmer nav on purpose — the farmer
  // dashboard itself owns both (its "My products" section has a "view
  // all" link to /listings/mine, and its header + empty-state buttons
  // open /listings/new), so the nav copies were pure duplicates.
  // v7.9 (Maruf, 3 Dec): /verify (ব্যাচ যাচাই), /quality (মান যাচাই) and
  // /batches (ব্যাচ) are GONE from the whole webapp — pages, routes and
  // nav entries all deleted; the backend endpoints stay dormant.
  // v7.12 (Maruf, 4 Dec): /logistics (রুট পরিকল্পনা) is GONE the same
  // way — nav entry, landing teaser, page, route and client code all
  // deleted; the backend /logistics endpoints stay dormant.
  { to: "/deliveries", labelKey: "navDeliveries", icon: PackageCheck, roles: ["transporter"] },
  { to: "/vehicles", labelKey: "navVehicles", icon: Car, roles: ["transporter"] },
  { to: "/assistant", labelKey: "navAssistant", icon: MessageSquareHeart },
  { to: "/admin/users", labelKey: "navAdminUsers", icon: Users, roles: ["admin"] },
  // v7.30 (Maruf, 8 Dec): /admin/categories existed since v7.29 but
  // had NO nav entry, so Maruf could not find it — this is its single
  // entry point (admin-only, like the other admin links here).
  { to: "/admin/categories", labelKey: "navCategories", icon: Tags, roles: ["admin"] },
  // v7.31 (Maruf, 8 Dec): /admin/approvals is the post-moderation
  // queue (approve/reject/hide/restrict/delete) — admin-only, single
  // entry point, same pattern as categories above.
  { to: "/admin/approvals", labelKey: "navApprovals", icon: ClipboardCheck, roles: ["admin"] },
  { to: "/admin/data-sources", labelKey: "navDataSources", icon: Database, roles: ["admin"] },
  { to: "/admin/audit-logs", labelKey: "navAuditLogs", icon: ScrollText, roles: ["admin"] },
  { to: "/admin/delivery-partners", labelKey: "navDeliveryPartners", icon: PackageSearch, roles: ["admin"] },
];

export function navForRole(role: Role | undefined): NavEntry[] {
  if (!role) return NAV_ENTRIES.filter((e) => !e.roles);
  return NAV_ENTRIES.filter((e) => !e.roles || e.roles.includes(role));
}

/** Horizontal top nav row (GhorerBazar dark-green category bar): text
 *  links, horizontally scrollable on small screens, active link gets the
 *  filled pill. No icons — the row is dense enough without them. */
export function TopNav({ entries }: { entries: NavEntry[] }) {
  const { t } = useLang();
  return (
    <nav aria-label={t("navMenu")} className="no-scrollbar flex items-center gap-1 overflow-x-auto bg-navgreen px-3 sm:px-6">
      {entries.map((e) => (
        <NavLink
          key={e.to}
          to={e.to}
          end={e.end}
          className={({ isActive }) =>
            `flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-2.5 text-sm font-bold transition ${
              isActive ? "bg-white/15 text-white" : "text-white/85 hover:bg-white/10 hover:text-white"
            }`
          }
        >
          {t(e.labelKey)}
          {e.badge ? (
            <span className="grid h-5 min-w-5 place-items-center rounded-full bg-marigold px-1.5 text-[11px] font-extrabold text-[#2e2110]">
              {e.badge > 99 ? "99+" : e.badge}
            </span>
          ) : null}
        </NavLink>
      ))}
    </nav>
  );
}
