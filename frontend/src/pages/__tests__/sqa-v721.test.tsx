import { describe, expect, it, vi, beforeEach, type Mock } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderWithProviders } from "../../test/test-utils";
import { LanguageProvider } from "../../i18n/LanguageContext";
import { AuthProvider } from "../../contexts/AuthContext";
import { ToastProvider } from "../../contexts/ToastContext";
import { MessagesPage } from "../Messages";
import { OrdersPage } from "../Orders";
import { OrderDetailPage } from "../OrderDetail";
import { NotificationsPage } from "../Notifications";
import { MessageButton } from "../../components/MessageButton";
import { navForRole } from "../../components/layout/nav";

vi.mock("../../services/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../services/api")>();
  return {
    ...actual,
    conversationsApi: {
      ...actual.conversationsApi,
      list: vi.fn(),
      create: vi.fn(),
      get: vi.fn(),
      unreadCount: vi.fn(),
    },
    notificationsApi: { ...actual.notificationsApi, list: vi.fn() },
    ordersApi: { ...actual.ordersApi, listMine: vi.fn(), get: vi.fn() },
    dashboardApi: { get: vi.fn() },
    productsApi: { ...actual.productsApi, list: vi.fn() },
    pricesApi: { ...actual.pricesApi, latest: vi.fn() },
    demandsApi: { ...actual.demandsApi, list: vi.fn() },
    deliveriesApi: { ...actual.deliveriesApi, list: vi.fn() },
    vehiclesApi: { ...actual.vehiclesApi, list: vi.fn() },
    transportersApi: { ...actual.transportersApi, list: vi.fn() },
    deliveryPartnersApi: { ...actual.deliveryPartnersApi, list: vi.fn(), listAdmin: vi.fn() },
  };
});

import { conversationsApi, notificationsApi, ordersApi, transportersApi, deliveryPartnersApi, dashboardApi, productsApi, pricesApi, demandsApi, deliveriesApi, vehiclesApi } from "../../services/api";
import { DashboardPage } from "../Dashboard";

const BUYER = { id: 2, name: "Dhaka Fresh Mart", email: "buyer@farmmarket.demo", role: "buyer", district: "Dhaka" };
const TRANSPORTER = { id: 3, name: "Rahim Transport", email: "transporter@farmmarket.demo", role: "transporter", district: "Dhaka" };

function emptyThread() {
  return {
    id: 9,
    farmer_id: 1,
    buyer_id: 2,
    other: { id: 1, name: "Rahim Uddin", role: "farmer", district: "Gazipur" },
    listing_id: 3,
    listing_name: "টমেটো",
    last_message: null,
    unread_count: 0,
    updated_at: "2026-12-05T18:00:00+06:00",
  };
}

function orderWithFee() {
  return {
    id: 11, product_name: "টমেটো", quantity: 1, unit: "kg", unit_price: 38,
    total_amount: 38, delivery_fee: 70, status: "accepted", delivery_status: "not_assigned",
    farmer_id: 1, buyer_id: 2, product_id: 3,
    buyer: { id: 2, name: "Dhaka Fresh Mart" },
    farmer: { id: 1, name: "Rahim Uddin" },
    delivery_partner: null, tracking_id: null,
    created_at: "2026-12-05T18:17:00+06:00",
  };
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("fm_lang", "bn");
  vi.clearAllMocks();
  (conversationsApi.list as Mock).mockResolvedValue([]);
  (conversationsApi.unreadCount as Mock).mockResolvedValue({ unread_count: 0 });
  (transportersApi.list as Mock).mockResolvedValue([]);
  (deliveryPartnersApi.list as Mock).mockResolvedValue([]);
  (ordersApi.listMine as Mock).mockResolvedValue([]);
});

describe("A: empty threads are listed (v7.21, SQA finding #1)", () => {
  beforeEach(() => {
    localStorage.setItem("fm_user", JSON.stringify(BUYER));
  });

  it("shows an empty thread with an explicit 'no messages yet' line — not a bare row, not hidden", async () => {
    (conversationsApi.list as Mock).mockResolvedValue([emptyThread()]);
    renderWithProviders(
      <Routes>
        <Route path="/messages" element={<MessagesPage />} />
      </Routes>,
      { route: "/messages" }
    );
    await waitFor(() => expect(screen.getByText("Rahim Uddin")).toBeInTheDocument());
    // The thread is findable, and the row says plainly that nothing has
    // been said yet (v7.19 hid it entirely; v7.20 opened it but the list
    // still said "no conversations").
    expect(screen.getByText("এখনো কোনো মেসেজ নেই — প্রথম মেসেজটি পাঠান।")).toBeInTheDocument();
    expect(screen.queryByText("এখনো কোনো কথোপকথন নেই।")).not.toBeInTheDocument();
  });
});

