import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "../../test/test-utils";
import { useCart } from "../../contexts/CartContext";

vi.mock("../../services/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../services/api")>();
  return {
    ...actual,
    productsApi: { list: vi.fn(), get: vi.fn() },
    ordersApi: { checkout: vi.fn(), deliveryFeeQuote: vi.fn() },
  };
});

import { ordersApi, productsApi, type Product } from "../../services/api";
import { cartWeightKg, normalizePhone, isValidPhone } from "./CartDrawer";

const PRODUCT: Product = {
  id: 1,
  farmer_id: 9,
  farmer_name: "Karim",
  name: "Tomato",
  quantity: 100,
  unit: "kg",
  price_per_unit: 30,
  district: "Gazipur",
  created_at: new Date().toISOString(),
};

const BUYER = { id: 2, name: "Buyer", email: "b@x.t", role: "buyer" };

function OpenDrawer({ view }: { view: "cart" | "checkout" }) {
  const { openCart } = useCart();
  return (
    <button type="button" onClick={() => openCart(view)}>
      open {view}
    </button>
  );
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("fm_lang", "en");
  localStorage.setItem("fm_user", JSON.stringify(BUYER));
  localStorage.setItem(
    "fm_cart",
    JSON.stringify([{ product: PRODUCT, qty: 2 }])
  );
  vi.clearAllMocks();
  (productsApi.get as Mock).mockResolvedValue(PRODUCT);
  (ordersApi.deliveryFeeQuote as Mock).mockImplementation((zone: string) =>
    Promise.resolve({ zone, weight_kg: 2, delivery_fee: zone === "outside" ? 120 : 70 })
  );
  (ordersApi.checkout as Mock).mockResolvedValue({
    checkout_id: "abc-123",
    order_ids: [7],
    subtotal: 60,
    delivery_fee: 70,
    total: 130,
    delivery_zone: "dhaka",
    weight_kg: 2,
  });
});

function openCheckout() {
  renderWithProviders(<OpenDrawer view="checkout" />);
  fireEvent.click(screen.getByRole("button", { name: "open checkout" }));
}

function fillAddressAndPhone() {
  fireEvent.change(screen.getByLabelText("Delivery address"), {
    target: { value: "House 12, Road 5, Mirpur-2, Dhaka" },
  });
  fireEvent.change(screen.getByPlaceholderText("e.g. 01712345678"), { target: { value: "01712345678" } });
}

