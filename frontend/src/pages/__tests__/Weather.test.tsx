import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "../../test/test-utils";
import { WeatherPage } from "../Weather";

vi.mock("../../services/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../services/api")>();
  return {
    ...actual,
    weatherApi: { get: vi.fn() },
    forecastApi: { hubs: vi.fn(), sklearn: vi.fn() },
  };
});

// The direct browser fallback is mocked here so the page tests never
// touch the live network; the real fetch + transform are covered by
// utils/openmeteo.test.ts.
vi.mock("../../utils/openmeteo", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../utils/openmeteo")>();
  return { ...actual, fetchDirectWeather: vi.fn() };
});

import { forecastApi, weatherApi, type WeatherResponse } from "../../services/api";
import { fetchDirectWeather } from "../../utils/openmeteo";

const HUBS = {
  profile: "bangladesh",
  hubs: [
    { id: "dhaka", name: "Dhaka", country: "Bangladesh", currency: "BDT", lat: 23.8103, lon: 90.4125 },
    { id: "sylhet", name: "Sylhet", country: "Bangladesh", currency: "BDT", lat: 24.8949, lon: 91.8687 },
  ],
  crops: [],
};

const SUCCESS: WeatherResponse = {
  hub: "dhaka",
  hub_name: "Dhaka",
  available: true,
  source: "open-meteo",
  fetched_at: "2026-11-17T05:15:00+00:00",
  timezone: "Asia/Dhaka",
  current: {
    time: "2026-11-17T05:15:00+00:00",
    temperature_c: 28.9,
    humidity_pct: 51,
    precipitation_mm: 0,
    wind_speed_kmh: 6,
    wind_direction_deg: 185,
    pressure_hpa: 1012.9,
    visibility_m: 7660,
    weather_code: 0,
    condition: "clear",
  },
  past: [
    {
      date: "2026-11-16",
      temp_max_c: 29.4,
      temp_min_c: 21.9,
      rain_mm: 0,
      weather_code: 3,
      condition: "overcast",
      sunrise: "2026-11-16T00:05:00.000Z",
      sunset: "2026-11-16T11:20:00.000Z",
      uv_index_max: 5.0,
    },
  ],
  forecast: [
    {
      date: "2026-11-17",
      temp_max_c: 29.8,
      temp_min_c: 21.7,
      rain_mm: 0,
      rain_probability_pct: 0,
      weather_code: 3,
      condition: "overcast",
      sunrise: "2026-11-17T00:28:00.000Z",
      sunset: "2026-11-17T11:11:00.000Z",
      uv_index_max: 5.3,
    },
    {
      date: "2026-11-18",
      temp_max_c: 29.0,
      temp_min_c: 19.2,
      rain_mm: 0,
      rain_probability_pct: 1,
      weather_code: 3,
      condition: "overcast",
      sunrise: "2026-11-18T00:28:00.000Z",
      sunset: "2026-11-18T11:11:00.000Z",
      uv_index_max: 4.8,
    },
  ],
  hourly: [
    { time: "2026-11-17T05:00:00.000Z", temperature_c: 28.9, precipitation_probability_pct: 0, weather_code: 0, condition: "clear" },
    { time: "2026-11-17T06:00:00.000Z", temperature_c: 29.5, precipitation_probability_pct: 10, weather_code: 1, condition: "partly_cloudy" },
    { time: "2026-11-17T07:00:00.000Z", temperature_c: 30.1, precipitation_probability_pct: 0, weather_code: 0, condition: "clear" },
  ],
  notes: [],
};

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("fm_lang", "en");
  vi.mocked(forecastApi.hubs).mockResolvedValue(HUBS);
  // Default: the direct fallback is unavailable, so each test exercises
  // the backend path unless it opts into the fallback explicitly.
  vi.mocked(fetchDirectWeather).mockResolvedValue(null);
  // mockResolvedValue (not Once): the page fires one query per hub for
  // the pill row plus the selected-hub query, so a single-use mock
  // would starve whichever query runs second.
  vi.mocked(weatherApi.get).mockResolvedValue(SUCCESS);
});

