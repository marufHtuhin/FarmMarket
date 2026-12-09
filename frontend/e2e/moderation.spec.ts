import { expect, test, type Page } from "@playwright/test";
import { DEMO, clearSession, login, register, setEnglish, stamp, verifyUserByEmail } from "./helpers";

/**
 * v7.31 (Maruf, 8 Dec): seller verification + post moderation, end to
 * end through the real UI and API:
 *  (a) unverified farmer cannot post — banner + disabled submit, and
 *      the backend 403s the create with a Bangla message;
 *  (b) admin verifies the farmer -> farmer posts -> the post is
 *      "pending" and invisible to guests;
 *  (c) admin approves from the /admin/approvals queue -> the post
 *      goes live for guests;
 *  (d) a second post is rejected with feedback -> the farmer sees the
 *      rejection + feedback, guests never see the post;
 *  (e) admin hides the live post -> gone for guests, "Hidden" to the
 *      farmer;
 *  (f) the 28 seeded catalogue products stay live throughout.
 *
 * Screenshots land in ~/workspace/your_files/farmmarket/shots-v731/.
 */
const SHOTS = "/home/hatch/workspace/your_files/farmmarket/shots-v731";

/** Publish a post with a unique custom name (the "__other" crop path). */
async function publishCustom(page: Page, name: string) {
  await page.goto("/listings/new");
  await page.getByLabel(/Select a crop/).selectOption("__other");
  await page.locator("input[name='name']").fill(name);
  await page.locator("input[name='quantity']").fill("20");
  await page.locator("input[name='price_per_unit']").fill("35");
  await page.locator("input[name='district']").fill("Gazipur");
  const [createResp] = await Promise.all([
    page.waitForResponse(
      (r) => r.url().includes("/api/v1/products") && r.request().method() === "POST",
    ),
    page.getByRole("button", { name: "Publish product" }).click(),
  ]);
  return createResp;
}

/** As a guest (no auth): the product must not appear in the marketplace. */
async function expectInvisibleToGuests(page: Page, productId: number, name: string) {
  await page.goto("/marketplace");
  // Two "Search by product name..." boxes exist (header + page) — the
  // marketplace's own search lives in <main>.
  await page.getByRole("main").getByLabel("Search by product name...").fill(name);
  await expect(page.locator(`a[href="/marketplace/${productId}"]`)).toHaveCount(0);
  const detailResp = await page.request.get(`/api/v1/products/${productId}`);
  expect(detailResp.status()).toBe(404);
}

