import { beforeEach, describe, expect, it } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "../../test/test-utils";
import { ProductCard } from "../ProductCard";
import { cartKeyFor } from "../../contexts/CartContext";
import { USER_KEY, type Product } from "../../services/api";

/** Phase 11 (audit/p11-13): ProductCard had no tests. Covers rendering,
 * the low-stock boundary (qty 0 / 1-5 / 6+), role-gated action buttons,
 * and adding to the cart (the button does NOT open the order modal). */

const BUYER = { id: 2, name: "Dhaka Fresh Mart", email: "buyer@farmmarket.demo", role: "buyer" as const };
const FARMER = { id: 1, name: "Rahim Uddin", email: "farmer@farmmarket.demo", role: "farmer" as const };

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
    description: "Fresh red tomatoes",
    ...overrides,
  };
}

function seedUser(user: typeof BUYER | typeof FARMER | null) {
  localStorage.clear();
  localStorage.setItem("fm_lang", "en");
  if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
}

beforeEach(() => {
  localStorage.clear();
});

describe("ProductCard rendering", () => {
  it("renders name, price, district and unit badge (stock lives on the detail page)", () => {
    seedUser(BUYER);
    renderWithProviders(<ProductCard product={product()} />);
    expect(screen.getByRole("heading", { name: "Tomato" })).toBeInTheDocument();
    expect(screen.getByText(/30/)).toBeInTheDocument();
    expect(screen.getByText("Gazipur")).toBeInTheDocument();
    // The meta line is district-only so it never clips at 5-col widths.
    expect(screen.queryByText(/Available/)).not.toBeInTheDocument();
    // Weight badge (top-right white pill) shows the pricing unit.
    expect(screen.getByText("kg")).toBeInTheDocument();
  });

  it("shows no seller name, description or discount on the card", () => {
    seedUser(BUYER);
    renderWithProviders(<ProductCard product={product()} />);
    // Bismillah anatomy: no seller, no description, and no discount pill —
    // the Product type carries no previous-price field.
    expect(screen.queryByText("Rahim Uddin")).not.toBeInTheDocument();
    expect(screen.queryByText("Fresh red tomatoes")).not.toBeInTheDocument();
    expect(screen.queryByText(/% ?OFF/i)).not.toBeInTheDocument();
  });

  it("keeps a space after the seller label colon (v7.24 — JSX eats it)", () => {
    seedUser(BUYER);
    renderWithProviders(<ProductCard product={product()} />);
    // JSX trims "{t(\"gb_seller\")}: {sellerName}" to "Seller:Rahim Uddin";
    // the explicit {" "} node keeps the space.
    expect(screen.getByText("Seller: Rahim Uddin")).toBeInTheDocument();
  });

  it("links the card title to the product detail page", () => {
    seedUser(null);
    renderWithProviders(<ProductCard product={product()} />);
    const link = screen.getByRole("heading", { name: "Tomato" }).closest("a");
    expect(link).toHaveAttribute("href", "/marketplace/3");
  });
});

describe("ProductCard low-stock badge", () => {
  it.each([1, 5])("shows Low stock at quantity %s", (qty) => {
    seedUser(null);
    renderWithProviders(<ProductCard product={product({ quantity: qty })} />);
    expect(screen.getByText("Low stock")).toBeInTheDocument();
  });

  it.each([0, 6, 100])("hides Low stock at quantity %s", (qty) => {
    seedUser(null);
    renderWithProviders(<ProductCard product={product({ quantity: qty })} />);
    expect(screen.queryByText("Low stock")).not.toBeInTheDocument();
  });
});

describe("ProductCard Best Selling pill", () => {
  it("shows Best Selling only when the parent marks it a top seller", () => {
    seedUser(null);
    renderWithProviders(<ProductCard product={product({ sold_count: 12 })} bestSeller />);
    expect(screen.getByText("Best Selling")).toBeInTheDocument();
  });

  it("shows no Best Selling pill without the flag, even with real sales", () => {
    seedUser(null);
    renderWithProviders(<ProductCard product={product({ sold_count: 12 })} />);
    expect(screen.queryByText("Best Selling")).not.toBeInTheDocument();
  });

  it("shows no Best Selling pill when sold_count is missing", () => {
    seedUser(null);
    renderWithProviders(<ProductCard product={product()} bestSeller={false} />);
    expect(screen.queryByText("Best Selling")).not.toBeInTheDocument();
  });

  it("shows no Save-% pill or struck price — no old price exists", () => {
    seedUser(null);
    renderWithProviders(<ProductCard product={product({ sold_count: 12 })} bestSeller />);
    expect(screen.queryByText(/% ?OFF/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Save/i)).not.toBeInTheDocument();
  });
});

describe("ProductCard role-gated actions", () => {
  it("shows Add to Cart and Make an offer buttons to a buyer with stock", () => {
    seedUser(BUYER);
    renderWithProviders(<ProductCard product={product()} />);
    expect(screen.getByRole("button", { name: /Add to Cart/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Make an offer/ })).toBeInTheDocument();
  });

  it("hides the action buttons from a buyer when out of stock", () => {
    seedUser(BUYER);
    renderWithProviders(<ProductCard product={product({ quantity: 0 })} />);
    expect(screen.queryByRole("button", { name: /Add to Cart/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Make an offer/ })).not.toBeInTheDocument();
  });

  it("hides the action buttons from a farmer", () => {
    seedUser(FARMER);
    renderWithProviders(<ProductCard product={product()} />);
    expect(screen.queryByRole("button", { name: /Add to Cart/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Make an offer/ })).not.toBeInTheDocument();
  });

  it("shows Add to Cart to a logged-out visitor (guests can fill the cart; checkout prompts sign-in) but hides Make an offer", () => {
    seedUser(null);
    renderWithProviders(<ProductCard product={product()} />);
    expect(screen.getByRole("button", { name: /Add to Cart/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Make an offer/ })).not.toBeInTheDocument();
  });

  it("adds the product to the cart when a buyer clicks Add to Cart (no order modal)", () => {
    seedUser(BUYER);
    renderWithProviders(<ProductCard product={product()} />);
    fireEvent.click(screen.getByRole("button", { name: /Add to Cart/ }));
    expect(screen.queryByRole("dialog", { name: /Order: Tomato/ })).not.toBeInTheDocument();
    expect(screen.getByText("Added to cart")).toBeInTheDocument();
    const stored = JSON.parse(localStorage.getItem(cartKeyFor(BUYER.id)) || "[]");
    expect(stored).toHaveLength(1);
    expect(stored[0].product.id).toBe(3);
    expect(stored[0].qty).toBe(1);
  });

  it("opens the offer modal when a buyer clicks Make an offer", () => {
    seedUser(BUYER);
    renderWithProviders(<ProductCard product={product()} />);
    fireEvent.click(screen.getByRole("button", { name: /Make an offer/ }));
    expect(screen.getByRole("dialog", { name: "Make an offer: Tomato" })).toBeInTheDocument();
  });
});
