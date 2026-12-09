// Direct Open-Meteo fetch from the visitor's browser.
//
// Why this exists: the backend calls Open-Meteo from the server's IP.
// On shared cloud hosts (e.g. Render free) that IP is shared with many
// other services, and Open-Meteo's free limits are counted per IP — so
// the server call can answer 429 even though the API itself is healthy
// (seen live on Render 2026-11-18: /api/v1/weather/dhaka returned
// available:false while the identical request from another network
// returned 200). A browser call comes from the visitor's own IP, so it
// is not affected by the server's shared-IP limit. Open-Meteo sends
// Access-Control-Allow-Origin: *, so a direct browser fetch works with
// no key and no proxy.
//
// This is a FALLBACK, not the primary path: the Weather page tries the
// backend first (10-minute server cache, one shared request per hub)
// and only calls this when the backend reports unavailable. The
// request, the parsing and the returned WeatherResponse shape mirror
// backend/app/services/datasources/openmeteo.py exactly, so the page
// renders either source identically; `direct: true` marks the payload
// so the UI can say where the data came from. Returns null on ANY
// failure — the caller keeps the backend's labelled "unavailable"
// state, never invented values.

import type { WeatherCurrent, WeatherDay, WeatherHour, WeatherResponse } from "../services/api";

export const OPEN_METEO_FORECAST_URL = "https://api.open-meteo.com/v1/forecast";
export const DIRECT_TIMEOUT_MS = 15_000;

// WMO weather codes grouped into the same condition slugs the backend
// uses (backend/app/services/datasources/openmeteo.py).
const WMO_CONDITIONS: Record<number, string> = {
  0: "clear",
  1: "partly_cloudy",
  2: "partly_cloudy",
  3: "overcast",
  45: "fog",
  48: "fog",
  51: "drizzle",
  53: "drizzle",
  55: "drizzle",
  56: "drizzle",
  57: "drizzle",
  61: "rain",
  63: "rain",
  65: "rain",
  66: "rain",
  67: "rain",
  71: "snow",
  73: "snow",
  75: "snow",
  77: "snow",
  80: "rain",
  81: "rain",
  82: "rain",
  85: "snow",
  86: "snow",
  95: "thunderstorm",
  96: "thunderstorm",
  99: "thunderstorm",
};

export function conditionForCode(code: number | null | undefined): string {
  if (code == null) return "unknown";
  return WMO_CONDITIONS[code] ?? "unknown";
}

/** Round a numeric API value, preserving null for missing data. */
function round(value: unknown, digits = 1): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  const rounded = Number(n.toFixed(digits));
  return digits === 0 ? Math.round(rounded) : rounded;
}

/**
 * Convert an Open-Meteo hub-local wall time ("2026-12-06T17:45" in the
 * payload's `timezone`, e.g. Asia/Dhaka) to an unambiguous UTC ISO string
 * — the same conversion the backend makes (backend/app/services/
 * datasources/openmeteo.py::_hub_time_to_utc_iso). The frontend's
 * parseApiDate treats naive datetimes as UTC, so passing the wall time
 * through made the observation time render ~6h ahead (17:45 shown as
 * 23:45 — v7.24 SQA, 6 Dec). The offset is resolved with Intl (two
 * passes so a DST transition at the boundary still converges); a value
 * that cannot be parsed, or an unknown zone, passes through untouched —
 * never crash, never invent. Exported for tests.
 */
export function wallTimeToUtcIso(wall: string | null | undefined, timeZone?: string | null): string | null {
  if (!wall) return wall ?? null;
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(wall);
  if (!m) return wall;
  const [, y, mo, d, h, mi, s] = m;
  const wallAsUtc = Date.UTC(+y, +mo - 1, +d, +h, +mi, +(s ?? 0));
  if (!timeZone) return new Date(wallAsUtc).toISOString();
  try {
    const dtf = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    const offsetAt = (t: number): number => {
      const parts = dtf.formatToParts(new Date(t));
      const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
      const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
      return asUtc - t;
    };
    const utc = wallAsUtc - offsetAt(wallAsUtc - offsetAt(wallAsUtc));
    return new Date(utc).toISOString();
  } catch {
    return wall;
  }
}

