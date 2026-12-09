import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { renderWithProviders } from "../../test/test-utils";
import { BottomNav } from "../layout/BottomNav";
import { AppLayout } from "../layout/AppLayout";
import { ThemeProvider } from "../../contexts/ThemeContext";
import type { User } from "../../services/api";

function seedUser(role: User["role"], id = 1) {
  const user: User = { id, name: "Test", email: "t@x.t", role };
  localStorage.setItem("fm_user", JSON.stringify(user));
}

function seedGuestCart(lines: Array<{ id: number; price: number; qty: number }>) {
  localStorage.setItem(
    "fm_cart_guest",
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

describe("BottomNav (v7.32 — Home/Menu/Cart/বাজারদর mobile tabs)", () => {
  it("shows HOME, MENU, CART, MARKET PRICES for guests — no Search/Account tab", () => {
    renderWithProviders(<BottomNav onMenu={() => {}} />);
    expect(screen.getByRole("link", { name: "Home" })).toHaveAttribute("href", "/");
    expect(screen.getByRole("button", { name: "Menu" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cart" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Market prices" })).toHaveAttribute("href", "/prices");
    expect(screen.queryByRole("link", { name: "Search" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Account" })).not.toBeInTheDocument();
  });

  it.each(["buyer", "farmer", "transporter"] as const)(
    "HOME goes to /dashboard for logged-in %s, with no Account tab",
    (role) => {
      seedUser(role);
      renderWithProviders(<BottomNav onMenu={() => {}} />);
      expect(screen.getByRole("link", { name: "Home" })).toHaveAttribute("href", "/dashboard");
      expect(screen.queryByRole("link", { name: "Account" })).not.toBeInTheDocument();
    },
  );

  it("HOME goes to /admin for admin, with no Account tab", () => {
    seedUser("admin");
    renderWithProviders(<BottomNav onMenu={() => {}} />);
    expect(screen.getByRole("link", { name: "Home" })).toHaveAttribute("href", "/admin");
    expect(screen.queryByRole("link", { name: "Account" })).not.toBeInTheDocument();
  });

  it("logged-in mobile drawer has Marketplace once, no Dashboard/Market prices duplicate", () => {
    seedUser("buyer");
    renderWithProviders(<ThemeProvider><AppLayout /></ThemeProvider>, { route: "/dashboard" });
    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    const drawer = screen.getByRole("dialog", { name: "Menu" });
    expect(within(drawer).getByRole("link", { name: "Marketplace" })).toHaveAttribute(
      "href", "/marketplace",
    );
    expect(within(drawer).queryByRole("link", { name: "Dashboard" })).not.toBeInTheDocument();
    expect(within(drawer).queryByRole("link", { name: "Market prices" })).not.toBeInTheDocument();
    // v7.38: Smart Match + Orders live in the drawer — the 4-tab bar
    // (Home/Menu/Cart/Prices) does not own them, so filtering them out
    // left /matches unreachable on phone.
    expect(within(drawer).getByRole("link", { name: "Smart matches" })).toHaveAttribute("href", "/matches");
    expect(within(drawer).getByRole("link", { name: "Orders" })).toHaveAttribute("href", "/orders");
  });

  it("admin drawer has Orders but no Smart matches (role visibility)", () => {
    seedUser("admin");
    renderWithProviders(<ThemeProvider><AppLayout /></ThemeProvider>, { route: "/admin" });
    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    const drawer = screen.getByRole("dialog", { name: "Menu" });
    expect(within(drawer).getByRole("link", { name: "Orders" })).toHaveAttribute("href", "/orders");
    expect(within(drawer).queryByRole("link", { name: "Smart matches" })).not.toBeInTheDocument();
  });

  it("MENU opens the drawer via onMenu", () => {
    const onMenu = vi.fn();
    renderWithProviders(<BottomNav onMenu={onMenu} />);
    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    expect(onMenu).toHaveBeenCalledTimes(1);
  });

  it("CART opens the cart drawer", () => {
    // renderWithProviders already mounts the CartDrawer (app root).
    renderWithProviders(<BottomNav onMenu={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Cart" }));
    expect(screen.getByRole("dialog", { name: "Cart" })).toBeInTheDocument();
  });

  it("the CART badge counts DISTINCT products, never total quantity", () => {
    // 2 lines: 3kg of product 1 + 1kg of product 2 = 4 units, 2 products.
    seedGuestCart([
      { id: 1, price: 30, qty: 3 },
      { id: 2, price: 28, qty: 1 },
    ]);
    renderWithProviders(<BottomNav onMenu={() => {}} />);
    const cart = screen.getByRole("button", { name: "Cart" });
    expect(cart.textContent).toContain("2");
    expect(cart.textContent).not.toContain("4");
  });

  it("no badge while the cart is empty", () => {
    renderWithProviders(<BottomNav onMenu={() => {}} />);
    const cart = screen.getByRole("button", { name: "Cart" });
    expect(cart.querySelector("span.absolute")).toBeNull();
  });
});
