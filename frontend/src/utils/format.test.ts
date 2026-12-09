import { describe, expect, it } from "vitest";
import {
  apiErrorMessage,
  apiStatus,
  formatPriceTaka,
  isNotFound,
  parseApiDate,
  statusTone,
  timeAgo,
  unitLabel,
} from "./format";

/** Phase 11 (audit/p11-13): src/utils/format.ts had no tests. Covers unit
 * labels (both languages + unknown units), status tones, and the API
 * error-message/status helpers used across pages. */

describe("unitLabel", () => {
  it("returns English labels", () => {
    expect(unitLabel("kg", "en")).toBe("kg");
    expect(unitLabel("quintal", "en")).toBe("quintal");
    expect(unitLabel("ton", "en")).toBe("ton");
    expect(unitLabel("piece", "en")).toBe("piece");
  });

  it("returns Bangla labels", () => {
    expect(unitLabel("kg", "bn")).toBe("কেজি");
    expect(unitLabel("quintal", "bn")).toBe("কুইন্টাল");
    expect(unitLabel("ton", "bn")).toBe("টন");
    expect(unitLabel("piece", "bn")).toBe("টি");
  });

  it("is case-insensitive", () => {
    expect(unitLabel("KG", "en")).toBe("kg");
    expect(unitLabel("Quintal", "bn")).toBe("কুইন্টাল");
  });

  it("defaults null/undefined/empty to kg", () => {
    expect(unitLabel(null, "en")).toBe("kg");
    expect(unitLabel(undefined, "bn")).toBe("কেজি");
    expect(unitLabel("", "en")).toBe("kg");
  });

  it("passes unknown units through unchanged", () => {
    expect(unitLabel("sack", "en")).toBe("sack");
    expect(unitLabel("crate", "bn")).toBe("crate");
  });
});

describe("statusTone", () => {
  it.each([
    ["pending", "amber"],
    ["accepted", "green"],
    ["completed", "green"],
    ["delivered", "green"],
    ["active", "green"],
    ["ok", "green"],
    ["rejected", "red"],
    ["cancelled", "red"],
    ["failed", "red"],
    ["excursion", "red"],
    ["in_transit", "marigold"],
    ["picked_up", "marigold"],
    ["assigned", "marigold"],
  ] as const)("maps %s to %s", (status, tone) => {
    expect(statusTone(status)).toBe(tone);
  });

  it("is case-insensitive and falls back to gray", () => {
    expect(statusTone("PENDING")).toBe("amber");
    expect(statusTone("Completed")).toBe("green");
    expect(statusTone("something-else")).toBe("gray");
    expect(statusTone("")).toBe("gray");
  });
});

describe("apiErrorMessage", () => {
  it("prefers a string detail from the response", () => {
    expect(
      apiErrorMessage({ response: { data: { detail: "Email already registered" } } })
    ).toBe("Email already registered");
  });

  it("joins FastAPI 422 array details", () => {
    const err = {
      response: {
        status: 422,
        data: {
          detail: [
            { msg: "Field required", loc: ["body", "name"] },
            { msg: "Value error, too short", loc: ["body", "password"] },
          ],
        },
      },
    };
    expect(apiErrorMessage(err)).toBe("Field required, Value error, too short");
  });

  it("falls back to the error message, then a generic string", () => {
    expect(apiErrorMessage(new Error("Network Error"))).toBe("Network Error");
    expect(apiErrorMessage({})).toBe("Request failed");
    expect(apiErrorMessage(null)).toBe("Request failed");
    expect(apiErrorMessage(undefined)).toBe("Request failed");
    expect(apiErrorMessage("oops")).toBe("Request failed");
  });

  it("ignores an empty string detail", () => {
    expect(apiErrorMessage({ response: { data: { detail: "" } }, message: "Boom" })).toBe("Boom");
  });

  // Audit v6 P1-7: with a translate function, known backend details map
  // to dictionary keys so the Bangla UI never shows raw English.
  it("maps known backend details to dictionary keys", () => {
    const t = (key: string) => `t:${key}`;
    expect(apiErrorMessage({ response: { data: { detail: "Not your order" } } }, t)).toBe("t:errNotYourOrder");
    expect(apiErrorMessage({ response: { data: { detail: "Product unavailable" } } }, t)).toBe(
      "t:errProductUnavailable"
    );
    expect(
      apiErrorMessage({ response: { data: { detail: "Insufficient stock; refresh the listing and try again" } } }, t)
    ).toBe("t:errInsufficientStock");
    expect(apiErrorMessage({ response: { data: { detail: "Cannot buy your own product" } } }, t)).toBe(
      "t:errCannotBuyOwn"
    );
  });

  it("maps the COD payment validation message inside a 422 array", () => {
    const t = (key: string) => `t:${key}`;
    const err = {
      response: {
        status: 422,
        data: { detail: [{ msg: "Input should be 'cod'", loc: ["body", "payment_method"] }] },
      },
    };
    expect(apiErrorMessage(err, t)).toBe("t:errPaymentMethod");
  });

  it("falls back to the raw string for unknown details", () => {
    const t = (key: string) => `t:${key}`;
    expect(apiErrorMessage({ response: { data: { detail: "Something odd happened" } } }, t)).toBe(
      "Something odd happened"
    );
    expect(apiErrorMessage({ response: { data: { detail: "Email already registered" } } }, t)).toBe(
      "Email already registered"
    );
  });

  it("falls back to the generic key when there is no detail", () => {
    const t = (key: string) => `t:${key}`;
    expect(apiErrorMessage(new Error("Network Error"), t)).toBe("t:errRequestFailed");
    expect(apiErrorMessage({}, t)).toBe("t:errRequestFailed");
  });
});

