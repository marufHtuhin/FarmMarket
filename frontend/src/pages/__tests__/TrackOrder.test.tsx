import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "../../test/test-utils";
import { TrackOrderPage } from "../TrackOrder";

vi.mock("../../services/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../services/api")>();
  return {
    ...actual,
    ordersApi: { ...actual.ordersApi, track: vi.fn(), listMine: vi.fn() },
  };
});

import { ordersApi } from "../../services/api";

const TRACKED = {
  id: 7,
  product_name: "Tomato",
  quantity: 2,
  unit: "kg",
  unit_price: 30,
  total_amount: 60,
  delivery_fee: 70,
  status: "accepted",
  delivery_status: "assigned",
  delivery_partner: { id: 1, name: "Steadfast", slug: "steadfast", website: "https://steadfast.com.bd" },
  tracking_id: "SF12345",
  created_at: new Date().toISOString(),
};

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("fm_lang", "en");
  vi.clearAllMocks();
  (ordersApi.listMine as Mock).mockResolvedValue([]);
});

function fillLookup(id = "7", phone = "01712345678") {
  fireEvent.change(screen.getByLabelText("Order number"), { target: { value: id } });
  fireEvent.change(screen.getByLabelText("Mobile number"), { target: { value: phone } });
}

describe("TrackOrder (v7)", () => {
  it("guest lookup by order ID + phone shows the order with a delivery timeline", async () => {
    (ordersApi.track as Mock).mockResolvedValue(TRACKED);
    renderWithProviders(<TrackOrderPage />);
    fillLookup();
    const track = screen.getByRole("button", { name: "Track" });
    await waitFor(() => expect(track).toBeEnabled());
    fireEvent.click(track);
    await waitFor(() => expect(screen.getByText("Tomato")).toBeInTheDocument());
    expect(screen.getByText("Steadfast")).toBeInTheDocument();
    expect(screen.getByText(/Tracking link/)).toBeInTheDocument();
    // Five-step timeline: the assigned step is the current one.
    expect(screen.getByText("Assigned")).toBeInTheDocument();
    expect(screen.getByText("Delivered")).toBeInTheDocument();
    // Totals include the one delivery fee: ৳60 + ৳70 = ৳130.
    expect(screen.getByText("৳130")).toBeInTheDocument();
    expect(ordersApi.track).toHaveBeenCalledWith(7, "01712345678");
  });

  it("a wrong order ID + phone returns the generic not-found state", async () => {
    (ordersApi.track as Mock).mockRejectedValue({ response: { status: 404, data: { detail: "Order not found" } } });
    renderWithProviders(<TrackOrderPage />);
    fillLookup("999", "01999999999");
    const track = screen.getByRole("button", { name: "Track" });
    await waitFor(() => expect(track).toBeEnabled());
    fireEvent.click(track);
    await waitFor(() => expect(screen.getByText("Order not found")).toBeInTheDocument());
    expect(screen.queryByText("Tomato")).not.toBeInTheDocument();
  });

  it("the Track button stays disabled until the ID is numeric and the phone is valid", async () => {
    renderWithProviders(<TrackOrderPage />);
    const track = screen.getByRole("button", { name: "Track" });
    expect(track).toBeDisabled();
    fillLookup("7", "123");
    fireEvent.blur(screen.getByPlaceholderText("Enter the number you gave at checkout"));
    expect(track).toBeDisabled();
    expect(screen.getByText("Enter a valid 11-digit mobile number (starts with 01)")).toBeInTheDocument();
  });

  it("a logged-in user sees their own orders with a link to the detail page", async () => {
    localStorage.setItem("fm_user", JSON.stringify({ id: 2, name: "Buyer", email: "b@x.t", role: "buyer" }));
    (ordersApi.listMine as Mock).mockResolvedValue([
      { id: 7, product_name: "Tomato", quantity: 2, unit: "kg", unit_price: 30, total_amount: 60, status: "accepted", delivery_status: "assigned" },
    ]);
    renderWithProviders(<TrackOrderPage />);
    await waitFor(() => expect(screen.getByText("My Orders")).toBeInTheDocument());
    await waitFor(() => expect(screen.getByText("Tomato")).toBeInTheDocument());
    expect(screen.getByRole("link", { name: "View order" })).toHaveAttribute("href", "/orders/7");
  });

  it("N1: a logged-in buyer gets the phone prefilled from their profile", async () => {
    localStorage.setItem(
      "fm_user",
      JSON.stringify({ id: 2, name: "Dhaka Fresh Mart", email: "buyer@farmmarket.demo", role: "buyer", phone: "01710000002" })
    );
    (ordersApi.track as Mock).mockResolvedValue(TRACKED);
    renderWithProviders(<TrackOrderPage />);
    const phone = screen.getByLabelText("Mobile number") as HTMLInputElement;
    await waitFor(() => expect(phone.value).toBe("01710000002"));
    // With the phone prefilled, only the order number is needed.
    fireEvent.change(screen.getByLabelText("Order number"), { target: { value: "7" } });
    const track = screen.getByRole("button", { name: "Track" });
    await waitFor(() => expect(track).toBeEnabled());
    fireEvent.click(track);
    await waitFor(() => expect(ordersApi.track).toHaveBeenCalledWith(7, "01710000002"));
  });

  it("v7.22: a signed-in farmer does NOT get their own phone prefilled — it would make the first lookup fail", async () => {
    localStorage.setItem(
      "fm_user",
      JSON.stringify({ id: 1, name: "Rahim Uddin", email: "farmer@farmmarket.demo", role: "farmer", phone: "01710000001" })
    );
    (ordersApi.track as Mock).mockResolvedValue(TRACKED);
    renderWithProviders(<TrackOrderPage />);
    const phone = screen.getByLabelText("Mobile number") as HTMLInputElement;
    await waitFor(() => expect(phone.value).toBe(""));
    // A signed-in party needs no phone at all: the lookup goes through
    // with just the order number (the backend skips the phone match).
    fireEvent.change(screen.getByLabelText("Order number"), { target: { value: "7" } });
    const track = screen.getByRole("button", { name: "Track" });
    await waitFor(() => expect(track).toBeEnabled());
    fireEvent.click(track);
    await waitFor(() => expect(ordersApi.track).toHaveBeenCalledWith(7, ""));
  });

  it("v7.22: a signed-in transporter can look an order up with no phone either", async () => {
    localStorage.setItem(
      "fm_user",
      JSON.stringify({ id: 11, name: "Transporter", email: "transporter@farmmarket.demo", role: "transporter", phone: "01710000011" })
    );
    (ordersApi.track as Mock).mockResolvedValue(TRACKED);
    renderWithProviders(<TrackOrderPage />);
    const phone = screen.getByLabelText("Mobile number") as HTMLInputElement;
    await waitFor(() => expect(phone.value).toBe(""));
    fireEvent.change(screen.getByLabelText("Order number"), { target: { value: "7" } });
    const track = screen.getByRole("button", { name: "Track" });
    await waitFor(() => expect(track).toBeEnabled());
    fireEvent.click(track);
    await waitFor(() => expect(ordersApi.track).toHaveBeenCalledWith(7, ""));
  });
});
