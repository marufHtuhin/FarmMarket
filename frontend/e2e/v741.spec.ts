import { test, expect } from "@playwright/test";
import fs from "node:fs";

const SHOTS = "../../your_files/farmmarket/shots-v741";

test.beforeAll(() => {
  fs.mkdirSync(new URL(SHOTS, `file://${process.cwd()}/e2e/`), { recursive: true });
});

test("v7.41 delete own message shows placeholder", async ({ page, request }) => {
  const login = await request.post("/api/v1/auth/login", {
    data: { email: "buyer@farmmarket.demo", password: "Demo123!" },
  });
  expect(login.ok()).toBeTruthy();
  const auth = await login.json();
  const headers = { Authorization: `Bearer ${auth.access_token}` };
  const convs = await (await request.get("/api/v1/conversations", { headers })).json();
  expect(convs.length).toBeGreaterThan(0);
  const cid = convs[0].id;
  const sent = await request.post(`/api/v1/conversations/${cid}/messages`, {
    headers, data: { body: "v741 delete me please" },
  });
  expect(sent.ok()).toBeTruthy();

  await page.goto("/");
  await page.evaluate((a) => {
    localStorage.setItem("fm_access_token", a.access_token);
    if (a.refresh_token) localStorage.setItem("fm_refresh_token", a.refresh_token);
    localStorage.setItem("fm_user", JSON.stringify(a.user));
    localStorage.setItem("fm_lang", "bn");
  }, auth);
  await page.goto(`/messages/${cid}`);
  await expect(page.getByText("v741 delete me please")).toBeVisible({ timeout: 15000 });
  await page.getByRole("button", { name: "মেসেজ মুছুন" }).last().click();
  await expect(page.getByText("এই মেসেজটি মুছে ফেলতে চান?")).toBeVisible();
  await page.getByRole("button", { name: "মুছুন", exact: true }).click();
  await expect(page.getByText("মেসেজটি মুছে ফেলা হয়েছে")).toBeVisible();
  await expect(page.locator("body")).not.toContainText("v741 delete me please");
  await page.screenshot({ path: `${SHOTS}/01-message-deleted.png` });
});
