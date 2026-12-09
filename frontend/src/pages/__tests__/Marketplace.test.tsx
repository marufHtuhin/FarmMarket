import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "../../test/test-utils";
import { MarketplacePage } from "../Marketplace";

vi.mock("../../services/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../services/api")>();
  return { ...actual, productsApi: { list: vi.fn() } };
});

import { productsApi, type Product } from "../../services/api";

const NOW = new Date().toISOString();
const OLD = "2025-01-01T00:00:00.000Z";

const PRODUCTS: Product[] = [
  { id: 1, name: "Tomato", quantity: 100, unit: "kg", price_per_unit: 30, district: "Gazipur", created_at: NOW, sold_count: 5 },
  { id: 2, name: "Mango", quantity: 50, unit: "kg", price_per_unit: 120, district: "Dhaka", created_at: OLD, sold_count: 0 },
  { id: 3, name: "Rice", quantity: 200, unit: "kg", price_per_unit: 45, district: "Gazipur", created_at: OLD, sold_count: 2 },
  { id: 4, name: "Jute", quantity: 80, unit: "kg", price_per_unit: 20, district: "Rangpur", created_at: OLD, sold_count: 0 },
];

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("fm_lang", "en");
  vi.clearAllMocks();
  (productsApi.list as Mock).mockResolvedValue(PRODUCTS);
});

async function renderPage(route = "/marketplace") {
  renderWithProviders(<MarketplacePage />, { route });
  await waitFor(() => expect(screen.getByText("Tomato")).toBeInTheDocument());
}

describe("Marketplace filter sidebar", () => {
  it("shows every product with no filters active", async () => {
    await renderPage();
    for (const name of ["Tomato", "Mango", "Rice", "Jute"]) {
      expect(screen.getByText(name)).toBeInTheDocument();
    }
    expect(screen.getByText(/Showing 1–4 of 4 results/)).toBeInTheDocument();
  });

  it("category checkboxes filter to that category", async () => {
    await renderPage();
    fireEvent.click(screen.getByLabelText(/Vegetables/));
    expect(screen.getByText("Tomato")).toBeInTheDocument();
    expect(screen.queryByText("Mango")).not.toBeInTheDocument();
    expect(screen.queryByText("Rice")).not.toBeInTheDocument();
    expect(screen.getByText(/Showing 1–1 of 1 results/)).toBeInTheDocument();
  });

  it("district checkboxes filter to that district", async () => {
    await renderPage();
    fireEvent.click(screen.getByLabelText(/Gazipur/));
    expect(screen.getByText("Tomato")).toBeInTheDocument();
    expect(screen.getByText("Rice")).toBeInTheDocument();
    expect(screen.queryByText("Mango")).not.toBeInTheDocument();
    expect(screen.queryByText("Jute")).not.toBeInTheDocument();
  });

  it("price-range slider caps the shown prices", async () => {
    await renderPage();
    fireEvent.change(screen.getByLabelText("Price range"), { target: { value: "40" } });
    expect(screen.getByText("Tomato")).toBeInTheDocument();
    expect(screen.getByText("Jute")).toBeInTheDocument();
    expect(screen.queryByText("Rice")).not.toBeInTheDocument();
    expect(screen.queryByText("Mango")).not.toBeInTheDocument();
  });

  it("New arrivals flag keeps only listings from the last 14 days", async () => {
    await renderPage();
    fireEvent.click(screen.getByLabelText("New arrivals only"));
    expect(screen.getByText("Tomato")).toBeInTheDocument();
    expect(screen.queryByText("Mango")).not.toBeInTheDocument();
    expect(screen.queryByText("Rice")).not.toBeInTheDocument();
  });

  it("Clear filters restores the full list", async () => {
    await renderPage();
    fireEvent.click(screen.getByLabelText(/Vegetables/));
    expect(screen.queryByText("Mango")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Clear filters"));
    expect(screen.getByText("Mango")).toBeInTheDocument();
    expect(screen.getByText("Jute")).toBeInTheDocument();
  });

  it("honours ?category= from the landing tiles as the initial filter", async () => {
    renderWithProviders(<MarketplacePage />, { route: "/marketplace?category=fruit" });
    await waitFor(() => expect(screen.getByText("Mango")).toBeInTheDocument());
    expect(screen.queryByText("Tomato")).not.toBeInTheDocument();
  });

  it("v7.27: category toggles are SINGLE-select — clicking a second category switches, not adds", async () => {
    await renderPage();
    fireEvent.click(screen.getByLabelText(/Vegetables/));
    expect(screen.getByText("Tomato")).toBeInTheDocument();
    expect(screen.queryByText("Mango")).not.toBeInTheDocument();
    // Clicking Fruit SWITCHES to fruit only (v7.26 added it: 2 shown).
    fireEvent.click(screen.getByLabelText(/Fruit/));
    expect(screen.getByText("Mango")).toBeInTheDocument();
    expect(screen.queryByText("Tomato")).not.toBeInTheDocument();
    expect(screen.getByText(/Showing 1–1 of 1 results/)).toBeInTheDocument();
    // Clicking the active category again clears the filter.
    fireEvent.click(screen.getByLabelText(/Fruit/));
    expect(screen.getByText("Tomato")).toBeInTheDocument();
    expect(screen.getByText("Mango")).toBeInTheDocument();
    expect(screen.getByText(/Showing 1–4 of 4 results/)).toBeInTheDocument();
  });

  it("v7.27: category toggles are inert while the list loads, with a loading note", async () => {
    let resolveList!: (v: Product[]) => void;
    (productsApi.list as Mock).mockImplementation(
      () => new Promise<Product[]>((res) => { resolveList = res; })
    );
    renderWithProviders(<MarketplacePage />, { route: "/marketplace" });
    // Counts are (0) and the filter says plainly that it is loading.
    expect(screen.getByText(/Loading/)).toBeInTheDocument();
    const veg = screen.getByLabelText(/Vegetables/) as HTMLInputElement;
    expect(veg.disabled).toBe(true);
    // Once the data lands the toggles enable.
    resolveList(PRODUCTS);
    await waitFor(() => expect(screen.getByText("Tomato")).toBeInTheDocument());
    expect((screen.getByLabelText(/Vegetables/) as HTMLInputElement).disabled).toBe(false);
    expect(screen.queryByText(/Loading/)).not.toBeInTheDocument();
  });

  it("marks only the real top sellers on the shown page as Best Selling", async () => {
    await renderPage();
    // Tomato (5 sold) and Rice (2 sold) are the only products with sales.
    // (The sort dropdown also has a "Best Selling" option — excluded here.)
    const pills = screen.getAllByText("Best Selling").filter((el) => el.tagName !== "OPTION");
    expect(pills).toHaveLength(2);
    const tomatoCard = screen.getByText("Tomato").closest("article");
    const mangoCard = screen.getByText("Mango").closest("article");
    expect(tomatoCard).toHaveTextContent("Best Selling");
    expect(mangoCard).not.toHaveTextContent("Best Selling");
  });
});
