import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "../../test/test-utils";
import { PricesPage } from "../Prices";

vi.mock("../../services/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../services/api")>();
  return {
    ...actual,
    pricesApi: { bazardor: vi.fn(), dordekha: vi.fn() },
  };
});

import { pricesApi, type BazardorProduct, type DordekhaRow } from "../../services/api";

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("fm_lang", "en");
  vi.clearAllMocks();
});

function product(i: number, category: "vegetables" | "rice"): BazardorProduct {
  return {
    id: i,
    slug: `${category}-${i}`,
    name_bn: category === "vegetables" ? `সবজি ${i}` : `চাল ${i}`,
    category,
    category_bn: category === "vegetables" ? "সবজি" : "চাল",
    unit: "kg",
    today: 30 + i,
    yesterday: 29 + i,
    last_week: 28 + i,
    last_month: 25 + i,
    change_dir: "up",
    change_pct: 3.4,
  };
}

/** 25 products: 13 vegetables + 12 rice — enough for 3 pages at 12/page. */
const PRODUCTS = [
  ...Array.from({ length: 13 }, (_, i) => product(i + 1, "vegetables")),
  ...Array.from({ length: 12 }, (_, i) => product(i + 14, "rice")),
];

const FEED = {
  source: "openapi.programming-hero.com/api/bazardor",
  fetched_at: "2026-12-07T10:00:00Z",
  products: PRODUCTS,
  count: PRODUCTS.length,
};

function rowCount(container: HTMLElement) {
  return container.querySelectorAll("tbody tr").length;
}

/** Dordekha feed for Chattogram: 13 basket rows, real DAM-style shape —
 *  distinct values and per-row dates from Dhaka's BazarDor numbers. */
function drow(key: string, nameBn: string, nameEn: string, avg: number, date = "2026-12-06"): DordekhaRow {
  return {
    key,
    commodity_id: 1,
    name_bn: nameBn,
    name_en: nameEn,
    retail_avg: avg,
    retail_min: avg - 2,
    retail_max: avg + 2,
    unit_bn: "কিলোগ্রাম",
    unit_en: "kg",
    price_date: date,
    url: `https://dordekha.pages.dev/price/${key}/chattogram/${date}`,
  };
}

const DROWS = [
  drow("alu", "আলু - দেশি", "Potato (Local)", 24),
  drow("peyaj", "পেঁয়াজ- দেশীয়", "Onion (local)", 60),
  drow("tomato", "টমেটো", "Tomato", 85),
  drow("begun", "বেগুন - সাধারণ", "Brinjal - Ordinary Quality", 75),
  drow("fulkopi", "ফুলকপি", "Cauliflower", 83),
  drow("gajor", "গাজর", "Carrot", 90),
  drow("shosha", "শসা - দেশি", "Cucumber-Local", 58),
  drow("lau", "লাউ", "Lao (Bottle Gourd)", 38),
  drow("pepe", "পেঁপে - কাঁচা", "Green Papaya", 33),
  drow("korola", "করলা", "Karalla", 110),
  drow("dherosh", "ঢেঁড়স", "Lady`s Finger (Okra)", 75),
  drow("chal", "চাল -আমন - মাঝারী", "Rice - Aman - Medium", 77),
  drow("mosur-dal", "মসুর ডাল - আমদানি", "Masur (Imported) ordinary", 88, "2026-12-02"),
];

const DFEED = {
  source: "DAM দৈনিক প্রতিবেদন via Dordekha (dordekha.pages.dev)",
  fetched_at: "2026-12-07T10:00:00Z",
  date: "2026-12-06",
  district: "Chattogram",
  district_bn: "চট্টগ্রাম",
  rows: DROWS,
  count: DROWS.length,
};

