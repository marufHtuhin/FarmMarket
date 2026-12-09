import { test, expect } from "@playwright/test";
import fs from "node:fs";

const SHOTS = "../../your_files/farmmarket/shots-v738";

test.beforeAll(() => {
  fs.mkdirSync(new URL(SHOTS, `file://${process.cwd()}/e2e/`), { recursive: true });
});

test("v7.38 hero panels distinct, EN names spaced, no demo wording", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByText("সরাসরি কৃষকের কাছ থেকে তাজা পণ্য")).toBeVisible({ timeout: 15000 });
  await page.screenshot({ path: `${SHOTS}/01-hero-desktop.png` });

  // EN mode: product names with spaces, never raw ids with underscores
  await page.getByRole("button", { name: "EN", exact: true }).click();
  await expect(page.getByText("Fresh produce, straight from the farmer")).toBeVisible();
  await expect(page.locator("body")).not.toContainText(/Bitter_gourd|Bottle_gourd/);
  await page.screenshot({ path: `${SHOTS}/02-homepage-en.png` });

  // FAQ reflects live sources, not manual admin entry
  await page.goto("/faq");
  await expect(page.getByText(/live sources/)).toBeVisible();
  await expect(page.locator("body")).not.toContainText(/by hand by the admin/);

  // Product detail: no demo wording anywhere
  await page.goto("/marketplace");
  const first = page.locator('a[href^="/marketplace/"]').first();
  await first.click();
  await page.waitForURL(/\/marketplace\/\d+/);
  await expect(page.locator("body")).not.toContainText(/ডেমো|DEMO/);
  await page.screenshot({ path: `${SHOTS}/03-product-detail-en.png` });
});
