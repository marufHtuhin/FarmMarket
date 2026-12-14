import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderWithProviders } from "../../test/test-utils";
import { CART_STORAGE_KEY, cartKeyFor, useCart, type CartLine } from "../../contexts/CartContext";
import { CartButton } from "../cart/CartDrawer";
import { USER_KEY, ordersApi, type Product } from "../../services/api";

// The drawer checks out through the single atomic POST /orders/checkout
// (v7); here the endpoint is stubbed so checkout can be exercised
// without a backend. The fee quote is stubbed too (Dhaka, 2 kg → ৳70).
vi.mock("../../services/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../services/api")>();
  return {
    ...actual,
    ordersApi: { ...actual.ordersApi, create: vi.fn(), checkout: vi.fn(), deliveryFeeQuote: vi.fn() },
  };
});

const mockedCheckout = vi.mocked(ordersApi.checkout);
const mockedFeeQuote = vi.mocked(ordersApi.deliveryFeeQuote);

const BUYER = { id: 2, name: "Dhaka Fresh Mart", email: "buyer@farmmarket.demo", role: "buyer" as const };
const FARMER = { id: 1, name: "Rahim Uddin", email: "farmer@farmmarket.demo", role: "farmer" as const };
const ADMIN = { id: 9, name: "Admin", email: "admin@farmmarket.demo", role: "admin" as const };

function product(overrides: Partial<Product> = {}): Product {
  return {
    id: 3,
    farmer_id: 1,
    farmer_name: "Rahim Uddin",
    name: "Tomato",
    quantity: 100,
    unit: "kg",
    price_per_unit: 30,
    district: "Gazipur",
    ...overrides,
  };
}

function seedUser() {
  localStorage.setItem("fm_lang", "en");
  localStorage.setItem(USER_KEY, JSON.stringify(BUYER));
}

function seedUserAs(user: { id: number; name: string; email: string; role: string }) {
  localStorage.setItem("fm_lang", "en");
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

function seedCart(lines: CartLine[]) {
  // v7.26: the cart is keyed per account — seed under the key of the
  // user currently in localStorage (guest when nobody is logged in).
  const raw = localStorage.getItem(USER_KEY);
  const user = raw ? (JSON.parse(raw) as { id: number }) : null;
  localStorage.setItem(cartKeyFor(user?.id ?? null), JSON.stringify(lines));
}

/** Pre-v7.26 shared key — only the one-time migration test uses this. */
function seedLegacyCart(lines: CartLine[]) {
  localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(lines));
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("fm_lang", "en");
  mockedCheckout.mockReset();
  mockedFeeQuote.mockReset();
  (mockedFeeQuote as Mock).mockImplementation((zone: string) =>
    Promise.resolve({ zone, weight_kg: 2, delivery_fee: zone === "outside" ? 120 : 70 })
  );
  mockedCheckout.mockResolvedValue({
    message: "Order placed",
    checkout_id: "abc-123",
    order_ids: [101],
    subtotal: 60,
    delivery_fee: 70,
    total: 130,
    delivery_zone: "dhaka",
    weight_kg: 2,
  });
});

/** Tiny probe surfacing cart state + every mutation as buttons. */
function Probe() {
  const cart = useCart();
  const p = product();
  const small = product({ id: 4, name: "Potato", quantity: 3, price_per_unit: 20 });
  return (
    <div>
      <span data-testid="count">{cart.count}</span>
      <span data-testid="subtotal">{cart.subtotal}</span>
      <button type="button" onClick={() => cart.add(p, 1)}>add</button>
      <button type="button" onClick={() => cart.add(small, 5)}>add-small-5</button>
      <button type="button" onClick={() => cart.setQty(3, 0)}>qty-0</button>
      <button type="button" onClick={() => cart.setQty(3, 999)}>qty-999</button>
      <button type="button" onClick={() => cart.remove(3)}>remove</button>
      <button type="button" onClick={() => cart.clear()}>clear</button>
    </div>
  );
}

