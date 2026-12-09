import { describe, expect, it, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../test/test-utils";
import { MatchesPage } from "../Matches";

vi.mock("../../services/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../services/api")>();
  return { ...actual, matchesApi: { list: vi.fn() } };
});

import { matchesApi, type Match, type User } from "../../services/api";

function seedUser(role: "farmer" | "buyer" | "admin") {
  const user: User = { id: 1, name: "Test", email: "t@x.t", role };
  localStorage.setItem("fm_user", JSON.stringify(user));
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("fm_lang", "en");
  vi.clearAllMocks();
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
  district: "Dhaka",
  score: 95.71,
  reasons: [{ code: "full_quantity" }, { code: "same_district" }],
};

describe("Matches page (19 Nov 2026 live QA)", () => {
  it("labels the required quantity as quantity, not price", async () => {
    vi.mocked(matchesApi.list).mockResolvedValue([MATCH]);
    renderWithProviders(<MatchesPage />);
    // The 500 kg the buyer needs is a quantity — the old label said
    // "Target price: 500 kg".
    expect(await screen.findByText(/Target quantity:/)).toBeInTheDocument();
    expect(screen.queryByText(/Target price:/)).not.toBeInTheDocument();
    // The real price figures keep their own labels.
    expect(screen.getByText(/Buyer budget:/)).toBeInTheDocument();
    expect(screen.getByText(/Farmer price:/)).toBeInTheDocument();
  });
});

describe("Matches page reasons (v7.15 SQA D10)", () => {
  it("translates reason codes instead of showing raw English strings", async () => {
    vi.mocked(matchesApi.list).mockResolvedValue([MATCH]);
    renderWithProviders(<MatchesPage />);
    // The mock carries codes only — if the page rendered them raw the
    // card would show "full_quantity" / "same_district".
    expect(await screen.findByText(/Full quantity available/)).toBeInTheDocument();
    expect(screen.getByText(/Same district/)).toBeInTheDocument();
    expect(screen.queryByText("full_quantity")).not.toBeInTheDocument();
  });

  it("renders the partial-quantity reason in Bangla with the floored percent", async () => {
    localStorage.setItem("fm_lang", "bn");
    const partial: Match = {
      ...MATCH,
      reasons: [
        { code: "product_unit_match" },
        { code: "partial_quantity", pct: 99 },
        { code: "price_above_budget", pct: 47 },
        { code: "different_district" },
      ],
    };
    vi.mocked(matchesApi.list).mockResolvedValue([partial]);
    renderWithProviders(<MatchesPage />);
    // 99% — never "100%" next to the word "আংশিক" (the backend floors
    // the percent; the UI renders exactly what it receives).
    expect(await screen.findByText(/আংশিক পরিমাণ: প্রয়োজনীয় পরিমাণের 99% মজুত আছে/)).toBeInTheDocument();
    expect(screen.queryByText(/Partial quantity/)).not.toBeInTheDocument();
    expect(screen.getByText(/দাম ক্রেতার বাজেটের চেয়ে বেশি/)).toBeInTheDocument();
    expect(screen.getByText(/ভিন্ন জেলা/)).toBeInTheDocument();
  });
});

describe("Matches page messaging (19 Nov 2026 farmer->buyer fix)", () => {
  it("a farmer sees a Message buyer button on each match card", async () => {
    seedUser("farmer");
    vi.mocked(matchesApi.list).mockResolvedValue([MATCH]);
    renderWithProviders(<MatchesPage />);
    expect(await screen.findByRole("button", { name: "Message buyer" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Message farmer" })).not.toBeInTheDocument();
  });

  it("a buyer sees a Message farmer button on each match card", async () => {
    seedUser("buyer");
    vi.mocked(matchesApi.list).mockResolvedValue([MATCH]);
    renderWithProviders(<MatchesPage />);
    expect(await screen.findByRole("button", { name: "Message farmer" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Message buyer" })).not.toBeInTheDocument();
  });

  it("other roles see no message button (they are not parties to the match)", async () => {
    seedUser("admin");
    vi.mocked(matchesApi.list).mockResolvedValue([MATCH]);
    renderWithProviders(<MatchesPage />);
    expect(await screen.findByText(/Target quantity:/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Message buyer" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Message farmer" })).not.toBeInTheDocument();
  });
});
