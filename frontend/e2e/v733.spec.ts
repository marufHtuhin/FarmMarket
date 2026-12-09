import { test, expect, type Page } from "@playwright/test";

const SHOTS = "../../your_files/farmmarket/shots-v733";
const PW = "Demo123!";

async function loginBn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel(/ইমেইল|Email/).fill(email);
  await page.locator('input[type="password"]').fill(PW);
  await page.locator("form button[type='submit']").click();
  await page.waitForURL(/\/(dashboard|admin)/, { timeout: 15000 });
}

test.describe("v7.33 Barishal prices, assistant language/isolation, admin pagination", () => {
  test("বরিশাল বাজারদর loads real Dordekha rows", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto("/prices");
    await page.getByRole("button", { name: /বরিশাল/ }).first().click();
    // Live Dordekha snapshot for Barisal district (upstream spelling),
    // labelled বরিশাল in the UI with source + date.
    await expect(page.getByText(/dordekha\.pages\.dev/)).toBeVisible({ timeout: 20000 });
    await expect(
      page.getByText("লাইভ বাজারদর এখন লোড হয়নি — একটু পরে আবার চেষ্টা করুন।")
    ).toHaveCount(0);
    await expect(page.locator("table tbody tr").first()).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/01-barishal-prices.png`, fullPage: true });
  });

  test("KrishiBondhu বাংলা + hi answers in Bangla; buyer account does not see farmer chat", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1400 });
    await loginBn(page, "farmer@farmmarket.demo");
    await page.goto("/assistant");
    await page.getByLabel("ভাষা পরিবর্তন").selectOption("bn");
    await page.getByLabel("আপনার প্রশ্ন লিখুন…").fill("hi");
    await page.getByRole("button", { name: "পাঠান" }).click();
    await expect(page.getByText(/হ্যালো/)).toBeVisible({ timeout: 20000 });
    await expect(page.getByText(/Hello\. I am Krishi Bondhu/)).toHaveCount(0);
    // Element shot: the chat auto-scrolls to the bottom, so a page
    // shot cuts the greeting off under the sticky nav — hide the
    // sticky chrome first so the whole bubble is visible.
    await page.evaluate(() => {
      document.querySelectorAll("*").forEach((el) => {
        const st = getComputedStyle(el);
        if ((st.position === "sticky" || st.position === "fixed") && st.top === "0px") {
          (el as HTMLElement).style.display = "none";
        }
      });
    });
    await page
      .getByText(/হ্যালো/)
      .first()
      .screenshot({ path: `${SHOTS}/02-assistant-bangla-hi.png` });

    // Farmer leaves a marker message, then we switch to the buyer
    // account (auth keys cleared like a logout; the per-account
    // conversation keys stay, exactly as on Maruf's machine).
    const marker = "farmer-only-marker-v733";
    await page.getByLabel("আপনার প্রশ্ন লিখুন…").fill(marker);
    await page.getByRole("button", { name: "পাঠান" }).click();
    await expect(page.getByText(marker)).toBeVisible();
    await page.waitForTimeout(1500);
    await page.evaluate(() => {
      localStorage.removeItem("fm_access_token");
      localStorage.removeItem("fm_refresh_token");
      localStorage.removeItem("fm_user");
    });
    await loginBn(page, "buyer@farmmarket.demo");
    await page.goto("/assistant");
    await page.waitForTimeout(1500);
    await expect(page.getByText(marker)).toHaveCount(0);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: `${SHOTS}/03-buyer-chat-cleared.png` });
  });

  test("admin Users / Categories / Audit log paginate 10 per page", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    const stamp = Date.now().toString(36);
    // Seed enough sandbox rows for >1 page everywhere (scratch DB).
    for (let i = 0; i < 12; i++) {
      const r = await page.request.post("/api/v1/auth/register", {
        data: {
          name: `Pagination User ${i + 1}`,
          email: `v733-${stamp}-${i}@example.com`,
          password: "Passw0rd!",
          role: "buyer",
          district: "Dhaka",
        },
      });
      expect(r.ok()).toBeTruthy();
    }
    const loginResp = await page.request.post("/api/v1/auth/login", {
      data: { email: "admin@farmmarket.demo", password: PW },
    });
    const { access_token } = await loginResp.json();
    const headers = { Authorization: `Bearer ${access_token}` };
    for (let i = 0; i < 8; i++) {
      const r = await page.request.post("/api/v1/categories", {
        data: { name: `পরীক্ষা ক্যাটাগরি ${stamp}-${i + 1}` },
        headers,
      });
      expect(r.ok()).toBeTruthy();
    }

    await loginBn(page, "admin@farmmarket.demo");

    await page.goto("/admin/users");
    await expect(page.getByText(/পৃষ্ঠা ১ \//)).toBeVisible();
    await expect(page.getByText(/দেখানো হচ্ছে ১–১০/)).toBeVisible();
    await expect(page.locator("table tbody tr")).toHaveCount(10);
    await page.screenshot({ path: `${SHOTS}/04-admin-users-pagination.png`, fullPage: true });
    await page.getByRole("button", { name: "পরের" }).click();
    await expect(page.getByText(/পৃষ্ঠা ২ \//)).toBeVisible();

    await page.goto("/admin/categories");
    await expect(page.getByText(/পৃষ্ঠা ১ \/ ২/)).toBeVisible();
    await expect(page.getByText(/দেখানো হচ্ছে ১–১০/)).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/05-admin-categories-pagination.png`, fullPage: true });

    await page.goto("/admin/audit-logs");
    await expect(page.getByText(/পৃষ্ঠা ১ \//)).toBeVisible();
    await expect(page.getByText(/দেখানো হচ্ছে ১–১০/)).toBeVisible();
    await expect(page.locator("table tbody tr")).toHaveCount(10);
    await page.screenshot({ path: `${SHOTS}/06-admin-audit-pagination.png`, fullPage: true });
    await page.getByRole("button", { name: "পরের" }).click();
    await expect(page.getByText(/পৃষ্ঠা ২ \//)).toBeVisible();
  });
});
