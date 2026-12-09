import { expect, type Page } from "@playwright/test";

/** Demo accounts seeded by e2e/serve.sh (seed_demo.py). */
export const DEMO = {
  farmer: { email: "farmer@farmmarket.demo", password: "Demo123!" },
  buyer: { email: "buyer@farmmarket.demo", password: "Demo123!" },
  transporter: { email: "transporter@farmmarket.demo", password: "Demo123!" },
  admin: { email: "admin@farmmarket.demo", password: "Demo123!" },
};

/** Force English UI before any page loads (default language is Bangla). */
export async function setEnglish(page: Page) {
  await page.addInitScript(() => localStorage.setItem("fm_lang", "en"));
}

/** Unique suffix so repeated runs never collide on e-mail addresses. */
export const stamp = () => Date.now().toString(36);

export async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel(/Email/).fill(email);
  await page.getByLabel(/Password/).fill(password);
  await page.locator("form button[type='submit']").click();
  await expect(page).not.toHaveURL(/\/login/);
  await page.waitForLoadState("networkidle");
}

export async function register(
  page: Page,
  role: "farmer" | "buyer" | "transporter",
  email: string,
  name: string,
) {
  await page.goto("/register");
  await page.getByLabel(/Full name/).fill(name);
  await page.getByLabel(/Email/).fill(email);
  await page.locator("select[name='role']").selectOption(role);
  await page.getByLabel(/^Password/).fill("Demo123!");
  await page.getByLabel(/Confirm password/).fill("Demo123!");
  // District is a <select> of the 64 districts (option values are the
  // English names); upazila is optional and left blank here.
  await page.locator("select[name='district']").selectOption("Gazipur");
  await page.locator("form button[type='submit']").click();
  // Registration now shows an email-verification interstitial (the
  // account is created and logged in already); "Continue" takes you
  // into the app. Without this the URL stays on /register.
  await page.getByRole("button", { name: /Continue|এগিয়ে যান/ }).click();
  await expect(page).not.toHaveURL(/\/register/);
  await page.waitForLoadState("networkidle");
}

/** Client-side logout (clears stored tokens). The /auth/logout endpoint
 *  itself is covered by the backend pytest suite. */
export async function clearSession(page: Page) {
  await page.evaluate(() => localStorage.clear());
}

/** v7.31: log in as the demo admin over the API and return an auth
 *  header — used by the moderation helpers below. */
async function adminAuthHeaders(page: Page) {
  const loginResp = await page.request.post("/api/v1/auth/login", {
    data: { email: DEMO.admin.email, password: DEMO.admin.password },
  });
  expect(loginResp.ok()).toBeTruthy();
  const { access_token } = await loginResp.json();
  return { Authorization: `Bearer ${access_token}` };
}

/** v7.31: verify a user via the admin API. A newly registered farmer
 *  is unverified, so no post can be created until an admin flips
 *  `is_verified` — the same endpoint the admin Users page calls. */
export async function verifyUserByEmail(page: Page, email: string) {
  const headers = await adminAuthHeaders(page);
  const usersResp = await page.request.get("/api/v1/admin/users", {
    params: { search: email },
    headers,
  });
  expect(usersResp.ok()).toBeTruthy();
  const body = await usersResp.json();
  const users = Array.isArray(body) ? body : body.items;
  const target = users.find((u: { email: string }) => u.email === email);
  expect(target, `user ${email} must exist`).toBeTruthy();
  const verifyResp = await page.request.patch(`/api/v1/admin/users/${target.id}/verify`, {
    data: { is_verified: true },
    headers,
  });
  expect(verifyResp.ok()).toBeTruthy();
}

/** v7.31: approve a pending post via the admin moderation API, so it
 *  goes live for buyers. */
export async function approveProduct(page: Page, productId: number) {
  const headers = await adminAuthHeaders(page);
  const resp = await page.request.patch(`/api/v1/admin/products/${productId}/moderation`, {
    data: { status: "available" },
    headers,
  });
  expect(resp.ok()).toBeTruthy();
}
