import { describe, expect, it, vi, beforeEach, type Mock } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { Route, Routes } from "react-router-dom";
import { renderWithProviders } from "../../test/test-utils";
import { useLang } from "../../i18n/LanguageContext";
import { farmDisplayName } from "../../utils/crops";
import { TrackOrderPage } from "../TrackOrder";
import { OrderDetailPage } from "../OrderDetail";
import { AdminPartnersPage } from "../AdminPartners";

vi.mock("../../services/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../services/api")>();
  return {
    ...actual,
    ordersApi: { ...actual.ordersApi, track: vi.fn(), listMine: vi.fn(), get: vi.fn() },
    transportersApi: { ...actual.transportersApi, list: vi.fn() },
    deliveryPartnersApi: { ...actual.deliveryPartnersApi, list: vi.fn(), listAdmin: vi.fn() },
  };
});

import { ordersApi, transportersApi, deliveryPartnersApi, type DeliveryPartner } from "../../services/api";

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("fm_lang", "bn");
  vi.clearAllMocks();
  (ordersApi.listMine as Mock).mockResolvedValue([]);
  (transportersApi.list as Mock).mockResolvedValue([]);
  (deliveryPartnersApi.list as Mock).mockResolvedValue([]);
});

function DateProbe({ value }: { value: string }) {
  const { fmtDate, fmtDateTime } = useLang();
  return (
    <>
      <span data-testid="d">{fmtDate(value)}</span>
      <span data-testid="dt">{fmtDateTime(value)}</span>
    </>
  );
}

describe("Defect 5 (v7.19): month-name dates everywhere, no M/D/Y", () => {
  it("Bangla fmtDate/fmtDateTime use month names, never numeric M/D/Y", () => {
    renderWithProviders(<DateProbe value="2026-12-01T15:01:44+06:00" />);
    expect(screen.getByTestId("d").textContent).toBe("১ ডিসেম্বর, ২০২৬");
    // The hour depends on the runtime timezone; assert the shape
    // (month name + Bangla digits, no AM/PM) rather than a fixed hour.
    expect(screen.getByTestId("dt").textContent).toMatch(/^১ ডিসেম্বর, ২০২৬ এ [০-৯]{2}:[০-৯]{2}$/);
    expect(screen.getByTestId("d").textContent).not.toMatch(/\d+\/\d+\/\d+/);
    expect(screen.getByTestId("dt").textContent).not.toMatch(/\d+\/\d+\/\d+/);
  });

  it("English fmtDate/fmtDateTime also use month names", () => {
    localStorage.setItem("fm_lang", "en");
    renderWithProviders(<DateProbe value="2026-12-01T15:01:44+06:00" />);
    expect(screen.getByTestId("d").textContent).toBe("December 1, 2026");
    expect(screen.getByTestId("dt").textContent).toMatch(/December 1, 2026 at \d{1,2}:\d{2} (AM|PM)/);
  });
});

describe("ND-2 (v7.19): farm card titles render the location in Bangla", () => {
  const gazipurSadar = { name: "Uddin Farm — Gazipur Sadar", district: "Gazipur", upazila: "Gazipur Sadar" };
  const kapasia = { name: "Uddin Farm — Kapasia", district: "Gazipur", upazila: "Kapasia" };

  it("swaps a stored Latin location suffix for the Bangla one", () => {
    expect(farmDisplayName(gazipurSadar, "bn")).toBe("Uddin Farm — গাজীপুর সদর");
    expect(farmDisplayName(kapasia, "bn")).toBe("Uddin Farm — কাপাসিয়া");
  });

  it("leaves names already carrying the Bangla suffix (new seeds) alone", () => {
    expect(farmDisplayName({ name: "Uddin Farm — গাজীপুর সদর", district: "Gazipur", upazila: "Gazipur Sadar" }, "bn"))
      .toBe("Uddin Farm — গাজীপুর সদর");
  });

  it("leaves plain names without a location suffix alone, and English mode passes through", () => {
    expect(farmDisplayName({ name: "Uddin Farm", district: "Gazipur", upazila: "Gazipur Sadar" }, "bn")).toBe("Uddin Farm");
    expect(farmDisplayName(gazipurSadar, "en")).toBe("Uddin Farm — Gazipur Sadar");
  });
});

