import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderWithProviders } from "../../test/test-utils";
import { CategoryBar } from "./CategoryBar";

vi.mock("../../services/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../services/api")>();
  return {
    ...actual,
    productsApi: { list: vi.fn() },
    // v7.29: the live list — the four built-ins by default.
    categoriesApi: { list: vi.fn() },
  };
});

import { categoriesApi, productsApi, type Product } from "../../services/api";

// The four seeded categories, as GET /api/v1/categories returns them.
const BASE_CATEGORIES = [
  { id: 1, name: "সবজি" },
  { id: 2, name: "ফল" },
  { id: 3, name: "শস্য" },
  { id: 4, name: "অন্যান্য" },
];

// Bangla seed names (the real catalogue shape): টমেটো twice on purpose —
// two farmers listing the same crop must collapse to ONE dropdown row.
const PRODUCTS: Product[] = [
  { id: 1, name: "টমেটো", quantity: 100, unit: "kg", price_per_unit: 38, district: "Gazipur", created_at: "2026-12-01T00:00:00.000Z" },
  { id: 2, name: "আলু", quantity: 100, unit: "kg", price_per_unit: 32, district: "Gazipur", created_at: "2026-12-01T00:00:00.000Z" },
  { id: 3, name: "আম", quantity: 50, unit: "kg", price_per_unit: 120, district: "Dhaka", created_at: "2026-12-01T00:00:00.000Z" },
  { id: 4, name: "চাল", quantity: 200, unit: "kg", price_per_unit: 68, district: "Gazipur", created_at: "2026-12-01T00:00:00.000Z" },
  { id: 5, name: "পাট", quantity: 80, unit: "kg", price_per_unit: 55, district: "Rangpur", created_at: "2026-12-01T00:00:00.000Z" },
  { id: 6, name: "টমেটো", quantity: 60, unit: "kg", price_per_unit: 40, district: "Dhaka", created_at: "2026-12-01T00:00:00.000Z" },
];

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("fm_lang", "bn");
  vi.clearAllMocks();
  (productsApi.list as Mock).mockResolvedValue(PRODUCTS);
  (categoriesApi.list as Mock).mockResolvedValue(BASE_CATEGORIES);
});

async function renderBar() {
  renderWithProviders(<CategoryBar />, { route: "/" });
  await waitFor(() => expect(productsApi.list).toHaveBeenCalled());
}

/** The desktop panel is the element with id cat-panel-<key>; the mobile
 *  inline panel renders the same list a second time (jsdom has no CSS, so
 *  both are in the DOM) — scope desktop assertions to the panel id. */
function desktopPanel(key: string) {
  return within(document.getElementById(`cat-panel-${key}`)!);
}

