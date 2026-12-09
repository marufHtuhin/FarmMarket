import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "../../test/test-utils";
import { LandingPage } from "../Landing";

vi.mock("../../services/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../services/api")>();
  return {
    ...actual,
    productsApi: { list: vi.fn(), get: vi.fn() },
  };
});

import { productsApi, type Product, type User } from "../../services/api";

function seedUser(role: User["role"]) {
  const user: User = { id: 1, name: "Test", email: "t@x.t", role };
  localStorage.setItem("fm_user", JSON.stringify(user));
}

const SOLD_PRODUCTS: Product[] = [
  {
    id: 1, farmer_id: 9, farmer_name: "Karim", name: "Tomato", quantity: 100, unit: "kg",
    price_per_unit: 30, district: "Gazipur", created_at: new Date().toISOString(),
    sold_count: 5,
  },
  {
    id: 2, farmer_id: 9, farmer_name: "Karim", name: "Potato", quantity: 50, unit: "kg",
    price_per_unit: 28, district: "Gazipur", created_at: new Date().toISOString(),
    sold_count: 3,
  },
];

const PRODUCTS: Product[] = [
  {
    id: 1, farmer_id: 9, farmer_name: "Karim", name: "Tomato", quantity: 100, unit: "kg",
    price_per_unit: 30, district: "Gazipur", created_at: new Date().toISOString(),
  },
  {
    id: 2, farmer_id: 9, farmer_name: "Karim", name: "Potato", quantity: 50, unit: "kg",
    price_per_unit: 28, district: "Gazipur", created_at: new Date().toISOString(),
  },
];

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("fm_lang", "en");
  vi.clearAllMocks();
  (productsApi.list as Mock).mockResolvedValue(PRODUCTS);
});

describe("Landing (v7)", () => {
  it("hero CTA navigates to /marketplace (not a scroll to the products section)", async () => {
    renderWithProviders(<LandingPage />);
    await waitFor(() => expect(screen.getAllByText("Tomato").length).toBeGreaterThan(0));
    const ctas = screen.getAllByRole("link", { name: /Explore marketplace/ });
    expect(ctas.length).toBeGreaterThan(0);
    for (const cta of ctas) expect(cta).toHaveAttribute("href", "/marketplace");
  });

  it("shows category rows (no Just For You section — removed v7.7)", async () => {
    renderWithProviders(<LandingPage />);
    await waitFor(() => expect(screen.getByText("Shop by category")).toBeInTheDocument());
    expect(screen.queryByText("Just For You")).not.toBeInTheDocument();
    // Category row heading (Vegetables) + its View All link to the filter.
    expect(screen.getByText("Vegetables")).toBeInTheDocument();
  });

  it("omits Top Selling when nothing has sold yet (no faked sales)", async () => {
    renderWithProviders(<LandingPage />);
    await waitFor(() => expect(screen.getByText("Shop by category")).toBeInTheDocument());
    expect(screen.queryByText("Top Selling")).not.toBeInTheDocument();
  });
});

describe("Landing best-sellers role gating (v7.15 SQA D1)", () => {
  it("shows no ordering buttons to the admin", async () => {
    seedUser("admin");
    (productsApi.list as Mock).mockResolvedValue(SOLD_PRODUCTS);
    renderWithProviders(<LandingPage />);
    await waitFor(() => expect(screen.getByText("Top Selling")).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: /Add to Cart/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Buy Now/ })).not.toBeInTheDocument();
  });

  it("shows no ordering buttons to the farmer", async () => {
    seedUser("farmer");
    (productsApi.list as Mock).mockResolvedValue(SOLD_PRODUCTS);
    renderWithProviders(<LandingPage />);
    await waitFor(() => expect(screen.getByText("Top Selling")).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: /Add to Cart/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Buy Now/ })).not.toBeInTheDocument();
  });

  it("shows ordering buttons to the buyer (positive control)", async () => {
    seedUser("buyer");
    (productsApi.list as Mock).mockResolvedValue(SOLD_PRODUCTS);
    renderWithProviders(<LandingPage />);
    await waitFor(() => expect(screen.getByText("Top Selling")).toBeInTheDocument());
    expect(screen.getAllByRole("button", { name: /Add to Cart/ }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("button", { name: /Buy Now/ }).length).toBeGreaterThan(0);
  });
});

