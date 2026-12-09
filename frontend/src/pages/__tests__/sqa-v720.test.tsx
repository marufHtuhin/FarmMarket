import { describe, expect, it, vi, beforeEach, type Mock } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { Route, Routes } from "react-router-dom";
import { renderWithProviders } from "../../test/test-utils";
import { useLang } from "../../i18n/LanguageContext";
import { OrderDetailPage } from "../OrderDetail";
import { AdminUsersPage } from "../AdminUsers";

vi.mock("../../services/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../services/api")>();
  return {
    ...actual,
    ordersApi: { ...actual.ordersApi, track: vi.fn(), listMine: vi.fn(), get: vi.fn() },
    transportersApi: { ...actual.transportersApi, list: vi.fn() },
    deliveryPartnersApi: { ...actual.deliveryPartnersApi, list: vi.fn(), listAdmin: vi.fn() },
    adminApi: { users: vi.fn(), verifyUser: vi.fn() },
  };
});

import { ordersApi, transportersApi, deliveryPartnersApi, adminApi } from "../../services/api";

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

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("fm_lang", "bn");
  vi.clearAllMocks();
  (ordersApi.listMine as Mock).mockResolvedValue([]);
  (transportersApi.list as Mock).mockResolvedValue([]);
  (deliveryPartnersApi.list as Mock).mockResolvedValue([]);
});

describe("OrderDetail timeline first step (v7.20, SQA defect F)", () => {
  beforeEach(() => {
    localStorage.setItem("fm_user", JSON.stringify(FARMER));
  });

  it("labels the first step 'অর্ডার করা হয়েছে' — the /track fix covered a different component", async () => {
    (ordersApi.get as Mock).mockResolvedValue(orderWith("not_assigned"));
    renderWithProviders(
      <Routes>
        <Route path="/orders/:id" element={<OrderDetailPage />} />
      </Routes>,
      { route: "/orders/5" }
    );
    await waitFor(() => expect(screen.getByText(/টমেটো/)).toBeInTheDocument());
    // Scope to the delivery timeline (role=list, labelled "ডেলিভারির অবস্থা"):
    // the status field above it legitimately still reads "নির্ধারণ হয়নি".
    const timeline = within(screen.getByRole("list", { name: "ডেলিভারির অবস্থা" }));
    expect(timeline.getByText("অর্ডার করা হয়েছে")).toBeInTheDocument();
    expect(timeline.queryByText("নির্ধারণ হয়নি")).not.toBeInTheDocument();
  });
});

describe("Data-sources DAM note (v7.32)", () => {
  function NoteProbe() {
    const { t } = useLang();
    return <span>{t("dsNoteDam")}</span>;
  }

  it("says DAM prices arrive via Dordekha, with no direct public API claim", () => {
    renderWithProviders(<NoteProbe />);
    const text = screen.getByText(/Dordekha/).textContent || "";
    expect(text).toContain("সরাসরি পাবলিক API নেই");
  });
});

describe("Admin Users verification column (v7.20, SQA minor 6d)", () => {
  const USERS = [
    { id: 1, name: "Admin", email: "admin@farmmarket.demo", role: "admin", district: "Dhaka", is_verified: false, created_at: "2026-11-18T10:00:00" },
    { id: 2, name: "Rahim Uddin", email: "farmer@farmmarket.demo", role: "farmer", district: "Gazipur", is_verified: false, created_at: "2026-11-18T10:00:00" },
  ];

  it("shows '—' for the admin account — the badge is an admin-set seller badge, the admin is the verifier", async () => {
    (adminApi.users as Mock).mockResolvedValue({ items: USERS, total: 2 });
    renderWithProviders(<AdminUsersPage />);
    await waitFor(() => expect(screen.getByText("Rahim Uddin")).toBeInTheDocument());
    const table = within(screen.getByRole("table"));
    // v7.24: the admin row's name cell renders the Bangla role label
    // "অ্যাডমিন" (stored name "Admin" is the role word, not a name) —
    // no raw "Admin" remains anywhere in the table.
    // "অ্যাডমিন" appears twice in the row (name cell + role cell) —
    // either resolves to the same <tr>. Scoped to the table: the page
    // header/filter outside it also contains the word.
    const adminRow = table.getAllByText("অ্যাডমিন")[0].closest("tr") as HTMLElement;
    // Admin row: dash, no verify toggle.
    expect(within(adminRow).getByText("—")).toBeInTheDocument();
    expect(within(adminRow).queryByRole("button")).not.toBeInTheDocument();
    // Farmer row still gets the badge + toggle.
    const farmerRow = screen.getByText("Rahim Uddin").closest("tr") as HTMLElement;
    expect(within(farmerRow).getByText("যাচাই হয়নি")).toBeInTheDocument();
    expect(within(farmerRow).getByRole("button", { name: "যাচাই করুন" })).toBeInTheDocument();
    expect(table.queryByText("Admin")).not.toBeInTheDocument();
  });
});
