import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "../../test/test-utils";
import { AdminDataSourcesPage } from "../AdminData";

vi.mock("../../services/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../services/api")>();
  return {
    ...actual,
    adminApi: { dataSources: vi.fn(), syncDataSource: vi.fn() },
    forecastApi: { hubs: vi.fn() },
    pricesApi: { manualList: vi.fn(), manualEntry: vi.fn() },
  };
});

import { adminApi, forecastApi, pricesApi } from "../../services/api";

const SOURCES = [
  { id: 1, name: "BazarDor", kind: "bazardor", endpoint: "https://openapi.programming-hero.com/api/bazardor/products", countries: ["BD"], status: "available", last_sync_at: null, notes: "" },
  { id: 2, name: "Bangladesh DAM via Dordekha", kind: "dam", endpoint: "https://dordekha.pages.dev/api/v1/latest", countries: ["BD"], status: "available", last_sync_at: null, notes: "" },
  { id: 3, name: "Open-Meteo", kind: "openmeteo", endpoint: "https://api.open-meteo.com/v1/forecast", countries: ["BD"], status: "available", last_sync_at: null, notes: "" },
  { id: 4, name: "World Bank Open Data", kind: "worldbank", endpoint: "https://api.worldbank.org/v2", countries: ["BD"], status: "available", last_sync_at: null, notes: "" },
  { id: 5, name: "FAOSTAT", kind: "faostat", endpoint: "https://www.fao.org/faostat/", countries: ["BD"], status: "manual", last_sync_at: null, notes: "" },
  { id: 6, name: "CGIAR Big Data", kind: "cgiar", endpoint: "https://bigdata.cgiar.org/", countries: ["BD"], status: "manual", last_sync_at: null, notes: "" },
  { id: 7, name: "PlantVillage", kind: "plantvillage", endpoint: "", countries: [], status: "manual", last_sync_at: null, notes: "" },
];

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("fm_lang", "en");
  vi.clearAllMocks();
  (adminApi.dataSources as Mock).mockResolvedValue(SOURCES);
  (adminApi.syncDataSource as Mock).mockResolvedValue({
    id: 1, name: "BazarDor", kind: "bazardor", status: "ok",
    last_sync_at: "2026-12-08T14:00:00", message: "ok",
  });
  (forecastApi.hubs as Mock).mockResolvedValue({ hubs: [], crops: [] });
  (pricesApi.manualList as Mock).mockResolvedValue({ items: [] });
});

describe("AdminDataSourcesPage (v7.32)", () => {
  it("shows configured sources available, datasets manual, and no stale cards", async () => {
    renderWithProviders(<AdminDataSourcesPage />);
    await waitFor(() => expect(screen.getByText("BazarDor")).toBeInTheDocument());

    for (const name of ["Bangladesh DAM via Dordekha", "Open-Meteo", "World Bank Open Data",
                        "FAOSTAT", "CGIAR Big Data", "PlantVillage"]) {
      expect(screen.getByText(name)).toBeInTheDocument();
    }
    expect(screen.getAllByText("Available")).toHaveLength(4);
    expect(screen.getAllByText("Manual")).toHaveLength(3);
    expect(screen.queryByText("OpenWeatherMap")).not.toBeInTheDocument();
    expect(screen.queryByText("Not configured")).not.toBeInTheDocument();
    expect(screen.getByText(/Official DAM daily prices via the Dordekha API/)).toBeInTheDocument();

    const checks = screen.getAllByRole("button", { name: "Check" });
    expect(checks).toHaveLength(4);
    fireEvent.click(checks[0]);
    await waitFor(() => expect(adminApi.syncDataSource).toHaveBeenCalledWith(1));
  });
});
