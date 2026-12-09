export function unitLabel(unit: string | null | undefined, lang: string): string {
  const u = (unit || "kg").toLowerCase();
  const map: Record<string, { bn: string; en: string }> = {
    kg: { bn: "কেজি", en: "kg" },
    quintal: { bn: "কুইন্টাল", en: "quintal" },
    ton: { bn: "টন", en: "ton" },
    piece: { bn: "টি", en: "piece" },
    litre: { bn: "লিটার", en: "litre" },
    liter: { bn: "লিটার", en: "litre" },
    dozen: { bn: "ডজন", en: "dozen" },
  };
  const m = map[u];
  return m ? (lang === "bn" ? m.bn : m.en) : unit || "";
}

/** ND-5 (SQA, 4 Dec): a delivery is "active" while it is assigned,
 *  picked up or in transit. An order with an active delivery must not
 *  be completable by the farmer — the G4 backend guard enforces it, and
 *  the "সম্পন্ন" button hides so the user never hits the error. */
export function hasActiveDelivery(deliveryStatus: string | null | undefined): boolean {
  return ["assigned", "picked_up", "in_transit"].includes((deliveryStatus ?? "not_assigned").toLowerCase());
}

export function statusTone(status: string): "amber" | "green" | "red" | "gray" | "marigold" {
  const s = (status || "").toLowerCase();
  if (s === "pending") return "amber";
  if (s === "accepted" || s === "completed" || s === "delivered" || s === "active" || s === "ok") return "green";
  if (s === "rejected" || s === "cancelled" || s === "failed" || s === "excursion") return "red";
  if (s === "in_transit" || s === "picked_up" || s === "assigned") return "marigold";
  return "gray";
}

/**
 * Backend timestamps are naive UTC datetimes (config.utcnow) serialized
 * without a timezone designator ("2025-12-05T18:29:00"). `new Date()`
 * parses such a string as LOCAL time, so every absolute timestamp in the
 * UI rendered the UTC wall-clock as if it were Dhaka time — 6 hours
 * behind (v7.23 SQA: audit logs showed 18:29 for a 00:29 Dhaka login).
 * Parse naive ISO datetimes as UTC; strings that already carry a
 * designator (Z or ±hh:mm), date-only strings (already UTC midnight by
 * spec) and Date objects pass through unchanged. Returns null for
 * missing/unparseable input instead of an Invalid Date.
 */
