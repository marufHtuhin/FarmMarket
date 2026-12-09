import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { Route, Routes } from "react-router-dom";
import { renderWithProviders } from "../../test/test-utils";
import { ProductDetailPage } from "../ProductDetail";
import { cartKeyFor } from "../../contexts/CartContext";

vi.mock("../../services/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../services/api")>();
  return {
    ...actual,
    productsApi: { list: vi.fn(), get: vi.fn() },
    pricesApi: { list: vi.fn(), latest: vi.fn() },
    deliveryPartnersApi: { list: vi.fn() },
  };
});

import { deliveryPartnersApi, pricesApi, productsApi, type Product } from "../../services/api";

const PRODUCT: Product = {
  id: 1,
  farmer_id: 9,
  farmer_name: "Karim",
  name: "Tomato",
  quantity: 100,
  unit: "kg",
  price_per_unit: 30,
  district: "Gazipur",
  description: "Fresh tomatoes",
  created_at: new Date().toISOString(),
  farmer: { id: 9, name: "Karim", district: "Gazipur", is_verified: true },
};

function renderDetail() {
  renderWithProviders(
    <Routes>
      <Route path="/marketplace/:id" element={<ProductDetailPage />} />
    </Routes>,
    { route: "/marketplace/1" }
  );
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("fm_lang", "en");
  vi.clearAllMocks();
  (productsApi.get as Mock).mockResolvedValue(PRODUCT);
  (pricesApi.list as Mock).mockResolvedValue([]);
  (pricesApi.latest as Mock).mockResolvedValue({ prices: [], count: 0, as_of: new Date().toISOString() });
  (deliveryPartnersApi.list as Mock).mockResolvedValue([]);
});

describe("ProductDetail (audit v6)", () => {
  it("P0-3: a guest sees the qty stepper and Add to Cart, and adding works", async () => {
    renderDetail();
    await waitFor(() => expect(screen.getByRole("heading", { name: "Tomato" })).toBeInTheDocument());
    const add = screen.getByRole("button", { name: "Add to Cart" });
    expect(add).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Buy Now" })).toBeInTheDocument();
    fireEvent.click(add);
    await waitFor(() => expect(screen.getByText("Added to cart")).toBeInTheDocument());
    // Guest here: the guest key holds the cart.
    const stored = JSON.parse(localStorage.getItem(cartKeyFor(null)) || "[]");
    expect(stored).toHaveLength(1);
    expect(stored[0].product.id).toBe(1);
  });

  it("P1-6: a sold-out product shows a disabled Out of stock button, no Add to Cart", async () => {
    (productsApi.get as Mock).mockResolvedValue({ ...PRODUCT, quantity: 0 });
    renderDetail();
    await waitFor(() => expect(screen.getByRole("heading", { name: "Tomato" })).toBeInTheDocument());
    const out = screen.getByRole("button", { name: "Out of stock" });
    expect(out).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Add to Cart" })).not.toBeInTheDocument();
  });

  it("P1-8: a farmer sees their own listing with a link to My listings", async () => {
    localStorage.setItem("fm_user", JSON.stringify({ id: 9, name: "Karim", email: "k@x.t", role: "farmer" }));
    renderDetail();
    await waitFor(() => expect(screen.getByText(/This is your listing/)).toBeInTheDocument());
    expect(screen.getByRole("link", { name: "My listings" })).toHaveAttribute("href", "/listings/mine");
    expect(screen.queryByRole("button", { name: "Add to Cart" })).not.toBeInTheDocument();
  });

  it("v7: related products show the same category only, excluding self", async () => {
    const potato = { ...PRODUCT, id: 2, name: "Potato", price_per_unit: 28 };
    const mango = { ...PRODUCT, id: 3, name: "Mango", price_per_unit: 120 };
    (productsApi.list as Mock).mockResolvedValue([PRODUCT, potato, mango]);
    renderDetail();
    await waitFor(() => expect(screen.getByText("Related Products")).toBeInTheDocument());
    expect(screen.getByText("Potato")).toBeInTheDocument();
    expect(screen.queryByText("Mango")).not.toBeInTheDocument();
    // The product itself appears once (the H1), never in the related row.
    expect(screen.getAllByText("Tomato")).toHaveLength(2); // breadcrumb + H1
  });

  it("v7: Reviews tab has an honest empty state and no bare (0)", async () => {
    renderDetail();
    await waitFor(() => expect(screen.getByRole("heading", { name: "Tomato" })).toBeInTheDocument());
    expect(screen.queryByText(/\(0\)/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Reviews" }));
    expect(screen.getByText("No reviews yet")).toBeInTheDocument();
    expect(screen.getByText("No reviews have been submitted for this product yet.")).toBeInTheDocument();
  });

  it("v7: no delivery-partner card on the product page (charge lives at checkout)", async () => {
    (deliveryPartnersApi.list as Mock).mockResolvedValue([
      { id: 1, name: "Steadfast", slug: "steadfast", coverage: "Nationwide", cod_supported: true, base_fee: 70, is_active: true },
    ]);
    renderDetail();
    await waitFor(() => expect(screen.getByRole("heading", { name: "Tomato" })).toBeInTheDocument());
    expect(screen.queryByText("Steadfast")).not.toBeInTheDocument();
  });

  it("P1-8: a transporter sees the buyer-only note, not a blank action area", async () => {
    localStorage.setItem("fm_user", JSON.stringify({ id: 5, name: "T", email: "t@x.t", role: "transporter" }));
    renderDetail();
    await waitFor(() => expect(screen.getByText("Buying is for buyers only")).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "Add to Cart" })).not.toBeInTheDocument();
  });
});