export interface DirectHub {
  id: string;
  name: string;
  lat: number;
  lon: number;
}

interface OpenMeteoPayload {
  timezone?: string;
  current?: Record<string, unknown>;
  hourly?: {
    time?: string[];
    temperature_2m?: unknown[];
    precipitation_probability?: unknown[];
    weather_code?: unknown[];
  };
  daily?: {
    time?: string[];
    temperature_2m_max?: unknown[];
    temperature_2m_min?: unknown[];
    precipitation_sum?: unknown[];
    precipitation_probability_max?: unknown[];
    weather_code?: unknown[];
    sunrise?: unknown[];
    sunset?: unknown[];
    uv_index_max?: unknown[];
  };
}

function dailyRows(daily: NonNullable<OpenMeteoPayload["daily"]>, timeZone?: string | null): WeatherDay[] {
  const dates = Array.isArray(daily.time) ? daily.time : [];
  const col = (name: keyof NonNullable<OpenMeteoPayload["daily"]>): unknown[] => {
    const values = daily[name];
    return Array.isArray(values) ? values : [];
  };
  const tempMax = col("temperature_2m_max");
  const tempMin = col("temperature_2m_min");
  const rain = col("precipitation_sum");
  const codes = col("weather_code");
  const prob = col("precipitation_probability_max");
  const sunrise = col("sunrise");
  const sunset = col("sunset");
  const uv = col("uv_index_max");
  const at = (values: unknown[], i: number): unknown => (i < values.length ? values[i] : null);
  return dates.map((date, i) => {
    const codeRaw = at(codes, i);
    const code = typeof codeRaw === "number" ? codeRaw : null;
    return {
      date,
      temp_max_c: round(at(tempMax, i)),
      temp_min_c: round(at(tempMin, i)),
      rain_mm: round(at(rain, i)),
      rain_probability_pct: round(at(prob, i), 0),
      weather_code: code,
      condition: conditionForCode(code),
      // v7.28: sunrise/sunset as UTC ISO (same conversion as
      // current.time) so the frontend formats them in the hub zone.
      sunrise: wallTimeToUtcIso(typeof at(sunrise, i) === "string" ? (at(sunrise, i) as string) : null, timeZone ?? null),
      sunset: wallTimeToUtcIso(typeof at(sunset, i) === "string" ? (at(sunset, i) as string) : null, timeZone ?? null),
      uv_index_max: round(at(uv, i)),
    };
  });
}

/** Next 24 hourly slots starting at the current hub hour — mirrors the
 *  backend slice (backend/app/services/datasources/openmeteo.py::
 *  _hourly_next_24h). `currentWallHour` is the raw hub wall time
 *  ("2026-11-17T11:00") from current.time before UTC conversion. */
function hourlyNext24h(payload: OpenMeteoPayload, currentWallHour: string | null): WeatherHour[] {
  const hourly = payload.hourly;
  const times = Array.isArray(hourly?.time) ? hourly.time : [];
  if (times.length === 0) return [];
  const temps = Array.isArray(hourly?.temperature_2m) ? hourly.temperature_2m : [];
  const probs = Array.isArray(hourly?.precipitation_probability) ? hourly.precipitation_probability : [];
  const codes = Array.isArray(hourly?.weather_code) ? hourly.weather_code : [];
  const at = (values: unknown[], i: number): unknown => (i < values.length ? values[i] : null);
  let idx = 0;
  if (currentWallHour) {
    const found = times.findIndex((t) => typeof t === "string" && t >= currentWallHour);
    idx = found === -1 ? times.length : found;
  }
  const tz = payload.timezone ?? null;
  return times.slice(idx, idx + 24).map((t, j) => {
    const i = idx + j;
    const codeRaw = at(codes, i);
    const code = typeof codeRaw === "number" ? codeRaw : null;
    return {
      time: wallTimeToUtcIso(typeof t === "string" ? t : null, tz) ?? "",
      temperature_c: round(at(temps, i)),
      precipitation_probability_pct: round(at(probs, i), 0),
      weather_code: code,
      condition: conditionForCode(code),
    };
  });
}