describe("PricesPage (v7.26 — live BazarDor feed)", () => {
  it("shows live prices with the source and data date, and no demo wording anywhere", async () => {
    vi.mocked(pricesApi.bazardor).mockResolvedValue(FEED);
    const { container } = renderWithProviders(<PricesPage />);
    // First page: 12 of the 25 products.
    await waitFor(() => expect(rowCount(container)).toBe(12));
    expect(screen.getAllByText("৳31/kg").length).toBeGreaterThan(0);
    // Provenance on the page: source + data date (fetched_at, Dhaka time).
    expect(screen.getByText(/openapi\.programming-hero\.com\/api\/bazardor/)).toBeInTheDocument();
    expect(screen.getByText(/Last updated:/)).toBeInTheDocument();
    // No ডেমো anywhere on the page — not a badge, not a disclaimer.
    expect(container.textContent).not.toMatch(/ডেমো|DEMO|demo/i);
  });

  it("paginates 12 rows per page with numbered controls", async () => {
    vi.mocked(pricesApi.bazardor).mockResolvedValue(FEED);
    const { container } = renderWithProviders(<PricesPage />);
    await waitFor(() => expect(rowCount(container)).toBe(12));
    // Page 2: the next 12.
    fireEvent.click(screen.getByRole("button", { name: "2" }));
    await waitFor(() => expect(rowCount(container)).toBe(12));
    // Page 3: the last 1.
    fireEvent.click(screen.getByRole("button", { name: "3" }));
    await waitFor(() => expect(rowCount(container)).toBe(1));
    // Next on the last page is disabled.
    expect(screen.getByRole("button", { name: "Next page" })).toBeDisabled();
  });

  it("filters by category tab", async () => {
    vi.mocked(pricesApi.bazardor).mockResolvedValue(FEED);
    const { container } = renderWithProviders(<PricesPage />);
    await waitFor(() => expect(rowCount(container)).toBe(12));
    fireEvent.click(screen.getByRole("tab", { name: /সবজি \(13\)/ }));
    await waitFor(() => expect(rowCount(container)).toBe(12));
    // Vegetables are 13: page 2 has the last 1.
    fireEvent.click(screen.getByRole("button", { name: "2" }));
    await waitFor(() => expect(rowCount(container)).toBe(1));
    fireEvent.click(screen.getByRole("tab", { name: /চাল \(12\)/ }));
    await waitFor(() => expect(rowCount(container)).toBe(12));
    // One page only — no pagination controls for the rice tab.
    expect(screen.queryByRole("button", { name: "Next page" })).not.toBeInTheDocument();
  });

  it("shows the honest unavailable state when the upstream is down, and retries", async () => {
    vi.mocked(pricesApi.bazardor).mockRejectedValueOnce({
      response: { status: 503, data: { detail: "live-price-unavailable" } },
    });
    renderWithProviders(<PricesPage />);
    expect(
      await screen.findByText("Live market prices couldn't be loaded right now — please try again in a bit.")
    ).toBeInTheDocument();
    // Retry fetches again and renders the feed.
    vi.mocked(pricesApi.bazardor).mockResolvedValue(FEED);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.getAllByText("৳31/kg").length).toBeGreaterThan(0));
  });

  it("shows an empty state when the feed has no products", async () => {
    vi.mocked(pricesApi.bazardor).mockResolvedValue({ ...FEED, products: [], count: 0 });
    renderWithProviders(<PricesPage />);
    expect(await screen.findByText("No market price records found.")).toBeInTheDocument();
  });
});