describe("CartContext", () => {
  it("adds lines and computes the subtotal", () => {
    renderWithProviders(<Probe />);
    fireEvent.click(screen.getByText("add"));
    fireEvent.click(screen.getByText("add"));
    // v7: count is DISTINCT products (lines), not total quantity — two
    // adds of the same tomato are still one line.
    expect(screen.getByTestId("count")).toHaveTextContent("1");
    expect(screen.getByTestId("subtotal")).toHaveTextContent("60");
  });

  it("v7: Maruf's badge scenario — 1kg tomato, qty+ must not change the badge", () => {
    renderWithProviders(
      <>
        <Probe />
        <CartButton />
      </>
    );
    fireEvent.click(screen.getByText("add"));
    expect(screen.getByTestId("count")).toHaveTextContent("1");
    expect(within(screen.getByRole("button", { name: "Cart" })).getByText("1")).toBeInTheDocument();
    // Quantity up to 100: still one distinct product, badge stays 1.
    fireEvent.click(screen.getByText("qty-999"));
    expect(screen.getByTestId("count")).toHaveTextContent("1");
    expect(screen.getByTestId("subtotal")).toHaveTextContent("3000");
    expect(within(screen.getByRole("button", { name: "Cart" })).getByText("1")).toBeInTheDocument();
    // A second, different product makes the badge 2.
    fireEvent.click(screen.getByText("add-small-5"));
    expect(screen.getByTestId("count")).toHaveTextContent("2");
    expect(within(screen.getByRole("button", { name: "Cart" })).getByText("2")).toBeInTheDocument();
  });

  it("clamps added quantity to available stock", () => {
    renderWithProviders(<Probe />);
    fireEvent.click(screen.getByText("add-small-5"));
    expect(screen.getByTestId("count")).toHaveTextContent("1");
    expect(screen.getByTestId("subtotal")).toHaveTextContent("60");
  });

  it("clamps setQty to 1..stock (never below 1, never above stock)", () => {
    renderWithProviders(<Probe />);
    fireEvent.click(screen.getByText("add"));
    fireEvent.click(screen.getByText("qty-0"));
    expect(screen.getByTestId("count")).toHaveTextContent("1");
    expect(screen.getByTestId("subtotal")).toHaveTextContent("30");
    fireEvent.click(screen.getByText("qty-999"));
    expect(screen.getByTestId("count")).toHaveTextContent("1");
    expect(screen.getByTestId("subtotal")).toHaveTextContent("3000");
  });

  it("removes a line and clears the cart", () => {
    renderWithProviders(<Probe />);
    fireEvent.click(screen.getByText("add"));
    fireEvent.click(screen.getByText("remove"));
    expect(screen.getByTestId("count")).toHaveTextContent("0");
    fireEvent.click(screen.getByText("add"));
    fireEvent.click(screen.getByText("clear"));
    expect(screen.getByTestId("count")).toHaveTextContent("0");
  });

  it("persists to localStorage and hydrates on load", () => {
    const first = renderWithProviders(<Probe />);
    fireEvent.click(screen.getByText("add"));
    // Guest here (no user seeded): the guest key holds the cart.
    expect(JSON.parse(localStorage.getItem(cartKeyFor(null)) || "[]")).toHaveLength(1);
    first.unmount();
    renderWithProviders(<Probe />);
    expect(screen.getByTestId("count")).toHaveTextContent("1");
    expect(screen.getByTestId("subtotal")).toHaveTextContent("30");
  });

  it("v7.26: switching accounts loads that account's cart, never the previous account's", () => {
    // Maruf's report: carted as account A, logged in as B, still saw
    // A's cart. The cart is keyed per account now.
    const OTHER_BUYER = { id: 5, name: "Other Buyer", email: "other@farmmarket.demo", role: "buyer" as const };
    seedUserAs(BUYER);
    const first = renderWithProviders(<Probe />);
    fireEvent.click(screen.getByText("add"));
    expect(screen.getByTestId("count")).toHaveTextContent("1");
    first.unmount();
    // Account B: a fresh, empty cart.
    seedUserAs(OTHER_BUYER);
    const second = renderWithProviders(<Probe />);
    expect(screen.getByTestId("count")).toHaveTextContent("0");
    second.unmount();
    // Back to account A: the cart is still there.
    seedUserAs(BUYER);
    renderWithProviders(<Probe />);
    expect(screen.getByTestId("count")).toHaveTextContent("1");
    expect(screen.getByTestId("subtotal")).toHaveTextContent("30");
  });

  it("v7.26: a pre-v7.26 shared cart migrates once to the account that loads first", () => {
    seedLegacyCart([{ product: product(), qty: 2 }]);
    renderWithProviders(<Probe />);
    expect(screen.getByTestId("count")).toHaveTextContent("1");
    expect(screen.getByTestId("subtotal")).toHaveTextContent("60");
    // The legacy key is gone — later account switches never see it again.
    expect(localStorage.getItem(CART_STORAGE_KEY)).toBeNull();
  });

  it("survives corrupt or malformed stored JSON with an empty cart", () => {
    // Seeded under the legacy key: the migration reads it (and finds it
    // corrupt) and falls back to an empty cart.
    localStorage.setItem(CART_STORAGE_KEY, "{not json");
    renderWithProviders(<Probe />);
    expect(screen.getByTestId("count")).toHaveTextContent("0");
  });

  it("ignores stored lines that are not valid cart lines", () => {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify([{ nope: true }, { product: { id: 9 }, qty: 2 }]));
    renderWithProviders(<Probe />);
    expect(screen.getByTestId("count")).toHaveTextContent("0");
  });
});

