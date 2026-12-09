import { test, expect } from "@playwright/test";
import fs from "node:fs";

const SHOTS = "../../your_files/farmmarket/shots-v735";

test.beforeAll(() => {
  fs.mkdirSync(new URL(SHOTS, `file://${process.cwd()}/e2e/`), { recursive: true });
});

test("v7.35 admin assistant header shows AI test label, no Gemini", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/login");
  await page.getByLabel(/ইমেইল|Email/).fill("admin@farmmarket.demo");
  await page.locator('input[type="password"]').fill("Demo123!");
  await page.locator("form button[type='submit']").click();
  await page.waitForURL(/\/(dashboard|admin)/, { timeout: 15000 });
  await page.goto("/assistant");
  await expect(page.getByRole("button", { name: /AI পরীক্ষা করুন/ })).toBeVisible({ timeout: 15000 });
  await expect(page.getByText(/Gemini/)).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/01-admin-assistant-ai-label.png` });
});