export function parseApiDate(d: string | Date | null | undefined): Date | null {
  if (!d) return null;
  if (d instanceof Date) return Number.isNaN(d.getTime()) ? null : d;
  const s = String(d);
  const naive = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(\.\d+)?$/.test(s);
  const dt = new Date(naive ? `${s}Z` : s);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

/**
 * Backend error detail -> a dictionary key, so API errors surface in the
 * UI's language instead of the backend's English (audit v6 P1-7). The
 * mapping is keyed on the exact backend detail string; unknown messages
 * fall through to the raw detail (or the generic failure string) so
 * nothing is ever swallowed. Pass the i18n `t` from a component to get
 * the translated message; without it the English detail is returned as
 * before (call sites without a translate function keep working).
 */
const API_ERROR_KEYS: Array<{ match: (detail: string) => boolean; key: string }> = [
  { match: (d) => d === "Not your order", key: "errNotYourOrder" },
  { match: (d) => d === "Product unavailable", key: "errProductUnavailable" },
  { match: (d) => d.startsWith("Insufficient stock"), key: "errInsufficientStock" },
  { match: (d) => d === "Product not found", key: "errProductNotFound" },
  { match: (d) => d === "Order not found", key: "errOrderNotFound" },
  { match: (d) => d === "Cannot buy your own product", key: "errCannotBuyOwn" },
  // ND-5 (SQA, 4 Dec): farmer completes an order whose delivery is
  // still assigned/in transit — blocked by the G4 guard.
  { match: (d) => d === "Delivery is in progress; the order completes when it is delivered", key: "errCompleteWhileDelivering" },
  // Pydantic Literal validation for payment_method (COD only): the
  // backend returns "Input should be 'cod'" inside a 422 detail array.
  { match: (d) => d === "Input should be 'cod'", key: "errPaymentMethod" },
  // v7.23 (SQA, 6 Dec): the 403 from a thread the user is not part of
  // surfaced raw English ("Not a participant in this conversation").
  // Same for the other conversation / scope errors in the messages flow.
  { match: (d) => d === "Not a participant in this conversation", key: "errNotParticipant" },
  { match: (d) => d === "Conversation not found", key: "errConversationNotFound" },
  { match: (d) => d === "Cannot message yourself", key: "errCannotMessageSelf" },
  { match: (d) => d === "User not found", key: "errUserNotFound" },
  { match: (d) => d === "Message must not be empty", key: "errMessageEmpty" },
  // Scope errors from the other main user flows (orders, farms, offers,
  // vehicles, partners, transporters) — same raw-English leak.
  { match: (d) => d === "Not your product", key: "errNotYourProduct" },
  { match: (d) => d === "Not your farm", key: "errNotYourFarm" },
  { match: (d) => d === "Farm not found", key: "errFarmNotFound" },
  { match: (d) => d === "Offer not found", key: "errOfferNotFound" },
  { match: (d) => d === "Delivery partner not found", key: "errPartnerNotFound" },
  { match: (d) => d === "Delivery partner is not active", key: "errPartnerInactive" },
  { match: (d) => d === "Transporter not found", key: "errTransporterNotFound" },
  { match: (d) => d === "Vehicle not found", key: "errVehicleNotFound" },
  { match: (d) => d === "You do not have permission", key: "errNoPermission" },
  { match: (d) => d === "User is not a transporter", key: "errNotTransporter" },
  { match: (d) => d === "Transporter messages are about a delivery order, not a listing or offer", key: "errTransporterOrderOnly" },
  // Auth flows (forgot password / verify email) and rate limits.
  { match: (d) => d === "Invalid or expired reset code", key: "errInvalidResetCode" },
  { match: (d) => d === "Invalid or expired verification token", key: "errInvalidVerifyToken" },
  { match: (d) => d === "Invalid or expired reset token", key: "errInvalidResetToken" },
  { match: (d) => d.startsWith("Too many"), key: "errTooManyRequests" },
  { match: (d) => d.startsWith("Unknown hub"), key: "errUnknownHub" },
  { match: (d) => d.startsWith("Unknown crop"), key: "errUnknownCrop" },
  { match: (d) => d.startsWith("Cannot forecast"), key: "errForecastFailed" },
];

export function apiErrorMessage(
  err: unknown,
  t?: (key: string, vars?: Record<string, string | number>) => string
): string {
  if (err && typeof err === "object") {
    const e = err as { response?: { data?: { detail?: unknown }; status?: number }; message?: string };
    const detail = e.response?.data?.detail;
    const translate = (raw: string): string => {
      if (!t) return raw;
      const hit = API_ERROR_KEYS.find((m) => m.match(raw));
      return hit ? t(hit.key) : raw;
    };
    if (typeof detail === "string" && detail) return translate(detail);
    if (Array.isArray(detail)) {
      const msgs = detail
        .map((x) => (typeof x === "object" && x ? (x as { msg?: string }).msg : String(x)))
        .filter((m): m is string => Boolean(m));
      if (msgs.length) return msgs.map(translate).join(", ");
    }
    if (e.message) return t ? t("errRequestFailed") : e.message;
  }
  return t ? t("errRequestFailed") : "Request failed";
}

export function apiStatus(err: unknown): number | null {
  if (err && typeof err === "object") {
    const e = err as { response?: { status?: number } };
    if (typeof e.response?.status === "number") return e.response.status;
  }
  return null;
}

export function isNotFound(err: unknown): boolean {
  return apiStatus(err) === 404;
}

export function formatPriceTaka(n: number | string | null | undefined, fmtNum: (n: number | string | null | undefined) => string): string {
  return `৳${fmtNum(n)}`;
}

/** Human "X ago" for a timestamp, using the i18n translate function. Returns
 *  "" when the timestamp is missing or unparseable — never a made-up age. */
export function timeAgo(
  iso: string | null | undefined,
  t: (key: string, vars?: Record<string, string | number>) => string,
  nowMs: number = Date.now(),
  fmt?: (n: number, digits?: number) => string
): string {
  if (!iso) return "";
  // v7.23: backend timestamps are naive UTC — parse them as UTC (see
  // parseApiDate), or a fresh event reads "৬ ঘণ্টা আগে".
  const dt = parseApiDate(iso);
  if (!dt) return "";
  const ms = dt.getTime();
  const mins = Math.max(0, Math.floor((nowMs - ms) / 60000));
  if (mins < 1) return t("timeJustNow");
  if (mins < 60) return t("timeMinutesAgo", { n: fmt ? fmt(mins, 0) : mins });
  const hours = Math.floor(mins / 60);
  if (hours < 24) return t("timeHoursAgo", { n: fmt ? fmt(hours, 0) : hours });
  return t("timeDaysAgo", { n: fmt ? fmt(Math.floor(hours / 24), 0) : Math.floor(hours / 24) });
}