describe("WeatherPage", () => {
  it("shows the MSN header, 7-day cards and hourly chart on success", async () => {
    renderWithProviders(<WeatherPage />, { route: "/weather" });

    await waitFor(() => {
      expect(screen.getByText("7-day forecast")).toBeInTheDocument();
    });
    // Big temp (0 decimals) + unit suffix; the pill shows the same value.
    expect(screen.getAllByText("29°").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("Clear sky").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Hourly forecast")).toBeInTheDocument();
    expect(screen.getByText(/Source: Open-Meteo/)).toBeInTheDocument();
    expect(vi.mocked(weatherApi.get)).toHaveBeenCalledWith("dhaka");
  });

  it("shows the division pill row with real temps and Dhaka selected", async () => {
    renderWithProviders(<WeatherPage />, { route: "/weather" });

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Dhaka/ })).toBeInTheDocument();
    });
    const dhaka = screen.getByRole("button", { name: /Dhaka/ });
    expect(dhaka).toHaveAttribute("aria-pressed", "true");
    // The pill temp arrives with its query — wait for it, not just the button.
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Dhaka/ }).textContent).toContain("29°");
    });
    expect(screen.getByRole("button", { name: /Sylhet/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Scroll left/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Scroll right/ })).toBeInTheDocument();
  });

  it("the °C/°F toggle really converts every displayed temperature", async () => {
    renderWithProviders(<WeatherPage />, { route: "/weather" });

    await waitFor(() => {
      expect(screen.getByText("7-day forecast")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: "°F" }));
    // 28.9°C = 84°F; the header and the pills convert together.
    await waitFor(() => {
      expect(screen.getAllByText("84°").length).toBeGreaterThanOrEqual(2);
    });
    fireEvent.click(screen.getByRole("button", { name: "°C" }));
    await waitFor(() => {
      expect(screen.getAllByText("29°").length).toBeGreaterThanOrEqual(2);
    });
  });

  it("the detail tabs switch panels with real values", async () => {
    renderWithProviders(<WeatherPage />, { route: "/weather" });

    await waitFor(() => {
      expect(screen.getByText("7-day forecast")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("tab", { name: "Wind" }));
    expect(screen.getByText(/6 km\/h/)).toBeInTheDocument();
    expect(screen.getByText(/185°/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "UV" }));
    expect(screen.getByText(/5.3 · Moderate/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Air Quality" }));
    expect(screen.getByText(/Air quality data is not available/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Pressure" }));
    expect(screen.getByText(/1,013 hPa/)).toBeInTheDocument();
  });

  it("the 7-day row shows Yesterday, Today (highlighted) and coming days", async () => {
    renderWithProviders(<WeatherPage />, { route: "/weather" });

    await waitFor(() => {
      expect(screen.getByText("7-day forecast")).toBeInTheDocument();
    });
    expect(screen.getByText("Yesterday")).toBeInTheDocument();
    expect(screen.getByText("Today")).toBeInTheDocument();
    // Today card carries the orange highlight ring.
    const todayCard = screen.getByText("Today").closest("div");
    expect(todayCard?.className).toContain("ring-ghorange");
  });

  it("the '+1 more' control expands the extra details", async () => {
    renderWithProviders(<WeatherPage />, { route: "/weather" });

    await waitFor(() => {
      expect(screen.getByText("7-day forecast")).toBeInTheDocument();
    });
    expect(screen.queryByText(/1,013 hPa/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "+1 more" }));
    expect(screen.getByText(/1,013 hPa/)).toBeInTheDocument();
    expect(screen.getByText(/7.7 km/)).toBeInTheDocument();
  });

  it("shows a labelled unavailable state and no weather values when Open-Meteo is down", async () => {
    vi.mocked(weatherApi.get).mockResolvedValue({
      hub: "dhaka",
      hub_name: "Dhaka",
      available: false,
      note: "Open-Meteo weather service is unreachable right now; no weather data is available.",
      source: "open-meteo",
      fetched_at: "2026-11-17T05:15:00+00:00",
    });
    renderWithProviders(<WeatherPage />, { route: "/weather" });

    await waitFor(() => {
      expect(screen.getByText("Weather data is unavailable")).toBeInTheDocument();
    });
    expect(screen.getByText(/Open-Meteo weather service is unreachable/)).toBeInTheDocument();
    expect(screen.queryByText("7-day forecast")).not.toBeInTheDocument();
  });

  it("shows an error state with retry when the request fails", async () => {
    vi.mocked(weatherApi.get).mockRejectedValue({
      response: { data: { detail: "Server exploded" }, status: 500 },
      message: "Request failed with status code 500",
    });
    renderWithProviders(<WeatherPage />, { route: "/weather" });

    await waitFor(() => {
      expect(screen.getByText(/Server exploded/)).toBeInTheDocument();
    });
    expect(screen.getByText("Try again")).toBeInTheDocument();
  });

  it("shows the past-unavailable note when only the archive failed", async () => {
    vi.mocked(weatherApi.get).mockResolvedValue({ ...SUCCESS, past: [], notes: ["past_unavailable"] });
    renderWithProviders(<WeatherPage />, { route: "/weather" });

    await waitFor(() => {
      expect(screen.getByText(/Past-day data is unavailable right now/)).toBeInTheDocument();
    });
    // Today + forecast still render.
    expect(screen.getAllByText("29°").length).toBeGreaterThanOrEqual(1);
  });

  it("falls back to a direct browser fetch when the backend reports unavailable", async () => {
    vi.mocked(weatherApi.get).mockResolvedValue({
      hub: "dhaka",
      hub_name: "Dhaka",
      available: false,
      note: "Open-Meteo weather service is unreachable right now; no weather data is available.",
      source: "open-meteo",
      fetched_at: "2026-11-17T05:15:00+00:00",
    });
    vi.mocked(fetchDirectWeather).mockResolvedValue({ ...SUCCESS, direct: true });
    renderWithProviders(<WeatherPage />, { route: "/weather" });

    await waitFor(() => {
      expect(screen.getByText("7-day forecast")).toBeInTheDocument();
    });
    expect(screen.queryByText("Weather data is unavailable")).not.toBeInTheDocument();
    // The direct payload is labelled as such in the source line.
    expect(screen.getByText(/fetched directly in your browser/)).toBeInTheDocument();
    expect(vi.mocked(fetchDirectWeather)).toHaveBeenCalledWith(
      expect.objectContaining({ id: "dhaka", lat: 23.8103, lon: 90.4125 }),
    );
  });
});