describe("ProductDetail market price + breadcrumb (v7.15 SQA D2/D8)", () => {
  const demoRecord = {
    id: 1, product_name: "Tomato", district: "Gazipur", market_name: "Gazipur demo market",
    price_per_unit: 40, unit: "kg", source: "Illustrative demo data",
    recorded_at: new Date().toISOString(), label: "demo" as const,
  };
  const realRecord = {
    ...demoRecord, id: 2, price_per_unit: 38, market_name: "Gazipur market",
    source: "Manual entry", label: "real" as const,
  };

  it("D2: a demo-only price record is NOT shown as the market price", async () => {
    (pricesApi.list as Mock).mockResolvedValue([demoRecord]);
    renderDetail();
    await waitFor(() => expect(screen.getByRole("heading", { name: "Tomato" })).toBeInTheDocument());
    // Wait until the prices query has fired and settled: the "no
    // prices" text also shows while loading, so asserting immediately
    // would pass without proving anything.
    await waitFor(() => expect(pricesApi.list).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByText("No market price records found.")).toBeInTheDocument());
    expect(screen.queryByText(/৳40/)).not.toBeInTheDocument();
  });

  it("D2: a real price record IS shown as the market price", async () => {
    (pricesApi.list as Mock).mockResolvedValue([demoRecord, realRecord]);
    renderDetail();
    await waitFor(() => expect(screen.getByRole("heading", { name: "Tomato" })).toBeInTheDocument());
    // The prices query resolves after the product loads — wait for it.
    await waitFor(() => expect(screen.getByText(/৳38/)).toBeInTheDocument());
  });

  it("N7: with no price record, the hub price from /prices/latest IS shown, labelled DEMO", async () => {
    // No PriceRecord rows at all — the v7.15 comparison showed "no
    // prices" even though the prices page had hub prices for tomato.
    (pricesApi.list as Mock).mockResolvedValue([]);
    (pricesApi.latest as Mock).mockResolvedValue({
      prices: [
        {
          id: 1, hub: "dhaka", crop: "tomato", price: 42, currency: "BDT", unit: "kg",
          source: "synthetic", observed_on: new Date().toISOString(),
          ingested_at: new Date().toISOString(), is_synthetic: true, label: "demo", stale: false,
        },
      ],
      count: 1,
      as_of: new Date().toISOString(),
    });
    renderDetail();
    await waitFor(() => expect(screen.getByRole("heading", { name: "Tomato" })).toBeInTheDocument());
    await waitFor(() => expect(pricesApi.latest).toHaveBeenCalledWith({ crop: "tomato" }));
    await waitFor(() => expect(screen.getByText(/৳42/)).toBeInTheDocument());
    // The hub name shows, and the demo label is honest — never presented
    // as a real market price.
    expect(screen.getByText(/Dhaka/)).toBeInTheDocument();
    expect(screen.getByText("ILLUSTRATIVE")).toBeInTheDocument();
    expect(screen.queryByText("No market price records found.")).not.toBeInTheDocument();
    // N4: the word DEMO appears exactly once — the badge, not badge +
    // "Source: DEMO".
    expect(screen.getAllByText("ILLUSTRATIVE")).toHaveLength(1);
  });

  it("D8: the breadcrumb's Fresh Market link goes to /marketplace, not /", async () => {
    renderDetail();
    await waitFor(() => expect(screen.getByRole("heading", { name: "Tomato" })).toBeInTheDocument());
    expect(screen.getByRole("link", { name: "Fresh produce marketplace" })).toHaveAttribute("href", "/marketplace");
    expect(screen.getByRole("link", { name: "Home" })).toHaveAttribute("href", "/");
  });
});