describe("apiStatus / isNotFound", () => {
  it("reads the HTTP status", () => {
    expect(apiStatus({ response: { status: 404 } })).toBe(404);
    expect(apiStatus({ response: { status: 500 } })).toBe(500);
    expect(apiStatus({})).toBeNull();
    expect(apiStatus(null)).toBeNull();
    expect(apiStatus({ response: { status: "404" } })).toBeNull();
  });

  it("detects 404s", () => {
    expect(isNotFound({ response: { status: 404 } })).toBe(true);
    expect(isNotFound({ response: { status: 403 } })).toBe(false);
    expect(isNotFound(null)).toBe(false);
  });
});

describe("formatPriceTaka", () => {
  const fmtNum = (n: number | string | null | undefined) => String(n ?? "—");

  it("prefixes the taka sign", () => {
    expect(formatPriceTaka(30, fmtNum)).toBe("৳30");
    expect(formatPriceTaka("1,250", fmtNum)).toBe("৳1,250");
  });
});

describe("parseApiDate (v7.23: naive UTC backend timestamps)", () => {
  it("parses a naive ISO datetime as UTC", () => {
    expect(parseApiDate("2025-12-05T18:29:00")?.toISOString()).toBe("2025-12-05T18:29:00.000Z");
  });

  it("passes through offset strings and Date objects unchanged", () => {
    expect(parseApiDate("2026-12-02T20:36:38+06:00")?.toISOString()).toBe("2026-12-02T14:36:38.000Z");
    const d = new Date("2026-01-01T00:00:00Z");
    expect(parseApiDate(d)).toBe(d);
  });

  it("returns null for missing/unparseable input", () => {
    expect(parseApiDate(null)).toBeNull();
    expect(parseApiDate(undefined)).toBeNull();
    expect(parseApiDate("not a date")).toBeNull();
  });
});

describe("apiErrorMessage v7.23 mappings (SQA, 6 Dec)", () => {
  const t = (key: string) => `t:${key}`;
  const err = (detail: string, status = 403) => ({
    response: { status, data: { detail } },
  });

  it("localizes the not-a-participant 403 instead of raw English", () => {
    expect(apiErrorMessage(err("Not a participant in this conversation"), t)).toBe("t:errNotParticipant");
    expect(apiErrorMessage(err("Conversation not found", 404), t)).toBe("t:errConversationNotFound");
  });

  it("localizes the other conversation / scope errors", () => {
    expect(apiErrorMessage(err("Cannot message yourself", 400), t)).toBe("t:errCannotMessageSelf");
    expect(apiErrorMessage(err("User not found", 404), t)).toBe("t:errUserNotFound");
    expect(apiErrorMessage(err("Message must not be empty", 400), t)).toBe("t:errMessageEmpty");
    expect(apiErrorMessage(err("Not your farm"), t)).toBe("t:errNotYourFarm");
    expect(apiErrorMessage(err("Offer not found", 404), t)).toBe("t:errOfferNotFound");
    expect(apiErrorMessage(err("Delivery partner not found", 404), t)).toBe("t:errPartnerNotFound");
    expect(apiErrorMessage(err("You do not have permission"), t)).toBe("t:errNoPermission");
    expect(apiErrorMessage(err("Transporter messages are about a delivery order, not a listing or offer", 400), t)).toBe(
      "t:errTransporterOrderOnly"
    );
  });

  it("localizes auth and rate-limit errors", () => {
    expect(apiErrorMessage(err("Invalid or expired reset code", 400), t)).toBe("t:errInvalidResetCode");
    expect(apiErrorMessage(err("Too many messages — please wait a minute and try again", 429), t)).toBe(
      "t:errTooManyRequests"
    );
    expect(apiErrorMessage(err("Unknown hub 'xyz'", 400), t)).toBe("t:errUnknownHub");
  });
});

describe("timeAgo (v7.23: naive UTC so a fresh event is not '6 hours ago')", () => {
  it("reads a naive timestamp as UTC", () => {
    const t = (key: string) => `t:${key}`;
    const now = new Date("2026-12-06T00:30:00Z").getTime();
    expect(timeAgo("2026-12-06T00:29:45", t, now)).toBe("t:timeJustNow");
  });
});
