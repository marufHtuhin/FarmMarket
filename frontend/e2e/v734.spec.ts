import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";

const SHOTS = "../../your_files/farmmarket/shots-v734";
const PW = "Demo123!";

async function loginBn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel(/ইমেইল|Email/).fill(email);
  await page.locator('input[type="password"]').fill(PW);
  await page.locator("form button[type='submit']").click();
  await page.waitForURL(/\/(dashboard|admin)/, { timeout: 15000 });
}

async function send(page: Page, text: string) {
  await page.getByLabel("আপনার প্রশ্ন লিখুন…").fill(text);
  const btn = page.getByRole("button", { name: "পাঠান" });
  await expect(btn).toBeEnabled({ timeout: 20000 });
  await btn.click();
}

test.beforeAll(() => {
  fs.mkdirSync(new URL(SHOTS, `file://${process.cwd()}/e2e/`), { recursive: true });
});

test.describe("v7.34 assistant scroll, mixed language, tomato, logout", () => {
  test("mixed Bangla/English thread retained, tomato exact, window does not jump", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await loginBn(page, "farmer@farmmarket.demo");
    await page.goto("/assistant");
    await page.evaluate(() => window.scrollTo(0, 0));
    const y0 = await page.evaluate(() => window.scrollY);

    await page.getByLabel("ভাষা পরিবর্তন").selectOption("bn");
    await send(page, "টমেটোর দাম কেমন যাবে?");
    const chat = page.getByTestId("assistant-scroll");
    await expect(chat.getByText(/টমেটো/).first()).toBeVisible({ timeout: 30000 });
    await expect(chat).not.toContainText("আলু");
    await page.screenshot({ path: `${SHOTS}/03-tomato-no-potato.png` });

    // Switch selector to English: Bangla Q/A stays; English Q/A joins it.
    await page.getByLabel("ভাষা পরিবর্তন").selectOption("en");
    await expect(chat.getByText("টমেটোর দাম কেমন যাবে?")).toBeVisible();
    await send(page, "What is the tomato price?");
    await expect(chat.getByText(/Latest DAM market price|No live tomato price/).first()).toBeVisible({ timeout: 30000 });
    await expect(chat.getByText("টমেটোর দাম কেমন যাবে?")).toBeVisible();
    await expect(chat.getByText("What is the tomato price?")).toBeVisible();
    await expect(chat).not.toContainText("আলু");
    await page.screenshot({ path: `${SHOTS}/02-mixed-language-retained.png` });
    expect(await page.evaluate(() => window.scrollY)).toBe(y0);

    // New conversation, then switch back: container lands on the thread,
    // window scroll position is unchanged.
    await page.getByRole("button", { name: /নতুন কথোপকথন/ }).first().click();
    await send(page, "hi");
    await expect(chat.getByText(/Hello|template/).first()).toBeVisible({ timeout: 30000 });
    const yBefore = await page.evaluate(() => window.scrollY);
    await page.getByRole("button", { name: /টমেটোর দাম/ }).first().click();
    await expect(chat.getByText("টমেটোর দাম কেমন যাবে?")).toBeVisible({ timeout: 15000 });
    await expect(chat.getByText("What is the tomato price?")).toBeVisible();
    expect(await page.evaluate(() => window.scrollY)).toBe(yBefore);
    await page.screenshot({ path: `${SHOTS}/01-stable-conversation-switch.png` });
  });

  test("logout clears chatbot; relogin starts fresh, history only in list", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await loginBn(page, "farmer@farmmarket.demo");
    await page.goto("/assistant");
    await page.getByRole("button", { name: /নতুন কথোপকথন/ }).first().click();
    const marker = `logout-marker-${Date.now()}`;
    await send(page, marker);
    const chat = page.getByTestId("assistant-scroll");
    await expect(chat.getByText(marker)).toBeVisible({ timeout: 30000 });

    await page.getByRole("button", { name: /Rahim Uddin/ }).click();
    await page.getByRole("button", { name: /লগআউট|Logout/ }).click();
    await page.waitForURL(/\/login/, { timeout: 15000 });
    await expect(page.getByText(marker)).toHaveCount(0);
    await expect(page.getByRole("button", { name: /জিজ্ঞাসা করুন/ })).toHaveCount(0);
    await page.goto("/assistant");
    await expect(page.getByText(marker)).toHaveCount(0);

    await loginBn(page, "farmer@farmmarket.demo");
    await page.goto("/assistant");
    await page.waitForTimeout(1500);
    // Fresh active chat: marker not auto-restored (list title may show).
    await expect(page.getByTestId("assistant-scroll").getByText(marker)).toHaveCount(0);
    await page.screenshot({ path: `${SHOTS}/04-logout-relogin-fresh-chat.png` });
  });
});
