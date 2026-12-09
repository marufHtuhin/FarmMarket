/** Role codes ("farmer", "buyer", ...) are stored in English — display them
 *  through the dictionary so the Bangla UI never shows a raw English role.
 *  Unknown codes fall back to the raw value. */
import { translateOrFallback, type TFn } from "./priceLabels";

const ROLE_KEYS: Record<string, string> = {
  farmer: "roleFarmer",
  buyer: "roleBuyer",
  transporter: "roleTransporter",
  admin: "roleAdmin",
};

export function roleLabel(t: TFn, role: string | null | undefined): string {
  const key = ROLE_KEYS[(role || "").toLowerCase()];
  if (!key) return role || "";
  return translateOrFallback(t, key, role || "");
}

/**
 * Display name for a user in the UI (v7.23 SQA, 6 Dec).
 *
 * The seed gives role accounts that have no person's name the English
 * role word as their stored name ("Transporter", "Admin"). That is not
 * a person's name, so it renders as the localized role label instead
 * of leaking Latin into the Bangla UI — the same role-aware pattern
 * roleLabel already uses. Real names (proper nouns like "Rahim Uddin"
 * or "Dhaka Fresh Mart") pass through untouched, never translated.
 */
export function displayUserName(
  name: string | null | undefined,
  role: string | null | undefined,
  t: TFn
): string {
  const n = (name || "").trim();
  const r = (role || "").trim().toLowerCase();
  if (n && r && n.toLowerCase() === r) return roleLabel(t, r);
  // v7.24: some surfaces render a name with no role attached (audit-log
  // actor, order lists built from a bare name). A stored name that IS a
  // role word on its own is still not a person's name — localize it too,
  // so no surface can leak Latin by forgetting to pass the role.
  if (n && !r && ROLE_KEYS[n.toLowerCase()]) return roleLabel(t, n.toLowerCase());
  return n;
}
