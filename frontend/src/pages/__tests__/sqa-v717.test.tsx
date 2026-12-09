import { describe, expect, it, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../test/test-utils";
import { clearCachedUserData, queryClient } from "../../services/queryClient";
import { districtName } from "../../utils/crops";
import { hasActiveDelivery, apiErrorMessage } from "../../utils/format";
import { LinkButton } from "../../components/ui/core";
import { MatchesPage } from "../Matches";

vi.mock("../../services/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../services/api")>();
  return { ...actual, matchesApi: { list: vi.fn() } };
});

import { matchesApi, type Match } from "../../services/api";

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("fm_lang", "bn");
  vi.clearAllMocks();
});

describe("ND-1 (v7.17 SQA): role-switch cache", () => {
  it("clearCachedUserData drops every cached query, so a new role's first paint can never show the previous role's rows", () => {
    queryClient.setQueryData(["orders"], [{ id: 5 }, { id: 2 }]);
    queryClient.setQueryData(["dashboard"], { total: 1 });
    clearCachedUserData();
    expect(queryClient.getQueryData(["orders"])).toBeUndefined();
    expect(queryClient.getQueryData(["dashboard"])).toBeUndefined();
  });
});

describe("ND-2 (v7.17 SQA): district names in the Bangla UI", () => {
  it("translates the districts the SQA found still English", () => {
    expect(districtName("Chattogram", "bn")).toBe("চট্টগ্রাম");
    expect(districtName("Bogura", "bn")).toBe("বগুড়া");
    expect(districtName("Khulna", "bn")).toBe("খুলনা");
    expect(districtName("Rajshahi", "bn")).toBe("রাজশাহী");
    expect(districtName("Gazipur", "bn")).toBe("গাজীপুর");
  });

  it("passes English through in English mode and unknown names through unchanged", () => {
    expect(districtName("Khulna", "en")).toBe("Khulna");
    expect(districtName("Nowhere", "bn")).toBe("Nowhere");
  });
});

describe("ND-5 (v7.17 SQA): active deliveries block completion", () => {
  it("treats assigned/picked_up/in_transit as active, and not_assigned/delivered/absent as not", () => {
    expect(hasActiveDelivery("assigned")).toBe(true);
    expect(hasActiveDelivery("picked_up")).toBe(true);
    expect(hasActiveDelivery("in_transit")).toBe(true);
    expect(hasActiveDelivery("not_assigned")).toBe(false);
    expect(hasActiveDelivery("delivered")).toBe(false);
    expect(hasActiveDelivery(null)).toBe(false);
    expect(hasActiveDelivery(undefined)).toBe(false);
  });

  it("translates the backend's blocked-completion error into Bangla", () => {
    const err = { response: { data: { detail: "Delivery is in progress; the order completes when it is delivered" } } };
    expect(apiErrorMessage(err, (k) => (k === "errCompleteWhileDelivering" ? "ডেলিভারি চলমান থাকায় অর্ডারটি এখন সম্পন্ন করা যাবে না" : k))).toContain("ডেলিভারি চলমান");
  });
});

describe("ND-6 (v7.17 SQA): LinkButton", () => {
  it("renders ONE link carrying the button styling — never a button inside a link", () => {
    const { container } = renderWithProviders(
      <LinkButton to="/marketplace" variant="secondary" size="sm">
        বাজার
      </LinkButton>
    );
    const link = screen.getByRole("link", { name: "বাজার" });
    expect(link).toHaveAttribute("href", "/marketplace");
    // The D12b styled-link classes, not a nested <button>.
    expect(link.className).toContain("rounded-full");
    expect(link.className).toContain("font-bold");
    expect(container.querySelector("button")).toBeNull();
  });
});

const MATCH: Match = {
  demand_id: 1,
  buyer_id: 9,
  buyer_name: "Dhaka Fresh Mart",
  product_id: 2,
  product_name: "Tomato",
  farmer_id: 3,
  farmer_name: "Rahim Uddin",
  quantity: 600,
  required_quantity: 500,
  unit: "kg",
  farmer_price: 35,
  target_price: 38,
  district: "Khulna",
  score: 95.71,
  reasons: [{ code: "full_quantity" }, { code: "same_district" }],
};

describe("ND-2 + ND-7 (v7.17 SQA): Smart Matches card", () => {
  it("shows the district in Bangla and keeps every detail line legible in dark mode", async () => {
    vi.mocked(matchesApi.list).mockResolvedValue([MATCH]);
    renderWithProviders(<MatchesPage />);
    // ND-2: Khulna renders as খুলনা, never the raw English name.
    expect(await screen.findByText(/খুলনা/)).toBeInTheDocument();
    expect(screen.queryByText("Khulna")).not.toBeInTheDocument();
    // ND-7: the quantity/price grid and the reasons line carry the dark
    // variant (dark text on the dark nightcard was nearly illegible).
    const qtyValue = screen.getByText(/৬০০ কেজি/);
    const grid = qtyValue.closest("div.grid");
    expect(grid?.className).toContain("dark:text-nightmuted");
    const reasons = screen.getByText(/মিলের কারণ/);
    expect(reasons.closest("p")?.className).toContain("dark:text-nightmuted");
    const score = screen.getByText(/%/);
    expect(score.className).toContain("dark:text-[#4ADE80]");
  });
});
