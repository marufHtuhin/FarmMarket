import { test, expect, type Page } from "@playwright/test";
import { DEMO, clearSession } from "./helpers";

/** v7.30 (Maruf, 8 Dec): /admin/categories shipped in v7.29 with no nav
 *  entry, so the admin could not find it. The admin nav is now its single
 *  entry point; no other role sees it.
 *  NOTE: this spec runs in the default Bangla UI on purpose — Maruf uses
 *  Bangla, so the nav link is asserted as "ক্যাটাগরি". The shared login()
 *  helper needs English labels, so this spec logs in with Bangla labels. */
async function loginBn(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel(/ইমেইল/).fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.locator("form button[type='submit']").click();
  await expect(page).not.toHaveURL(/\/login/);
  await page.waitForLoadState("networkidle");
}

test("v7.30: admin nav links to categories; buyer nav has no such link", async ({ page }) => {
  // Admin: the top nav shows ক্যাটাগরি; clicking it lands on the page.
  await loginBn(page, DEMO.admin.email, DEMO.admin.password);
  await page.goto("/admin");
  const adminNavLink = page.locator("nav").getByRole("link", { name: "ক্যাটাগরি" });
  await expect(adminNavLink).toHaveCount(1);
  await adminNavLink.click();
  await expect(page).toHaveURL(/\/admin\/categories/);
  await expect(page.getByText("ক্যাটাগরি পরিচালনা")).toBeVisible();
  await page.screenshot({ path: "/home/hatch/workspace/your_files/farmmarket/shots-v730/01-admin-nav-categories.png" });

  // Buyer: no ক্যাটাগরি link anywhere in the nav.
  await clearSession(page);
  await loginBn(page, DEMO.buyer.email, DEMO.buyer.password);
  await page.goto("/dashboard");
  // Wait for the nav to actually render first — counting 0 while the
  // page is still a loading spinner would pass vacuously.
  await expect(page.locator("nav").getByRole("link", { name: "ড্যাশবোর্ড" })).toBeVisible();
  await expect(page.locator("nav").getByRole("link", { name: "ক্যাটাগরি" })).toHaveCount(0);
  // Wait for the dashboard content too, so the screenshot shows the
  // rendered page (the data fetch takes a few seconds on a fresh seed).
  await expect(page.getByText("স্বাগতম")).toBeVisible();
  await page.screenshot({ path: "/home/hatch/workspace/your_files/farmmarket/shots-v730/02-buyer-nav-no-categories.png" });
});