describe("CategoryBar hover dropdowns (v7.28)", () => {
  it("renders every category and the all-categories link", async () => {
    await renderBar();
    expect(screen.getByText("সব ক্যাটাগরি").closest("a")).toHaveAttribute("href", "/marketplace");
    for (const label of ["সবজি", "ফল", "শস্য", "অন্যান্য"]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });

  it("hovering সবজি lists the real vegetables, not other categories", async () => {
    await renderBar();
    const vegLink = screen.getByText("সবজি").closest("a")!;
    fireEvent.pointerOver(vegLink.parentElement!, { pointerType: "mouse" });
    const panel = desktopPanel("veg");
    expect(panel.getByText("টমেটো")).toBeInTheDocument();
    expect(panel.getByText("আলু")).toBeInTheDocument();
    expect(panel.queryByText("আম")).not.toBeInTheDocument();
    expect(panel.queryByText("চাল")).not.toBeInTheDocument();
    expect(panel.queryByText("পাট")).not.toBeInTheDocument();
  });

  it("hovering ফল switches the panel to fruits", async () => {
    await renderBar();
    const vegLink = screen.getByText("সবজি").closest("a")!;
    fireEvent.pointerOver(vegLink.parentElement!, { pointerType: "mouse" });
    expect(desktopPanel("veg").getByText("টমেটো")).toBeInTheDocument();
    const fruitLink = screen.getByText("ফল").closest("a")!;
    fireEvent.pointerOver(fruitLink.parentElement!, { pointerType: "mouse" });
    expect(document.getElementById("cat-panel-veg")).toBeNull();
    expect(desktopPanel("fruit").getByText("আম")).toBeInTheDocument();
    expect(desktopPanel("fruit").queryByText("টমেটো")).not.toBeInTheDocument();
  });

  it("the same crop from two farmers appears once, linked to the first listing", async () => {
    await renderBar();
    const vegLink = screen.getByText("সবজি").closest("a")!;
    fireEvent.pointerOver(vegLink.parentElement!, { pointerType: "mouse" });
    const rows = desktopPanel("veg").getAllByText("টমেটো");
    expect(rows).toHaveLength(1);
    expect(rows[0].closest("a")).toHaveAttribute("href", "/marketplace/1");
  });

  it("the category name still links to the filtered marketplace", async () => {
    await renderBar();
    expect(screen.getByText("সবজি").closest("a")).toHaveAttribute(
      "href",
      "/marketplace?category=veg"
    );
    expect(screen.getByText("ফল").closest("a")).toHaveAttribute(
      "href",
      "/marketplace?category=fruit"
    );
  });

  it("tapping the chevron toggles the panel open and closed again", async () => {
    await renderBar();
    const toggle = screen.getByLabelText("সব দেখুন সবজি");
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(desktopPanel("veg").getByText("আলু")).toBeInTheDocument();
    fireEvent.click(toggle);
    expect(document.getElementById("cat-panel-veg")).toBeNull();
  });

  it("keyboard focus opens the panel and Escape closes it", async () => {
    await renderBar();
    fireEvent.focus(screen.getByText("ফল").closest("a")!);
    expect(desktopPanel("fruit").getByText("আম")).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(document.getElementById("cat-panel-fruit")).toBeNull();
  });

  it("shows a loading row while products are still loading", async () => {
    (productsApi.list as Mock).mockImplementation(() => new Promise(() => {}));
    renderWithProviders(<CategoryBar />, { route: "/" });
    const vegLink = screen.getByText("সবজি").closest("a")!;
    fireEvent.pointerOver(vegLink.parentElement!, { pointerType: "mouse" });
    expect(screen.getAllByText("লোড হচ্ছে…").length).toBeGreaterThan(0);
  });

  it("panel footer links to the whole filtered category", async () => {
    await renderBar();
    const vegLink = screen.getByText("সবজি").closest("a")!;
    fireEvent.pointerOver(vegLink.parentElement!, { pointerType: "mouse" });
    expect(desktopPanel("veg").getByText("সব দেখুন (সবজি)").closest("a")).toHaveAttribute(
      "href",
      "/marketplace?category=veg"
    );
  });

  it("v7.29: an admin-created category appears in the bar with an honest empty dropdown", async () => {
    (categoriesApi.list as Mock).mockResolvedValue([...BASE_CATEGORIES, { id: 5, name: "মসলা" }]);
    await renderBar();
    await waitFor(() => expect(screen.getByText("মসলা")).toBeInTheDocument());
    const spiceLink = screen.getByText("মসলা").closest("a")!;
    expect(spiceLink).toHaveAttribute("href", "/marketplace?category=cat-5");
    fireEvent.pointerOver(spiceLink.parentElement!, { pointerType: "mouse" });
    // Zero products: no invented rows — the honest empty state.
    expect(desktopPanel("cat-5").queryByText("টমেটো")).toBeNull();
    expect(desktopPanel("cat-5").getByText("সব দেখুন (মসলা)").closest("a")).toHaveAttribute(
      "href",
      "/marketplace?category=cat-5"
    );
  });
});