describe("CartDrawer checkout (audit v6 + v7)", () => {
  it("P0-1: Place Order stays disabled until a real delivery address AND a valid phone are entered", async () => {
    openCheckout();
    const place = await screen.findByRole("button", { name: "Place order" });
    // Blank address: disabled from the start.
    await waitFor(() => expect(place).toBeDisabled());
    const address = screen.getByLabelText("Delivery address");
    fireEvent.change(address, { target: { value: "ab" } });
    fireEvent.blur(address);
    expect(place).toBeDisabled();
    expect(screen.getByText("Enter a delivery address (at least 5 characters)")).toBeInTheDocument();
    fireEvent.change(address, { target: { value: "House 12, Road 5, Mirpur-2, Dhaka" } });
    // Address is fine but the phone is still empty: still disabled.
    await waitFor(() => expect(place).toBeDisabled());
    const phone = screen.getByPlaceholderText("e.g. 01712345678");
    fireEvent.change(phone, { target: { value: "123" } });
    fireEvent.blur(phone);
    expect(screen.getByText("Enter a valid 11-digit mobile number (starts with 01)")).toBeInTheDocument();
    expect(place).toBeDisabled();
    fireEvent.change(phone, { target: { value: "01712345678" } });
    await waitFor(() => expect(place).toBeEnabled());
  });

  it("P0-4: checkout refreshes stale prices before Place Order", async () => {
    (productsApi.get as Mock).mockResolvedValue({ ...PRODUCT, price_per_unit: 55 });
    openCheckout();
    await waitFor(() =>
      expect(screen.getByText("Prices updated — check the new prices before placing your order")).toBeInTheDocument()
    );
    // 2 × ৳55, not the stale 2 × ৳30 snapshot (line total + breakdown).
    expect(screen.getAllByText("৳110").length).toBeGreaterThan(0);
  });

  it("P0-4: sold-out lines are dropped at checkout with a notice", async () => {
    (productsApi.get as Mock).mockResolvedValue({ ...PRODUCT, quantity: 0 });
    openCheckout();
    await waitFor(() =>
      expect(screen.getByText("Tomato removed from your cart — out of stock")).toBeInTheDocument()
    );
    expect(screen.getByText("Your cart is empty")).toBeInTheDocument();
  });

  it("P1-9: clear cart asks first; cancel keeps the cart", async () => {
    renderWithProviders(<OpenDrawer view="cart" />);
    fireEvent.click(screen.getByRole("button", { name: "open cart" }));
    await screen.findByText("Tomato");
    fireEvent.click(screen.getByRole("button", { name: "Clear cart" }));
    expect(screen.getByText("Remove all items?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByText("Tomato")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear cart" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, clear" }));
    expect(screen.getByText("Your cart is empty")).toBeInTheDocument();
  });

  it("v7: one atomic checkout call with zone + phone; success shows the fee breakdown", async () => {
    openCheckout();
    const place = await screen.findByRole("button", { name: "Place order" });
    fillAddressAndPhone();
    await waitFor(() => expect(place).toBeEnabled());
    fireEvent.click(place);
    await waitFor(() => expect(screen.getAllByText("Order placed successfully")).toHaveLength(2));
    expect(screen.getByText("Order numbers: #7")).toBeInTheDocument();
    expect(screen.getByText("Subtotal")).toBeInTheDocument();
    expect(screen.getByText("Delivery charge")).toBeInTheDocument();
    expect(screen.getByText("Total")).toBeInTheDocument();
    expect(screen.getByText("৳130")).toBeInTheDocument();
    expect(ordersApi.checkout).toHaveBeenCalledTimes(1);
    expect(ordersApi.checkout).toHaveBeenCalledWith(
      expect.objectContaining({
        lines: [{ product_id: 1, quantity: 2 }],
        delivery_address: "House 12, Road 5, Mirpur-2, Dhaka",
        delivery_zone: "dhaka",
        phone: "01712345678",
      })
    );
  });

  it("v7: switching the zone to Outside Dhaka requotes the fee (৳120)", async () => {
    openCheckout();
    await screen.findByRole("button", { name: "Place order" });
    await waitFor(() => expect(ordersApi.deliveryFeeQuote).toHaveBeenCalledWith("dhaka", 2));
    expect(screen.getByText("৳70")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "Outside Dhaka" }));
    await waitFor(() => expect(ordersApi.deliveryFeeQuote).toHaveBeenCalledWith("outside", 2));
    await waitFor(() => expect(screen.getByText("৳120")).toBeInTheDocument());
  });

  it("v7: a failed checkout leaves the cart untouched (atomic)", async () => {
    (ordersApi.checkout as Mock).mockRejectedValueOnce({
      response: { status: 409, data: { detail: "Insufficient stock for product 1" } },
    });
    openCheckout();
    const place = await screen.findByRole("button", { name: "Place order" });
    fillAddressAndPhone();
    await waitFor(() => expect(place).toBeEnabled());
    fireEvent.click(place);
    await waitFor(() =>
      expect(screen.getByText("Not enough stock — refresh the listing and try again")).toBeInTheDocument()
    );
    // The line is still in the cart — nothing was ordered, nothing was dropped.
    expect(screen.getByText(/Tomato/)).toBeInTheDocument();
  });
});

describe("cartWeightKg / phone helpers (v7 review fix)", () => {
  const line = (unit: string, qty: number) => ({ product: { ...PRODUCT, unit }, qty }) as never;
  it("sums kg quantities whatever the unit's case (server lowercases too)", () => {
    expect(cartWeightKg([line("kg", 2), line("KG", 3)])).toBe(5);
  });
  it("counts non-kg units as 1kg each", () => {
    expect(cartWeightKg([line("piece", 4), line("kg", 1)])).toBe(5);
  });
  it("normalizes +880 numbers and validates BD mobiles", () => {
    expect(normalizePhone("+880 1712-345678")).toBe("01712345678");
    expect(isValidPhone("01712345678")).toBe(true);
    expect(isValidPhone("0171234567")).toBe(false);
    expect(isValidPhone("02123456789")).toBe(false);
  });
});