describe("Defect 6 (v7.19): /track timeline first step is a step name", () => {
  it("labels the first step 'অর্ডার করা হয়েছে', not the status 'নির্ধারণ হয়নি'", async () => {
    (ordersApi.track as Mock).mockResolvedValue({
      id: 7, product_name: "পেঁয়াজ", quantity: 1, unit: "kg", unit_price: 65,
      total_amount: 65, delivery_fee: 70, status: "pending", delivery_status: "not_assigned",
      delivery_partner: null, tracking_id: null, created_at: new Date().toISOString(),
    });
    renderWithProviders(<TrackOrderPage />);
    fireEvent.change(screen.getByLabelText("অর্ডার নম্বর"), { target: { value: "7" } });
    fireEvent.change(screen.getByLabelText("মোবাইল নম্বর"), { target: { value: "01710000002" } });
    const track = screen.getByRole("button", { name: "খুঁজুন" });
    await waitFor(() => expect(track).toBeEnabled());
    fireEvent.click(track);
    await waitFor(() => expect(screen.getByText("পেঁয়াজ")).toBeInTheDocument());
    expect(screen.getByText("অর্ডার করা হয়েছে")).toBeInTheDocument();
    expect(screen.queryByText("নির্ধারণ হয়নি")).not.toBeInTheDocument();
  });
});

const FARMER = { id: 1, name: "Rahim Uddin", email: "farmer@farmmarket.demo", role: "farmer", district: "Gazipur" };

function orderWith(deliveryStatus: string) {
  return {
    id: 5, product_name: "টমেটো", quantity: 10, unit: "kg", unit_price: 38,
    total_amount: 380, status: "accepted", delivery_status: deliveryStatus,
    farmer_id: 1, buyer_id: 2, product_id: 3,
    buyer: { id: 2, name: "Dhaka Fresh Mart" },
    farmer: { id: 1, name: "Rahim Uddin" },
    delivery_partner: deliveryStatus === "in_transit"
      ? { id: 1, name: "Steadfast Courier", slug: "steadfast", website: "https://steadfast.com.bd" }
      : null,
    tracking_id: deliveryStatus === "in_transit" ? "SF1" : null,
    created_at: "2026-12-03T15:16:03+06:00",
  };
}

describe("Defect 5 (v7.19): no reassignment offered while a delivery is active", () => {
  beforeEach(() => {
    localStorage.setItem("fm_user", JSON.stringify(FARMER));
  });

  it("hides the assignment section for an in-transit delivery (live order #5)", async () => {
    (ordersApi.get as Mock).mockResolvedValue(orderWith("in_transit"));
    renderWithProviders(
      <Routes>
        <Route path="/orders/:id" element={<OrderDetailPage />} />
      </Routes>,
      { route: "/orders/5" }
    );
    await waitFor(() => expect(screen.getByText(/টমেটো/)).toBeInTheDocument());
    expect(screen.queryByText("ডেলিভারি নিয়োগ করুন")).not.toBeInTheDocument();
  });

  it("shows the assignment section while no delivery is active", async () => {
    (ordersApi.get as Mock).mockResolvedValue(orderWith("not_assigned"));
    renderWithProviders(
      <Routes>
        <Route path="/orders/:id" element={<OrderDetailPage />} />
      </Routes>,
      { route: "/orders/5" }
    );
    await waitFor(() => expect(screen.getByText(/টমেটো/)).toBeInTheDocument());
    expect(screen.getByText("ডেলিভারি নিয়োগ করুন")).toBeInTheDocument();
  });
});

describe("Defect 6 (v7.19): delivery-partner fee empty state says what to do", () => {
  const partner = (over: Partial<DeliveryPartner>): DeliveryPartner => ({
    id: 1, name: "Steadfast Courier", slug: "steadfast", website: "https://steadfast.com.bd",
    coverage: "সারাদেশ", cod_supported: true, is_active: true,
    base_fee: null, per_kg_fee: null, cod_fee: null, ...over,
  });

  it("shows the fee hint when any partner has unset fees", async () => {
    (deliveryPartnersApi.listAdmin as Mock).mockResolvedValue([
      partner({}),
      partner({ id: 2, name: "Pathao Courier", slug: "pathao", base_fee: 60, per_kg_fee: 5, cod_fee: 0 }),
    ]);
    renderWithProviders(<AdminPartnersPage />);
    await waitFor(() => expect(screen.getByText("Steadfast Courier")).toBeInTheDocument());
    expect(screen.getByText(/ফি এখনো নির্ধারণ হয়নি/)).toBeInTheDocument();
    expect(screen.getAllByText("এখনো নির্ধারণ হয়নি").length).toBeGreaterThan(0);
  });

  it("hides the fee hint when every partner has fees set", async () => {
    (deliveryPartnersApi.listAdmin as Mock).mockResolvedValue([
      partner({ base_fee: 60, per_kg_fee: 5, cod_fee: 0 }),
    ]);
    renderWithProviders(<AdminPartnersPage />);
    await waitFor(() => expect(screen.getByText("Steadfast Courier")).toBeInTheDocument());
    expect(screen.queryByText(/ফি এখনো নির্ধারণ হয়নি/)).not.toBeInTheDocument();
  });
});
