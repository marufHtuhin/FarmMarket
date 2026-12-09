import { describe, expect, it, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../test/test-utils";
import { districtName, upazilaName } from "../../utils/crops";
import { useLang } from "../../i18n/LanguageContext";
import { DeliveriesPage } from "../Deliveries";
import { AdminAuditLogsPage } from "../AdminData";

vi.mock("../../services/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../services/api")>();
  return {
    ...actual,
    deliveriesApi: { list: vi.fn(), setStatus: vi.fn() },
    adminApi: { ...actual.adminApi, auditLogs: vi.fn() },
  };
});

import { deliveriesApi, adminApi, type Delivery, type AuditLog } from "../../services/api";

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("fm_lang", "bn");
  vi.clearAllMocks();
});

describe("ND-2 (v7.18 SQA): upazila names in the Bangla UI", () => {
  it("translates the upazilas the SQA found still English on /farms", () => {
    expect(upazilaName("Gazipur Sadar", "bn")).toBe("গাজীপুর সদর");
    expect(upazilaName("Kapasia", "bn")).toBe("কাপাসিয়া");
  });

  it("passes English through in English mode and unknown names through unchanged", () => {
    expect(upazilaName("Kapasia", "en")).toBe("Kapasia");
    expect(upazilaName("Nowhere Sadar", "bn")).toBe("Nowhere Sadar");
    expect(upazilaName("", "bn")).toBe("");
  });

  it("still translates districts (regression guard for ND-2)", () => {
    expect(districtName("Rajshahi", "bn")).toBe("রাজশাহী");
  });
});

const DELIVERED: Delivery = {
  order_id: 9,
  product_name: "পেঁয়াজ",
  quantity: 1,
  unit: "kg",
  delivery_status: "delivered",
  district: "Rajshahi",
  farmer_name: "Nasrin Akter",
  buyer_name: "Dhaka Fresh Mart",
};

const IN_TRANSIT: Delivery = {
  order_id: 5,
  product_name: "টমেটো",
  quantity: 10,
  unit: "kg",
  delivery_status: "in_transit",
  district: "Gazipur",
  farmer_name: "Rahim Uddin",
  buyer_name: "Dhaka Fresh Mart",
};

describe("Defect 2 (v7.18 SQA): Deliveries page in Bangla", () => {
  it("shows the Bangla status badge, district and unit — never the raw English values", async () => {
    vi.mocked(deliveriesApi.list).mockResolvedValue([DELIVERED]);
    renderWithProviders(<DeliveriesPage />);
    expect(await screen.findByText("ডেলিভারি হয়েছে")).toBeInTheDocument();
    expect(screen.getByText(/রাজশাহী/)).toBeInTheDocument();
    expect(screen.getByText(/১ কেজি/)).toBeInTheDocument();
    expect(screen.queryByText("delivered")).not.toBeInTheDocument();
    expect(screen.queryByText(/Rajshahi/)).not.toBeInTheDocument();
  });
});

describe("ND-5 (v7.18 SQA): in-transit → delivered IS the completion path", () => {
  it("keeps the 'ডেলিভারি সম্পন্ন করুন' action on an in-transit delivery — completing the delivery is how the order completes (see backend test_delivery_completion_notifies_buyer_and_farmer_in_bangla); only the farmer's order-complete button is guarded", async () => {
    vi.mocked(deliveriesApi.list).mockResolvedValue([IN_TRANSIT]);
    renderWithProviders(<DeliveriesPage />);
    expect(await screen.findByRole("button", { name: "ডেলিভারি সম্পন্ন করুন" })).toBeInTheDocument();
    expect(screen.getByText(/পথে আছে/)).toBeInTheDocument();
  });
});

describe("Defect 5 (v7.18 SQA): audit-log action codes render as Bangla labels", () => {
  it("shows 'সফল লগইন' / 'ব্যর্থ লগইন' instead of login_success / login_failed", async () => {
    const logs: AuditLog[] = [
      { id: 1, action: "login_success", actor_name: "Admin", created_at: "2026-12-05T10:00:00" },
      { id: 2, action: "login_failed", actor_name: "unknown", created_at: "2026-12-05T10:05:00" },
      { id: 3, action: "manual_price_created", actor_name: "Admin", created_at: "2026-12-05T10:10:00" },
    ];
    vi.mocked(adminApi.auditLogs).mockResolvedValue({ items: logs, total: logs.length, page: 1, page_size: 10 });
    renderWithProviders(<AdminAuditLogsPage />);
    expect(await screen.findByText("সফল লগইন")).toBeInTheDocument();
    expect(screen.getByText("ব্যর্থ লগইন")).toBeInTheDocument();
    expect(screen.getByText("হাতে দাম লেখা হয়েছে")).toBeInTheDocument();
    expect(screen.queryByText("login_success")).not.toBeInTheDocument();
    expect(screen.queryByText("login_failed")).not.toBeInTheDocument();
  });
});

function DateProbe({ value }: { value: string }) {
  const { fmtDateLong, fmtDateTimeLong } = useLang();
  return (
    <div>
      <span data-testid="long">{fmtDateLong(value)}</span>
      <span data-testid="longdt">{fmtDateTimeLong(value)}</span>
    </div>
  );
}

describe("Defect 5 (v7.18 SQA): dates with the month name, never M/D/Y", () => {
  it("renders the long Bangla date with the month name and no slashes", () => {
    renderWithProviders(<DateProbe value="2026-12-05T10:30:00" />);
    const long = screen.getByTestId("long");
    expect(long.textContent).toContain("ডিসেম্বর");
    expect(long.textContent).toContain("২০২৬");
    expect(long.textContent).not.toContain("/");
    const longDt = screen.getByTestId("longdt");
    expect(longDt.textContent).toContain("ডিসেম্বর");
    expect(longDt.textContent).not.toContain("/");
    expect(longDt.textContent).not.toContain("AM");
    expect(longDt.textContent).not.toContain("PM");
  });
});