test("moderation: verify gate, approval queue, reject, hide", async ({ page }) => {
  test.setTimeout(240_000);
  await setEnglish(page);
  const s = stamp();
  const farmerEmail = `e2e-mod-farmer-${s}@example.com`;
  const nameA = `E2E Mod A ${s}`;
  const nameB = `E2E Mod B ${s}`;
  const feedback = "Photo shows the wrong price";

  // 1. Farmer registers — unverified by default.
  await register(page, "farmer", farmerEmail, "E2E Mod Farmer");

  // (a) Unverified farmer cannot post.
  await page.goto("/listings/new");
  await expect(page.getByText("You cannot post products until you are verified")).toBeVisible();
  await expect(page.getByRole("button", { name: "Publish product" })).toBeDisabled();
  await page.screenshot({ path: `${SHOTS}/01-unverified-blocked.png` });
  // The backend gate, over the API (the disabled submit never fires):
  const farmerLogin = await page.request.post("/api/v1/auth/login", {
    data: { email: farmerEmail, password: "Demo123!" },
  });
  expect(farmerLogin.ok()).toBeTruthy();
  const { access_token } = await farmerLogin.json();
  const gateResp = await page.request.post("/api/v1/products", {
    data: { name: nameA, quantity: 10, unit: "kg", price_per_unit: 30, district: "Gazipur" },
    headers: { Authorization: `Bearer ${access_token}` },
  });
  expect(gateResp.status()).toBe(403);
  expect(await gateResp.text()).toContain("যাচাই না হওয়া পর্যন্ত পণ্য পোস্ট করা যাবে না");

  // (b) Admin verifies the farmer; the farmer posts -> pending, invisible.
  await verifyUserByEmail(page, farmerEmail);
  const createA = await publishCustom(page, nameA);
  expect(createA.status()).toBe(200);
  const productA = await createA.json();
  expect(productA.status).toBe("pending");
  const productIdA = productA.id as number;
  await expect(page).toHaveURL(/\/listings\/mine/);
  await expect(page.getByText("Product submitted — waiting for admin approval.")).toBeVisible();
  const rowA = page.locator("tr", { hasText: nameA });
  await expect(rowA.getByText("Pending")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/02-farmer-pending.png` });
  await clearSession(page);
  await expectInvisibleToGuests(page, productIdA, nameA);
  await page.screenshot({ path: `${SHOTS}/03-guest-cannot-see-pending.png` });

  // (c) Admin approves from the queue -> the post goes live.
  await login(page, DEMO.admin.email, DEMO.admin.password);
  await page.goto("/admin/approvals");
  const queueRowA = page.locator("li", { hasText: nameA });
  await expect(queueRowA.getByText("Pending")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/04-admin-approvals-queue.png` });
  await queueRowA.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByText("Post approved — now live.")).toBeVisible();
  await clearSession(page);
  await page.goto("/marketplace");
  await page.getByRole("main").getByLabel("Search by product name...").fill(nameA);
  const cardA = page.locator(`a[href="/marketplace/${productIdA}"]`).first();
  await expect(cardA).toBeVisible();
  await cardA.click();
  await expect(page).toHaveURL(`/marketplace/${productIdA}`);
  await expect(page.getByText(nameA).first()).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/05-guest-sees-live.png` });

  // (d) A second post is rejected with feedback.
  await clearSession(page);
  await login(page, farmerEmail, "Demo123!");
  const createB = await publishCustom(page, nameB);
  expect(createB.status()).toBe(200);
  const productB = await createB.json();
  const productIdB = productB.id as number;
  expect(productB.status).toBe("pending");
  await clearSession(page);
  await login(page, DEMO.admin.email, DEMO.admin.password);
  await page.goto("/admin/approvals");
  const queueRowB = page.locator("li", { hasText: nameB });
  await queueRowB.getByRole("button", { name: "Reject" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByLabel(/Write the reason/).fill(feedback);
  await dialog.getByRole("button", { name: "Reject" }).click();
  await expect(page.getByText("Post rejected.")).toBeVisible();
  await clearSession(page);
  await login(page, farmerEmail, "Demo123!");
  await page.goto("/listings/mine");
  const rowB = page.locator("tr", { hasText: nameB });
  await expect(rowB.getByText("Rejected")).toBeVisible();
  await expect(rowB.getByText(feedback)).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/06-farmer-sees-rejection.png` });
  await clearSession(page);
  await expectInvisibleToGuests(page, productIdB, nameB);

  // (e) Admin hides the live post -> gone for guests, "Hidden" to farmer.
  await clearSession(page);
  await login(page, DEMO.admin.email, DEMO.admin.password);
  await page.goto("/admin/approvals");
  await page.getByRole("button", { name: "All products" }).click();
  const allRowA = page.locator("li", { hasText: nameA });
  await expect(allRowA.getByText("Live")).toBeVisible();
  await allRowA.getByRole("button", { name: "Hide" }).click();
  await expect(page.getByText("Post hidden.")).toBeVisible();
  await clearSession(page);
  await expectInvisibleToGuests(page, productIdA, nameA);
  await page.screenshot({ path: `${SHOTS}/07-guest-hidden.png` });
  await login(page, farmerEmail, "Demo123!");
  await page.goto("/listings/mine");
  await expect(page.locator("tr", { hasText: nameA }).getByText("Hidden")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/08-farmer-sees-hidden.png` });

  // (f) The 28 seeded catalogue products are still live throughout.
  const liveResp = await page.request.get("/api/v1/products");
  expect(liveResp.ok()).toBeTruthy();
  const live = await liveResp.json();
  expect(Array.isArray(live)).toBe(true);
  expect(live.length).toBeGreaterThanOrEqual(28);
  expect(live.every((p: { status?: string }) => (p.status ?? "available") === "available")).toBe(true);
});