/**
 * Turn a raw Open-Meteo forecast payload into the WeatherResponse the
 * Weather page renders. Pure function, exported for tests.
 *
 * "Today" comes from the API's own `current.time` (hub-local clock),
 * falling back to the browser's local date — the past/forecast split
 * must follow the hub's day, not the server's UTC day.
 */
export function transformOpenMeteo(
  payload: OpenMeteoPayload,
  hub: DirectHub,
  todayIso?: string,
): WeatherResponse {
  const current = payload.current ?? {};
  const today =
    todayIso ?? (typeof current.time === "string" ? current.time.slice(0, 10) : null) ?? new Date().toISOString().slice(0, 10);
  const rows = dailyRows(payload.daily ?? {}, payload.timezone ?? null);
  const past: WeatherDay[] = [];
  const forecast: WeatherDay[] = [];
  for (const row of rows) {
    if (row.date < today) {
      // Rain probability is meaningless for days already past.
      const { rain_probability_pct: _dropped, ...pastRow } = row;
      past.push(pastRow);
    } else {
      forecast.push(row);
    }
  }
  const notes: string[] = [];
  if (past.length === 0) notes.push("past_unavailable");

  const codeRaw = current.weather_code;
  const code = typeof codeRaw === "number" ? codeRaw : null;
  // Raw hub wall hour ("2026-11-17T11:00") for the hourly slice — taken
  // before the UTC conversion below.
  const currentWallHour =
    typeof current.time === "string" ? `${current.time.slice(0, 13)}:00` : null;
  const currentOut: WeatherCurrent = {
    // v7.24: hub-local wall time -> UTC ISO (see wallTimeToUtcIso) so the
    // observation time does not render ~6h ahead. `today` above was
    // already derived from the raw wall time, so the past/forecast split
    // still follows the hub's day.
    time: wallTimeToUtcIso(typeof current.time === "string" ? current.time : null, payload.timezone ?? null),
    temperature_c: round(current.temperature_2m),
    humidity_pct: round(current.relative_humidity_2m, 0),
    precipitation_mm: round(current.precipitation),
    wind_speed_kmh: round(current.wind_speed_10m),
    // v7.28: detail-tab values (mirror the backend's extended current).
    wind_direction_deg: round(current.wind_direction_10m, 0),
    pressure_hpa: round(current.surface_pressure),
    visibility_m: round(current.visibility, 0),
    weather_code: code,
    condition: conditionForCode(code),
  };
  return {
    hub: hub.id,
    hub_name: hub.name,
    available: true,
    source: "open-meteo",
    fetched_at: new Date().toISOString(),
    timezone: payload.timezone ?? null,
    current: currentOut,
    past,
    forecast,
    hourly: hourlyNext24h(payload, currentWallHour),
    notes,
    direct: true,
  };
}

/**
 * Fetch past 7 days + current + next 7 days for one hub, directly from
 * the visitor's browser. Same single Forecast API call the backend
 * makes (past_days=7, forecast_days=8). Returns null on any failure.
 */
export async function fetchDirectWeather(hub: DirectHub): Promise<WeatherResponse | null> {
  const params = new URLSearchParams({
    latitude: String(hub.lat),
    longitude: String(hub.lon),
    // v7.28: same extended variables as the backend (detail tabs +
    // hourly chart + sunrise/sunset/UV) so the fallback payload carries
    // the same data, not a thinner one.
    current:
      "temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m,wind_direction_10m,surface_pressure,visibility",
    hourly: "temperature_2m,precipitation_probability,weather_code",
    daily:
      "temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,weather_code,sunrise,sunset,uv_index_max",
    past_days: "7",
    forecast_days: "8",
    timezone: "auto",
  });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DIRECT_TIMEOUT_MS);
  try {
    const res = await fetch(`${OPEN_METEO_FORECAST_URL}?${params}`, { signal: controller.signal });
    if (!res.ok) return null;
    const payload = (await res.json()) as OpenMeteoPayload;
    if (!payload || typeof payload !== "object") return null;
    return transformOpenMeteo(payload, hub);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