describe("Landing mobile GhorerBazar layout (v7.28)", () => {
  const TOP5: Product[] = [
    { id: 1, farmer_id: 9, farmer_name: "Karim", name: "Tomato", quantity: 100, unit: "kg", price_per_unit: 30, district: "Gazipur", created_at: new Date().toISOString(), sold_count: 5 },
    { id: 2, farmer_id: 9, farmer_name: "Karim", name: "Potato", quantity: 50, unit: "kg", price_per_unit: 28, district: "Gazipur", created_at: new Date().toISOString(), sold_count: 4 },
    { id: 3, farmer_id: 9, farmer_name: "Karim", name: "Onion", quantity: 80, unit: "kg", price_per_unit: 45, district: "Gazipur", created_at: new Date().toISOString(), sold_count: 3 },
    { id: 4, farmer_id: 9, farmer_name: "Karim", name: "Mango", quantity: 40, unit: "kg", price_per_unit: 120, district: "Gazipur", created_at: new Date().toISOString(), sold_count: 2 },
    { id: 5, farmer_id: 9, farmer_name: "Karim", name: "Rice", quantity: 200, unit: "kg", price_per_unit: 55, district: "Gazipur", created_at: new Date().toISOString(), sold_count: 1 },
    { id: 6, farmer_id: 9, farmer_name: "Karim", name: "Banana", quantity: 60, unit: "dozen", price_per_unit: 40, district: "Gazipur", created_at: new Date().toISOString(), sold_count: 0 },
  ];

  it("mobile Top Selling grid shows the real top 5 with the Best Selling ribbon", async () => {
    (productsApi.list as Mock).mockResolvedValue(TOP5);
    const { container } = renderWithProviders(<LandingPage />);
    await waitFor(() => expect(screen.getByText("Top Selling Products")).toBeInTheDocument());
    // The mobile-only 2-col grid (lg:hidden) — distinct from the desktop
    // horizontal cards and the category carousels.
    const grid = container.querySelector(".grid-cols-2.lg\\:hidden");
    expect(grid).not.toBeNull();
    const cards = grid!.querySelectorAll("article");
    expect(cards.length).toBe(5);
    for (const card of Array.from(cards)) {
      expect(card.textContent).toContain("Best Selling");
    }
    // The unsold product (0 sold) is not a best seller anywhere.
    expect(grid!.textContent).not.toContain("Banana");
  });

  it("mobile Top Selling cards show the real price and NO invented discount", async () => {
    (productsApi.list as Mock).mockResolvedValue(TOP5);
    const { container } = renderWithProviders(<LandingPage />);
    await waitFor(() => expect(screen.getByText("Top Selling Products")).toBeInTheDocument());
    const grid = container.querySelector(".grid-cols-2.lg\\:hidden");
    expect(grid).not.toBeNull();
    expect(grid!.textContent).not.toMatch(/Save|% off|discount/i);
    expect(grid!.textContent).toContain("৳30");
  });

  it("mobile headings read Featured Categories / Top Selling Products", async () => {
    (productsApi.list as Mock).mockResolvedValue(TOP5);
    renderWithProviders(<LandingPage />);
    // Wait for the products to load (the Top Selling section only
    // renders once sold products arrive) — the category heading alone
    // renders before the query resolves.
    await waitFor(() => expect(screen.getByText("Top Selling Products")).toBeInTheDocument());
    expect(screen.getByText("Featured Categories")).toBeInTheDocument();
    // Desktop headings stay in the DOM too (responsive spans).
    expect(screen.getByText("Shop by category")).toBeInTheDocument();
    expect(screen.getByText("Top Selling")).toBeInTheDocument();
  });
});