describe("B: transporter messaging (v7.21, SQA finding #2)", () => {
  it("transporter nav has মেসেজ exactly once, and no other messaging entry", () => {
    const tos = navForRole("transporter").map((e) => e.to);
    expect(tos).toContain("/messages");
    expect(tos.filter((to) => to === "/messages").length).toBe(1);
    expect(new Set(tos).size).toBe(tos.length);
  });

  it("transporter inbox copy speaks to the transporter, not the farmer/buyer", async () => {
    localStorage.setItem("fm_user", JSON.stringify(TRANSPORTER));
    renderWithProviders(
      <Routes>
        <Route path="/messages" element={<MessagesPage />} />
      </Routes>,
      { route: "/messages" }
    );
    await waitFor(() => expect(screen.getByText("আপনার ডেলিভারির ক্রেতা ও কৃষকের সঙ্গে কথা বলুন")).toBeInTheDocument());
    await waitFor(() => expect(screen.getByText("ডেলিভারির পাতা থেকে “ক্রেতাকে মেসেজ করুন” বা “কৃষককে মেসেজ করুন” বোতামে চাপ দিয়ে আলাপ শুরু করুন।")).toBeInTheDocument());
  });

  it("MessageButton passes orderId through to the create call", async () => {
    localStorage.setItem("fm_user", JSON.stringify(TRANSPORTER));
    (conversationsApi.create as Mock).mockResolvedValue(emptyThread());
    renderWithProviders(
      <MessageButton otherUserId={2} orderId={11} label="ক্রেতাকে মেসেজ করুন" />,
      { route: "/deliveries" }
    );
    fireEvent.click(screen.getByRole("button", { name: "ক্রেতাকে মেসেজ করুন" }));
    await waitFor(() =>
      expect(conversationsApi.create).toHaveBeenCalledWith({
        other_user_id: 2,
        listing_id: null,
        offer_id: null,
        order_id: 11,
      })
    );
  });
});

describe("C: payable total includes the delivery fee (v7.21, live proof)", () => {
  beforeEach(() => {
    localStorage.setItem("fm_user", JSON.stringify(BUYER));
  });

  it("order detail shows ৳১০৮ (items ৳৩৮ + fee ৳৭০) with the breakdown — no 'estimated' wording", async () => {
    (ordersApi.get as Mock).mockResolvedValue(orderWithFee());
    renderWithProviders(
      <Routes>
        <Route path="/orders/:id" element={<OrderDetailPage />} />
      </Routes>,
      { route: "/orders/11" }
    );
    await waitFor(() => expect(screen.getByText("পণ্যের মোট")).toBeInTheDocument());
    // The grand total (tile + breakdown) is the agreed ৳১০৮, twice.
    expect(screen.getAllByText("৳১০৮").length).toBeGreaterThanOrEqual(2);
    // ৳৩৮ appears as the unit price AND the items subtotal; ৳৭০ as the fee.
    expect(screen.getAllByText("৳৩৮").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("৳৭০").length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText("আনুমানিক মোট")).not.toBeInTheDocument();
    expect(screen.queryByText(/ডেলিভারি ফি অর্ডারের মোট টাকায় যোগ হয়নি/)).not.toBeInTheDocument();
  });

  it("orders list shows the same payable total as the detail page", async () => {
    (ordersApi.listMine as Mock).mockResolvedValue([orderWithFee()]);
    renderWithProviders(
      <Routes>
        <Route path="/orders" element={<OrdersPage />} />
      </Routes>,
      { route: "/orders" }
    );
    await waitFor(() => expect(screen.getByText("৳১০৮")).toBeInTheDocument());
  });

  it("dashboard recent orders show the same payable total (not items-only)", async () => {
    (dashboardApi.get as Mock).mockResolvedValue({
      role: "buyer", total_orders: 1, open_demands: 0, total_spent: 108, delivered_orders: 0,
    });
    (ordersApi.listMine as Mock).mockResolvedValue([orderWithFee()]);
    (productsApi.list as Mock).mockResolvedValue([]);
    (pricesApi.latest as Mock).mockResolvedValue({ prices: [], count: 0, as_of: "" });
    (demandsApi.list as Mock).mockResolvedValue([]);
    (deliveriesApi.list as Mock).mockResolvedValue([]);
    (vehiclesApi.list as Mock).mockResolvedValue([]);
    renderWithProviders(<DashboardPage />);
    // The recent-orders row itself shows the payable ৳১০৮ — the same
    // number the detail page and the orders list show for order #11
    // (the "মোট ব্যয়" stat card shows it too, so target the row).
    await waitFor(() => expect(screen.getByText("#11 · টমেটো")).toBeInTheDocument());
    const row = screen.getByText("#11 · টমেটো").closest("li");
    expect(row?.textContent).toContain("৳১০৮");
  });
});

describe("E: notifications appear without a manual reload (v7.21, live proof)", () => {
  it("the notifications page refetches on mount even when the cache is fresh", async () => {
    // A production-like client (30s stale window): with the old query the
    // second mount would reuse the cached list and the fresh notification
    // would only appear after a reload.
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: 30000 } },
    });
    const Wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={qc}>
        <LanguageProvider>
          <AuthProvider>
            <ToastProvider>
              <MemoryRouter initialEntries={["/notifications"]}>{children}</MemoryRouter>
            </ToastProvider>
          </AuthProvider>
        </LanguageProvider>
      </QueryClientProvider>
    );
    const first = [
      { id: 1, title: "অর্ডার আপডেট", message: "অর্ডার #10: গৃহীত হয়েছে", is_read: false, created_at: "2026-12-05T17:00:00+06:00" },
    ];
    const second = [
      ...first,
      { id: 2, title: "অর্ডার সফল হয়েছে", message: "অর্ডার #11: 1.0 কেজি টমেটো অর্ডার করা হয়েছে।", is_read: false, created_at: "2026-12-05T18:17:00+06:00" },
    ];
    (notificationsApi.list as Mock).mockResolvedValueOnce(first);
    const { unmount } = render(<NotificationsPage />, { wrapper: Wrapper });
    await waitFor(() => expect(screen.getByText("অর্ডার #10: গৃহীত হয়েছে")).toBeInTheDocument());
    // A fresh order lands; the user opens the page again.
    (notificationsApi.list as Mock).mockResolvedValueOnce(second);
    unmount();
    render(<NotificationsPage />, { wrapper: Wrapper });
    await waitFor(() => expect(screen.getByText("অর্ডার #11: 1.0 কেজি টমেটো অর্ডার করা হয়েছে।")).toBeInTheDocument());
  });
});
