import { test, expect, type Page } from "@playwright/test";

const SHOTS = "../../your_files/farmmarket/shots-v732";
const PW = "Demo123!";

async function loginBn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel(/ইমেইল|Email/).fill(email);
  await page.locator('input[type="password"]').fill(PW);
  await page.locator("form button[type='submit']").click();
  await page.waitForURL(/\/(dashboard|admin)/, { timeout: 15000 });
}

test.describe("v7.32 data sources + mobile nav + pill arrows", () => {
  test("admin data sources show accurate registry", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await loginBn(page, "admin@farmmarket.demo");
    await page.goto("/admin/data-sources");
    await expect(page.getByText("BazarDor", { exact: true })).toBeVisible();
    await expect(page.getByText("Bangladesh DAM via Dordekha", { exact: true })).toBeVisible();
    await expect(page.getByText("Open-Meteo", { exact: true })).toBeVisible();
    await expect(page.getByText("World Bank Open Data", { exact: true })).toBeVisible();
    await expect(page.getByText("FAOSTAT", { exact: true })).toBeVisible();
    await expect(page.getByText("CGIAR Big Data", { exact: true })).toBeVisible();
    await expect(page.getByText("PlantVillage", { exact: true })).toBeVisible();
    await expect(page.getByText("OpenWeatherMap")).toHaveCount(0);
    await expect(page.getByText("সেটআপ হয়নি")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "যাচাই করুন" })).toHaveCount(4);
    await page.screenshot({ path: `${SHOTS}/01-admin-data-sources.png`, fullPage: true });
  });

  test("mobile bottom bar: Home dashboard, বাজারদর tab, no Search/Account; drawer বাজার", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await loginBn(page, "farmer@farmmarket.demo");
    await page.goto("/marketplace");
    await expect(page.getByRole("link", { name: "বাজারদর" }).first()).toHaveAttribute("href", "/prices");
    await expect(page.getByRole("link", { name: "অনুসন্ধান" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "অ্যাকাউন্ট" })).toHaveCount(0);
    await page.screenshot({ path: `${SHOTS}/02-mobile-bottom-bar.png` });

    await page.getByRole("button", { name: "মেনু" }).click();
    const drawer = page.getByRole("dialog", { name: "মেনু" });
    await expect(drawer.getByRole("link", { name: "বাজার", exact: true })).toHaveAttribute("href", "/marketplace");
    await expect(drawer.getByRole("link", { name: "বাজারদর" })).toHaveCount(0);
    await expect(drawer.getByRole("link", { name: "ড্যাশবোর্ড" })).toHaveCount(0);
    await page.screenshot({ path: `${SHOTS}/03-mobile-drawer-bazar.png` });
    await drawer.getByRole("button", { name: "মেনু বন্ধ করুন" }).last().click();

    await page.getByRole("link", { name: "হোম" }).last().click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.screenshot({ path: `${SHOTS}/04-mobile-home-dashboard.png` });
  });

  test("division pill arrows hidden on desktop, visible on mobile", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/prices");
    await expect(page.getByRole("button", { name: /ঢাকা/ }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "ডানে স্ক্রল করুন" })).toBeHidden();
    await page.screenshot({ path: `${SHOTS}/05-desktop-prices-no-arrows.png` });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await expect(page.getByRole("button", { name: "ডানে স্ক্রল করুন" })).toBeVisible();
    await expect(page.getByRole("link", { name: "বাজারদর" }).first()).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/06-mobile-prices-arrows.png` });
  });
});