describe("PricesPage divisions (v7.27 — Dordekha / DAM)", () => {
  it("defaults to Dhaka (BazarDor) and shows all eight division chips", async () => {
    vi.mocked(pricesApi.bazardor).mockResolvedValue(FEED);
    const { container } = renderWithProviders(<PricesPage />);
    await waitFor(() => expect(rowCount(container)).toBe(12));
    for (const name of ["Dhaka", "Chattogram", "Khulna", "Rajshahi", "Barishal", "Sylhet", "Rangpur", "Mymensingh"]) {
      expect(screen.getByRole("button", { name })).toBeInTheDocument();
    }
    // Dhaka chip is the active one; BazarDor is the only fetch so far.
    expect(screen.getByRole("button", { name: "Dhaka" })).toHaveAttribute("aria-pressed", "true");
    expect(pricesApi.dordekha).not.toHaveBeenCalled();
  });

  it("clicking Chattogram loads real Dordekha numbers with the DAM date and source", async () => {
    vi.mocked(pricesApi.bazardor).mockResolvedValue(FEED);
    vi.mocked(pricesApi.dordekha).mockResolvedValue(DFEED);
    const { container } = renderWithProviders(<PricesPage />);
    await waitFor(() => expect(rowCount(container)).toBe(12));
    fireEvent.click(screen.getByRole("button", { name: "Chattogram" }));
    await waitFor(() => expect(pricesApi.dordekha).toHaveBeenCalledWith("Chattogram"));
    // First page: 12 of the 13 basket rows; Chattogram's own numbers,
    // NOT Dhaka's BazarDor numbers (onion 60 vs BazarDor 54, tomato 85).
    await waitFor(() => expect(rowCount(container)).toBe(12));
    expect(screen.getAllByText("৳60/kg").length).toBeGreaterThan(0);
    expect(screen.getAllByText("৳85/kg").length).toBeGreaterThan(0);
    expect(screen.queryByText("৳54/kg")).not.toBeInTheDocument();
    // Provenance: DAM/Dordekha source, the snapshot date, the district
    // note naming Chattogram district — and per-row dates exactly as
    // reported (the lagging row keeps its own 2 December date).
    expect(screen.getByText(/dordekha\.pages\.dev/)).toBeInTheDocument();
    expect(screen.getAllByText(/December 6, 2026/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Retail prices for Chattogram district/)).toBeInTheDocument();
    // Page 2 has the last row (the 2 December lentil row).
    fireEvent.click(screen.getByRole("button", { name: "2" }));
    await waitFor(() => expect(rowCount(container)).toBe(1));
    expect(screen.getAllByText(/December 2, 2026/).length).toBeGreaterThan(0);
    // No ডেমো anywhere on the division view either.
    expect(container.textContent).not.toMatch(/ডেমো|DEMO|demo/i);
  });

  it("shows the honest unavailable state when Dordekha is down, and retries", async () => {
    vi.mocked(pricesApi.bazardor).mockResolvedValue(FEED);
    vi.mocked(pricesApi.dordekha).mockRejectedValueOnce({
      response: { status: 503, data: { detail: "live-price-unavailable" } },
    });
    renderWithProviders(<PricesPage />);
    await waitFor(() => expect(screen.getAllByText("৳31/kg").length).toBeGreaterThan(0));
    fireEvent.click(screen.getByRole("button", { name: "Khulna" }));
    expect(
      await screen.findByText("Live market prices couldn't be loaded right now — please try again in a bit.")
    ).toBeInTheDocument();
    // Retry fetches again and renders the feed.
    vi.mocked(pricesApi.dordekha).mockResolvedValue({ ...DFEED, district: "Khulna", district_bn: "খুলনা" });
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.getAllByText("৳60/kg").length).toBeGreaterThan(0));
  });
});

describe("PricesPage Barishal (v7.33)", () => {
  it("clicking Barishal loads Dordekha rows (backend aliases Barishal -> Barisal upstream)", async () => {
    vi.mocked(pricesApi.bazardor).mockResolvedValue(FEED);
    vi.mocked(pricesApi.dordekha).mockResolvedValue({
      ...DFEED,
      district: "Barisal",
      district_bn: "বরিশাল",
      date: "2026-12-07",
    });
    const { container } = renderWithProviders(<PricesPage />);
    await waitFor(() => expect(rowCount(container)).toBe(12));
    fireEvent.click(screen.getByRole("button", { name: "Barishal" }));
    await waitFor(() => expect(pricesApi.dordekha).toHaveBeenCalledWith("Barishal"));
    await waitFor(() => expect(rowCount(container)).toBe(12));
    expect(screen.getByText(/Retail prices for Barishal district/)).toBeInTheDocument();
    expect(screen.getByText(/dordekha\.pages\.dev/)).toBeInTheDocument();
    expect(
      screen.queryByText("Live market prices couldn't be loaded right now — please try again in a bit.")
    ).not.toBeInTheDocument();
  });
});
