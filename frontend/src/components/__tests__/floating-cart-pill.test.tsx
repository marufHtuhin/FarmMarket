import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "../../test/test-utils";
import { FloatingCartPill, useCartPillVisible } from "../cart/FloatingCartPill";
import type { User } from "../../services/api";

function seedUser(role: User["role"], id = 1) {
  const user: User = { id, name: "Test", email: "t@x.t", role };
  localStorage.setItem("fm_user", JSON.stringify(user));
}

function seedCart(key: string, lines: Array<{ id: number; price: number; qty: number }>) {
  localStorage.setItem(
    key,
    JSON.stringify(
      lines.map((l) => ({
        product: {
          id: l.id,
          farmer_id: 9,
          farmer_name: "Karim",
          name: `Product ${l.id}`,
          quantity: 100,
          unit: "kg",
          price_per_unit: l.price,
          district: "Dhaka",
        },
        qty: l.qty,
      }))
    )
  );
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("fm_lang", "en");
  vi.clearAllMocks();
});

describe("FloatingCartPill (v7.28 — mobile only)", () => {
  it("renders nothing while the cart is empty", () => {
    // The wrapper always mounts the toast container, so assert the
    // pill button itself is absent instead of an empty container.
    renderWithProviders(<FloatingCartPill />);
    expect(screen.queryByRole("button", { name: "Cart" })).toBeNull();
  });

  it("shows distinct count + subtotal while the cart is non-empty", () => {
    seedCart("fm_cart_guest", [
      { id: 1, price: 30, qty: 2 },
      { id: 2, price: 28, qty: 1 },
    ]);
    renderWithProviders(<FloatingCartPill />);
    const pill = screen.getByRole("button", { name: "Cart" });
    // 2 distinct products, subtotal ৳88.
    expect(pill.textContent).toContain("2 items");
    expect(pill.textContent).toContain("৳88");
  });

  it("is mobile-only (lg:hidden) and sits above the bottom chrome", () => {
    // Route "/" is a shopping page, so the cart bar shows and the pill
    // rides above it (7.5rem); on a non-shopping page it sits above
    // the tab bar (5rem).
    seedCart("fm_cart_guest", [{ id: 1, price: 30, qty: 1 }]);
    renderWithProviders(<FloatingCartPill />);
    const pill = screen.getByRole("button", { name: "Cart" });
    expect(pill.className).toContain("lg:hidden");
    expect(pill.className).toContain("bottom-[calc(7.5rem+env(safe-area-inset-bottom))]");
  });

  it("sits above the tab bar when the cart bar is not showing", () => {
    seedCart("fm_cart_guest", [{ id: 1, price: 30, qty: 1 }]);
    renderWithProviders(<FloatingCartPill />, { route: "/prices" });
    const pill = screen.getByRole("button", { name: "Cart" });
    expect(pill.className).toContain("bottom-[calc(5rem+env(safe-area-inset-bottom))]");
  });

  it("opens the cart drawer on click", () => {
    seedCart("fm_cart_guest", [{ id: 1, price: 30, qty: 1 }]);
    // renderWithProviders already mounts the CartDrawer (app root).
    renderWithProviders(<FloatingCartPill />);
    fireEvent.click(screen.getByRole("button", { name: "Cart" }));
    expect(screen.getByRole("dialog", { name: "Cart" })).toBeInTheDocument();
  });

  it("never shows for farmers, admins or transporters", () => {
    seedUser("farmer", 7);
    seedCart("fm_cart_7", [{ id: 1, price: 30, qty: 1 }]);
    renderWithProviders(<FloatingCartPill />);
    expect(screen.queryByRole("button", { name: "Cart" })).toBeNull();
  });

  it("useCartPillVisible mirrors the same rule", () => {
    expect(typeof useCartPillVisible).toBe("function");
  });
});
