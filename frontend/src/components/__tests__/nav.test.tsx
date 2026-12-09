import { describe, expect, it } from "vitest";
import { navForRole } from "../layout/nav";
import { newBn, newEn } from "../../i18n/dictionary";

function tos(role: Parameters<typeof navForRole>[0]) {
  return navForRole(role).map((e) => e.to);
}

describe("navForRole", () => {
  it("v7.12: admin nav has no duplicates or dead ends", () => {
    const entries = tos("admin");
    // /dashboard redirects to /admin for admins (same destination), and
    // /offers is farmer/buyer-only (route guard shows forbidden) — both
    // must stay out of the admin nav.
    expect(entries).not.toContain("/dashboard");
    expect(entries).not.toContain("/offers");
    // /logistics (route planning) is gone from the whole webapp.
    expect(entries).not.toContain("/logistics");
    // Admin-only pages stay.
    for (const to of ["/admin", "/admin/users", "/admin/categories", "/admin/data-sources", "/admin/audit-logs", "/admin/delivery-partners"]) {
      expect(entries).toContain(to);
    }
    // Each destination appears exactly once.
    expect(new Set(entries).size).toBe(entries.length);
  });

  it("v7.13: admin nav drops smart matches and renames admin to dashboard", () => {
    const entries = tos("admin");
    // Admin has no use for Smart Matches.
    expect(entries).not.toContain("/matches");
    // /admin still links to /admin (the admin dashboard itself) — the old
    // /dashboard route stays out, it redirects to /admin for admins.
    expect(entries).not.toContain("/dashboard");
    // v7.27 (Maruf, 7 Dec — v7.26 regression): বাজার + বাজারদর are back
    // in the role navs, in their v7.25 positions.
    // v7.14: ড্যাশবোর্ড comes first, then the rest in the old order.
    // v7.31: /admin/approvals sits right after /admin/categories.
    expect(entries).toEqual([
      "/admin", "/marketplace", "/prices", "/weather", "/orders", "/assistant",
      "/admin/users", "/admin/categories", "/admin/approvals", "/admin/data-sources", "/admin/audit-logs",
      "/admin/delivery-partners",
    ]);
  });

  it("v7.31: admin nav links to /admin/approvals (post-moderation queue)", () => {
    // Maruf, 8 Dec: the approvals queue is the admin's entry point for
    // approving/rejecting/hiding/restricting farmer posts — admin-only.
    const adminEntry = navForRole("admin").find((e) => e.to === "/admin/approvals");
    expect(adminEntry).toBeDefined();
    expect(adminEntry?.labelKey).toBe("navApprovals");
    expect(newBn.navApprovals).toBe("অনুমোদন");
    expect(newEn.navApprovals).toBe("Approvals");
    // No other role gets the approvals entry.
    for (const role of ["farmer", "buyer", "transporter"] as const) {
      expect(navForRole(role).some((e) => e.to === "/admin/approvals")).toBe(false);
    }
  });

  it("v7.30: admin nav links to /admin/categories (v7.29 shipped the page with no entry)", () => {
    // Maruf, 8 Dec: the categories page existed at /admin/categories
    // since v7.29 but nothing linked to it, so he could not find it.
    const adminEntry = navForRole("admin").find((e) => e.to === "/admin/categories");
    expect(adminEntry).toBeDefined();
    expect(adminEntry?.labelKey).toBe("navCategories");
    expect(newBn.navCategories).toBe("ক্যাটাগরি");
    expect(newEn.navCategories).toBe("Categories");
    // It sits with the other admin management links, right after users.
    const admin = tos("admin");
    expect(admin.indexOf("/admin/categories")).toBe(admin.indexOf("/admin/users") + 1);
    // Admin-only: no other role (and no guest) sees it.
    for (const role of ["farmer", "buyer", "transporter"] as const) {
      expect(tos(role)).not.toContain("/admin/categories");
    }
    expect(tos(undefined)).not.toContain("/admin/categories");
  });

  it("v7.13: smart matches stays for every other role; admin entry is labelled dashboard", () => {
    for (const role of ["farmer", "buyer", "transporter"] as const) {
      expect(tos(role)).toContain("/matches");
    }
    // Guests lose it too: /matches needs a login (ProtectedRoute), so
    // showing it in the public nav was a dead end that bounced to /login.
    expect(tos(undefined)).not.toContain("/matches");
    const adminEntry = navForRole("admin").find((e) => e.to === "/admin");
    expect(adminEntry?.labelKey).toBe("navAdmin");
    expect(newBn.navAdmin).toBe("ড্যাশবোর্ড");
    expect(newEn.navAdmin).toBe("Dashboard");
  });

  it("v7.12: route planning is gone for every role", () => {
    for (const role of ["farmer", "buyer", "transporter", "admin"] as const) {
      expect(tos(role)).not.toContain("/logistics");
    }
    expect(tos(undefined)).not.toContain("/logistics");
  });

  it("v7.27: marketplace and prices are back in the logged-in role navs (v7.26 regression)", () => {
    // Maruf, 7 Dec: the v7.26 footer move was about the GUEST header
    // only — the logged-in navs lost বাজার + বাজারদর by mistake.
    // Every logged-in role has both, in their v7.25 positions: বাজার
    // right after ড্যাশবোর্ড, বাজারদর right after স্মার্ট ম্যাচ.
    for (const role of ["farmer", "buyer", "transporter"] as const) {
      const entries = tos(role);
      expect(entries).toContain("/marketplace");
      expect(entries).toContain("/prices");
      expect(entries.indexOf("/marketplace")).toBe(entries.indexOf("/dashboard") + 1);
      expect(entries.indexOf("/prices")).toBe(entries.indexOf("/matches") + 1);
    }
    const admin = tos("admin");
    expect(admin).toContain("/marketplace");
    expect(admin).toContain("/prices");
    expect(admin.indexOf("/marketplace")).toBe(admin.indexOf("/admin") + 1);
    // The guest header stays clean (category bar + footer own these
    // links for guests) — but navForRole(undefined) is only ever
    // rendered for logged-in users, so its entries are untouched.
  });

  it("keeps the role-owned entries each role needs", () => {
    expect(tos("farmer")).toContain("/dashboard");
    expect(tos("farmer")).toContain("/farms");
    expect(tos("farmer")).toContain("/offers");
    expect(tos("buyer")).toContain("/dashboard");
    expect(tos("buyer")).toContain("/offers");
    expect(tos("transporter")).toContain("/deliveries");
    expect(tos("transporter")).toContain("/vehicles");
    expect(tos("transporter")).toContain("/dashboard");
    expect(tos("buyer")).not.toContain("/admin");
    expect(tos("farmer")).not.toContain("/admin");
  });
});