describe("CartDrawer", () => {
  it("opens from the header button and renders lines with subtotal", () => {
    seedCart([{ product: product(), qty: 2 }]);
    renderWithProviders(<CartButton />);
    fireEvent.click(screen.getByRole("button", { name: "Cart" }));
    expect(screen.getByRole("dialog", { name: "Cart" })).toBeInTheDocument();
    expect(screen.getByText("Tomato")).toBeInTheDocument();
    // Line total and subtotal are both ৳60 (2 × ৳30).
    expect(screen.getAllByText("৳60")).toHaveLength(2);
    expect(screen.getByText(/Subtotal/)).toBeInTheDocument();
  });

  it("steps quantity up and down, clamped to stock", () => {
    seedCart([{ product: product(), qty: 1 }]);
    renderWithProviders(<CartButton />);
    fireEvent.click(screen.getByRole("button", { name: "Cart" }));
    fireEvent.click(screen.getByRole("button", { name: "Increase quantity" }));
    // Line total and subtotal are both ৳60 (2 × ৳30) after stepping up.
    expect(screen.getAllByText("৳60")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Decrease quantity" }));
    expect(screen.getAllByText("৳30")).toHaveLength(2);
  });

  it("removes a line and shows the empty state", () => {
    seedCart([{ product: product(), qty: 1 }]);
    renderWithProviders(<CartButton />);
    fireEvent.click(screen.getByRole("button", { name: "Cart" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove Tomato" }));
    expect(screen.getByText("Your cart is empty")).toBeInTheDocument();
  });

  it("shows an empty state when the cart starts empty", () => {
    renderWithProviders(<CartButton />);
    fireEvent.click(screen.getByRole("button", { name: "Cart" }));
    expect(screen.getByText("Your cart is empty")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Browse the marketplace" })).toBeInTheDocument();
  });

  it("header badge is hidden when the cart is empty", () => {
    renderWithProviders(<CartButton />);
    expect(screen.queryByText("1")).not.toBeInTheDocument();
  });
});

describe("Cart checkout", () => {
  function fillCheckout() {
    fireEvent.change(screen.getByPlaceholderText("Delivery address"), { target: { value: "Mirpur-2, Dhaka" } });
    fireEvent.change(screen.getByPlaceholderText("e.g. 01712345678"), { target: { value: "01712345678" } });
  }

  it("v7.43: guest checkout when logged out — name + phone, no sign-in prompt", async () => {
    seedCart([{ product: product(), qty: 1 }]);
    renderWithProviders(<CartButton />);
    fireEvent.click(screen.getByRole("button", { name: "Cart" }));
    fireEvent.click(screen.getByRole("button", { name: "Checkout" }));
    // Guest flow replaces the old sign-in prompt.
    expect(screen.queryByText("Sign in to place your order")).not.toBeInTheDocument();
    expect(screen.getByText("Order without an account — just your name and mobile number.")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("Your name"), { target: { value: "Guest Buyer" } });
    fillCheckout();
    const place = screen.getByRole("button", { name: "Place order" });
    await waitFor(() => expect(place).toBeEnabled());
    fireEvent.click(place);
    await waitFor(() => expect(mockedCheckout).toHaveBeenCalledTimes(1));
    expect(mockedCheckout).toHaveBeenCalledWith({
      lines: [{ product_id: 3, quantity: 1 }],
      delivery_address: "Mirpur-2, Dhaka",
      delivery_zone: "dhaka",
      phone: "01712345678",
      guest_name: "Guest Buyer",
    });
  });

  it("v7: one atomic checkout for all lines, COD only, one delivery fee, cart cleared", async () => {
    seedUser();
    seedCart([
      { product: product(), qty: 2 },
      { product: product({ id: 4, name: "Potato", quantity: 50, price_per_unit: 20 }), qty: 1 },
    ]);
    mockedCheckout.mockResolvedValue({
      message: "Order placed",
      checkout_id: "abc-123",
      order_ids: [101, 102],
      subtotal: 80,
      delivery_fee: 70,
      total: 150,
      delivery_zone: "dhaka",
      weight_kg: 3,
    });
    renderWithProviders(<CartButton />);
    fireEvent.click(screen.getByRole("button", { name: "Cart" }));
    fireEvent.click(screen.getByRole("button", { name: "Checkout" }));
    fillCheckout();
    // COD only: stated as text, no payment selector, no bKash/Nagad anywhere.
    expect(screen.getByText("Payment method: Cash on Delivery")).toBeInTheDocument();
    expect(screen.queryByText("bKash")).not.toBeInTheDocument();
    expect(screen.queryByText("Nagad")).not.toBeInTheDocument();
    const place = screen.getByRole("button", { name: "Place order" });
    await waitFor(() => expect(place).toBeEnabled());
    fireEvent.click(place);

    await waitFor(() => expect(screen.getByText("Order numbers: #101, #102")).toBeInTheDocument());
    // The success heading and the success body both carry the message.
    expect(screen.getAllByText("Order placed successfully")).toHaveLength(2);
    // One fee for the whole checkout, not one per line.
    expect(screen.getByText("Delivery charge")).toBeInTheDocument();
    expect(screen.getByText("৳150")).toBeInTheDocument();
    expect(mockedCheckout).toHaveBeenCalledTimes(1);
    expect(mockedCheckout).toHaveBeenCalledWith({
      lines: [
        { product_id: 3, quantity: 2 },
        { product_id: 4, quantity: 1 },
      ],
      delivery_address: "Mirpur-2, Dhaka",
      delivery_zone: "dhaka",
      phone: "01712345678",
    });
    await waitFor(() => expect(localStorage.getItem(cartKeyFor(BUYER.id))).toBe("[]"));
  });

  it("checks out with Cash on Delivery after raising the quantity in the drawer", async () => {
    // Regression for Maruf's v4 report: add -> qty+ -> checkout COD
    // placed no order at all. The flow itself must post quantity 2 with
    // payment_method cod and show the created order number.
    seedUser();
    seedCart([{ product: product(), qty: 1 }]);
    mockedCheckout.mockResolvedValue({
      message: "Order placed",
      checkout_id: "abc-123",
      order_ids: [301],
      subtotal: 60,
      delivery_fee: 70,
      total: 130,
      delivery_zone: "dhaka",
      weight_kg: 2,
    });
    renderWithProviders(<CartButton />);
    fireEvent.click(screen.getByRole("button", { name: "Cart" }));
    fireEvent.click(screen.getByRole("button", { name: "Increase quantity" }));
    expect(screen.getAllByText("৳60")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Checkout" }));
    fillCheckout();
    const place = screen.getByRole("button", { name: "Place order" });
    await waitFor(() => expect(place).toBeEnabled());
    fireEvent.click(place);

    await waitFor(() => expect(screen.getByText("Order numbers: #301")).toBeInTheDocument());
    expect(mockedCheckout).toHaveBeenCalledTimes(1);
    expect(mockedCheckout).toHaveBeenCalledWith(
      expect.objectContaining({ lines: [{ product_id: 3, quantity: 2 }] })
    );
    await waitFor(() => expect(localStorage.getItem(cartKeyFor(BUYER.id))).toBe("[]"));
  });

  it("shows Cash on Delivery as the payment method and gates Place Order on address + phone", async () => {
    seedUser();
    seedCart([{ product: product(), qty: 1 }]);
    renderWithProviders(<CartButton />);
    fireEvent.click(screen.getByRole("button", { name: "Cart" }));
    fireEvent.click(screen.getByRole("button", { name: "Checkout" }));
    expect(screen.getByText("Payment method: Cash on Delivery")).toBeInTheDocument();
    // Audit v6 P0-1: Place Order stays disabled on a blank address.
    const place = screen.getByRole("button", { name: "Place order" });
    expect(place).toBeDisabled();
    fireEvent.change(screen.getByPlaceholderText("Delivery address"), { target: { value: "Mirpur-2, Dhaka" } });
    // Address alone is not enough in v7: the phone is required too.
    expect(place).toBeDisabled();
    fireEvent.change(screen.getByPlaceholderText("e.g. 01712345678"), { target: { value: "01712345678" } });
    await waitFor(() => expect(place).toBeEnabled());
    fireEvent.click(place);
    await waitFor(() => expect(mockedCheckout).toHaveBeenCalledTimes(1));
    expect(mockedCheckout).toHaveBeenCalledWith(
      expect.objectContaining({ delivery_zone: "dhaka", phone: "01712345678" })
    );
  });

  it("v7: a failed checkout keeps the whole cart and reports the error (atomic)", async () => {
    seedUser();
    seedCart([
      { product: product(), qty: 1 },
      { product: product({ id: 4, name: "Potato", quantity: 50, price_per_unit: 20 }), qty: 1 },
    ]);
    mockedCheckout.mockRejectedValueOnce({
      response: { status: 409, data: { detail: "Insufficient stock for product 3" } },
    });
    renderWithProviders(<CartButton />);
    fireEvent.click(screen.getByRole("button", { name: "Cart" }));
    fireEvent.click(screen.getByRole("button", { name: "Checkout" }));
    fillCheckout();
    const place = screen.getByRole("button", { name: "Place order" });
    await waitFor(() => expect(place).toBeEnabled());
    fireEvent.click(place);

    await waitFor(() =>
      expect(screen.getByText("Not enough stock — refresh the listing and try again")).toBeInTheDocument()
    );
    // Atomic: NO order was created, so both lines stay in the cart.
    expect(screen.getByText(/Tomato/)).toBeInTheDocument();
    expect(screen.getByText(/Potato/)).toBeInTheDocument();
    const stored = JSON.parse(localStorage.getItem(cartKeyFor(BUYER.id)) || "[]");
    expect(stored).toHaveLength(2);
  });
});

describe("v7.12: farmers and admins cannot order", () => {
  it("hides the header cart button for farmer/admin, shows it for buyer", () => {
    // Non-empty cart, so the hiding is about the role, not an empty cart.
    // v7.26: the floating pill is gone entirely — only the header button
    // remains to show or hide.
    seedCart([{ product: product(), qty: 2 }]);
    for (const u of [FARMER, ADMIN]) {
      localStorage.clear();
      localStorage.setItem("fm_lang", "en");
      seedUserAs(u);
      seedCart([{ product: product(), qty: 2 }]);
      const { unmount } = renderWithProviders(<CartButton />);
      expect(screen.queryByRole("button", { name: "Cart" })).not.toBeInTheDocument();
      unmount();
    }
    localStorage.clear();
    localStorage.setItem("fm_lang", "en");
    seedUserAs(BUYER);
    seedCart([{ product: product(), qty: 2 }]);
    renderWithProviders(<CartButton />);
    expect(screen.getByRole("button", { name: "Cart" })).toBeInTheDocument();
  });
});
