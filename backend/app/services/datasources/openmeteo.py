"""Open-Meteo weather (past 7 days + current + next 7 days) per hub.

Free, no API key required. A SINGLE Forecast API call with ``past_days=7``
returns the past 7 days, today, and the next 7 days in one response — the
Archive API is deliberately NOT used: it is ERA5 reanalysis with a ~2-day
delay, while the Forecast API's past days are available immediately.

Returns None when the Forecast API is unreachable — callers must surface
the "unavailable" state, never substitute invented values. Every value in
the returned payload carries its source ("open-meteo") and fetch timestamp.

fetch_daily_outlook() is the keyless replacement for the retired
OpenWeather adapter (datasources/openweather.py, legacy since 2026-11-17):
same return shape, so the logistics derating, forecast context and
advisor weather all work with ZERO API keys.
"""
from __future__ import annotations

import logging
from datetime import date, datetime, timezone
from zoneinfo import ZoneInfo

import httpx

logger = logging.getLogger(__name__)

FORECAST_URL = "https://api.open-meteo.com/v1/forecast"
SOURCE = "open-meteo"
TIMEOUT_S = 15
PAST_DAYS = 7
FORECAST_DAYS = 8  # today + next 7 days

# WMO weather codes (https://open-meteo.com/en/docs#weathervariables) grouped
# into plain-language condition slugs used by the UI.
_WMO_CONDITIONS: dict[int, str] = {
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
}


def condition_for_code(code: int | None) -> str:
    """Map a WMO weather code to a condition slug, or "unknown"."""
    if code is None:
        return "unknown"
    return _WMO_CONDITIONS.get(int(code), "unknown")


def _round(value, digits: int = 1):
    """Round a numeric API value, preserving None for missing data."""
    if value is None:
        return None
    try:
        rounded = round(float(value), digits)
    except (TypeError, ValueError):
        return None
    return int(rounded) if digits == 0 else rounded


def _daily_rows(data: dict, include_probability: bool, tz_name: str | None = None) -> list[dict]:
    """Parse Open-Meteo's parallel daily arrays into per-day dicts.

    Arrays may be shorter than the date list (or a variable absent) when the
    API has no value for a day — those fields become None, never 0 or a
    guessed value. Sunrise/sunset arrive as hub-local wall times and are
    converted to UTC ISO (same as current.time, v7.24) when tz_name is
    given; without it they stay raw wall strings (fetch_daily_outlook
    drops them from its output anyway).
    """
    daily = data.get("daily") or {}
    dates = daily.get("time") or []

    def col(name: str) -> list:
        values = daily.get(name)
        return values if isinstance(values, list) else []

    temp_max = col("temperature_2m_max")
    temp_min = col("temperature_2m_min")
    rain = col("precipitation_sum")
    codes = col("weather_code")
    prob = col("precipitation_probability_max")
    sunrise = col("sunrise")
    sunset = col("sunset")
    uv = col("uv_index_max")

    def at(values: list, i: int):
        return values[i] if i < len(values) else None

    rows = []
    for i, day in enumerate(dates):
        code = at(codes, i)
        row = {
            "date": day,
            "temp_max_c": _round(at(temp_max, i)),
            "temp_min_c": _round(at(temp_min, i)),
            "rain_mm": _round(at(rain, i)),
            "weather_code": code,
            "condition": condition_for_code(code),
            # v7.28 (MSN weather layout): the UV tab reads today's max,
            # and the hourly chart marks sunrise/sunset from these rows.
            "sunrise": _hub_time_to_utc_iso(at(sunrise, i), tz_name) if tz_name else at(sunrise, i),
            "sunset": _hub_time_to_utc_iso(at(sunset, i), tz_name) if tz_name else at(sunset, i),
            "uv_index_max": _round(at(uv, i)),
        }
        if include_probability:
            row["rain_probability_pct"] = _round(at(prob, i), 0)
        rows.append(row)
    return rows


def _hub_time_to_utc_iso(wall: str | None, tz_name: str | None) -> str | None:
    """Open-Meteo's ``current.time`` is a naive wall time in the hub's own
    timezone (the request uses ``timezone: "auto"``, so the payload says
    e.g. ``"timezone": "Asia/Dhaka"`` and ``"time": "2026-12-06T17:45"``).
    The frontend's parseApiDate treats naive datetimes as UTC, so passing
    the wall time through made the observation time render ~6h ahead
    (17:45 shown as 23:45 — v7.24 SQA, 6 Dec). Interpret the wall time in
    the hub zone and emit an unambiguous UTC ISO string instead. A value
    that already carries an offset is converted as-is. Returns the raw
    value when it cannot be parsed — never crash, never invent."""
    if not wall:
        return wall
    try:
        naive = datetime.fromisoformat(wall)
        if naive.tzinfo is not None:
            return naive.astimezone(timezone.utc).isoformat()
        tz = ZoneInfo(tz_name) if tz_name else timezone.utc
        return naive.replace(tzinfo=tz).astimezone(timezone.utc).isoformat()
    except (ValueError, KeyError):
        return wall


def _wall_hour(utc_iso: str | None, tz_name: str | None) -> str | None:
    """UTC ISO instant -> hub-local wall hour string ("2026-12-07T23:00").

    The hourly arrays are naive wall times in the hub zone, so the slice
    start is found by string comparison against this wall hour. Returns
    None when the instant or the zone cannot be parsed — the caller then
    falls back to the first hourly entry instead of crashing."""
    if not utc_iso:
        return None
    try:
        dt = datetime.fromisoformat(utc_iso)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        tz = ZoneInfo(tz_name) if tz_name else timezone.utc
        return dt.astimezone(tz).strftime("%Y-%m-%dT%H:00")
    except (ValueError, KeyError):
        return None


def _hourly_next_24h(data: dict, current_time_utc_iso: str | None, tz_name: str | None) -> list[dict]:
    """Next 24 hourly slots starting at the current hub hour.

    The Forecast API returns hourly arrays for the whole past+forecast
    window (15 days x 24h); the page's hourly chart only needs the next
    24h, so slice them here and keep the payload small. Times are
    converted to UTC ISO (same as current.time, v7.24) so the frontend
    formats them in the hub zone whatever the viewer's timezone is.
    A missing/short hourly block yields an empty list — the chart then
    shows its honest unavailable state, never invented hours."""
    hourly = data.get("hourly") or {}
    times = hourly.get("time") or []
    if not isinstance(times, list) or not times:
        return []

    def col(name: str) -> list:
        values = hourly.get(name)
        return values if isinstance(values, list) else []

    temps = col("temperature_2m")
    probs = col("precipitation_probability")
    codes = col("weather_code")

    def at(values: list, i: int):
        return values[i] if i < len(values) else None

    start = _wall_hour(current_time_utc_iso, tz_name)
    idx = 0
    if start:
        for i, t in enumerate(times):
            if isinstance(t, str) and t >= start:
                idx = i
                break
        else:
            idx = len(times)
    hours = []
    for i in range(idx, min(idx + 24, len(times))):
        code = at(codes, i)
        hours.append({
            "time": _hub_time_to_utc_iso(times[i], tz_name),
            "temperature_c": _round(at(temps, i)),
            "precipitation_probability_pct": _round(at(probs, i), 0),
            "weather_code": code,
            "condition": condition_for_code(code),
        })
    return hours


def _get_json(client: httpx.Client, url: str, params: dict) -> dict:
    r = client.get(url, params=params)
    r.raise_for_status()
    return r.json()  # may raise ValueError on a non-JSON body; caller handles it


def fetch_weather(lat: float, lon: float, client: httpx.Client | None = None,
                  today: date | None = None) -> dict | None:
    """Fetch past + current + forecast weather for one hub.

    One Forecast API call with ``past_days=7`` covers all three windows.
    Returns None when the API is unreachable. If the response contains no
    past days at all, ``past`` is an empty list and a ``past_unavailable``
    note is recorded — the missing past is labelled, never filled in. A
    short (but non-empty) past is shown as-is; every row carries its date,
    so no false impression of completeness is created.
    """
    today = today or date.today()
    own = client is None
    client = client or httpx.Client(timeout=TIMEOUT_S)
    try:
        try:
            forecast = _get_json(client, FORECAST_URL, {
                "latitude": lat, "longitude": lon,
                # v7.28 (MSN weather layout): wind direction, surface
                # pressure and visibility feed the detail tabs; the
                # hourly block feeds the 24h temperature chart; sunrise/
                # sunset mark the chart and UV max feeds the UV tab.
                "current": "temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m,"
                           "wind_direction_10m,surface_pressure,visibility",
                "hourly": "temperature_2m,precipitation_probability,weather_code",
                "daily": "temperature_2m_max,temperature_2m_min,precipitation_sum,"
                         "precipitation_probability_max,weather_code,sunrise,sunset,uv_index_max",
                "past_days": PAST_DAYS,
                "forecast_days": FORECAST_DAYS,
                "timezone": "auto",
            })
        except httpx.HTTPError as exc:
            # Logged, not swallowed: on shared cloud hosts the cause (429
            # rate limit on the shared IP, timeout, DNS) is only visible
            # in the server log — the caller still gets the same None.
            logger.warning("Open-Meteo request failed: %s: %s",
                           type(exc).__name__, exc)
            return None
        except ValueError:  # non-JSON body: same "unavailable" outcome, never a 500
            logger.warning("Open-Meteo returned a non-JSON body")
            return None
    finally:
        if own:
            client.close()

    today_iso = today.isoformat()
    tz_name = forecast.get("timezone")
    rows = _daily_rows(forecast, include_probability=True, tz_name=tz_name)
    past: list[dict] = []
    future: list[dict] = []
    for row in rows:
        if row["date"] < today_iso:
            # Rain probability is meaningless for days already past.
            row.pop("rain_probability_pct", None)
            past.append(row)
        else:
            future.append(row)
    notes: list[str] = []
    if not past:
        notes.append("past_unavailable")

    current = forecast.get("current") or {}
    code = current.get("weather_code")
    current_time = _hub_time_to_utc_iso(current.get("time"), forecast.get("timezone"))
    return {
        "source": SOURCE,
        "fetched_at": datetime.now(timezone.utc).isoformat(),
        "timezone": forecast.get("timezone"),
        "current": {
            # v7.24: hub-local wall time -> UTC ISO (see _hub_time_to_utc_iso).
            "time": current_time,
            "temperature_c": _round(current.get("temperature_2m")),
            "humidity_pct": _round(current.get("relative_humidity_2m"), 0),
            "precipitation_mm": _round(current.get("precipitation")),
            "wind_speed_kmh": _round(current.get("wind_speed_10m")),
            # v7.28: detail-tab values — wind direction (degrees),
            # surface pressure (hPa), visibility (m). Missing stays None.
            "wind_direction_deg": _round(current.get("wind_direction_10m"), 0),
            "pressure_hpa": _round(current.get("surface_pressure")),
            "visibility_m": _round(current.get("visibility"), 0),
            "weather_code": code,
            "condition": condition_for_code(code),
        },
        "past": past,
        "forecast": future,
        # v7.28: next 24 hourly slots for the temperature chart.
        "hourly": _hourly_next_24h(forecast, current_time, forecast.get("timezone")),
        "notes": notes,
    }


def fetch_daily_outlook(lat: float, lon: float, client: httpx.Client | None = None,
                        today: date | None = None) -> list[dict] | None:
    """Daily outlook for today + the next 7 days, in the EXACT shape the
    retired OpenWeather adapter returned — a list of {date, temp_min_c,
    temp_max_c, rain_mm, rain_probability} — but from keyless Open-Meteo,
    so the logistics derating, forecast context and advisor weather no
    longer need OPENWEATHER_API_KEY (deprecated 2026-11-17; ignored if
    present in .env).

    rain_probability is precipitation_probability_max / 100 (0.0-1.0).
    A missing rain value becomes 0.0 (no rain data -> no derating, the
    same outcome as 'weather unknown' for the speed factor); missing
    temps stay None. Returns None when the API is unreachable, the body
    is not JSON, or the JSON is not an object; returns [] when the
    response is well-formed but has no daily rows. Callers treat any
    falsy value as 'weather unknown' and must never 500 on it.
    """
    today = today or date.today()
    own = client is None
    client = client or httpx.Client(timeout=TIMEOUT_S)
    try:
        try:
            data = _get_json(client, FORECAST_URL, {
                "latitude": lat, "longitude": lon,
                "daily": "temperature_2m_max,temperature_2m_min,precipitation_sum,"
                         "precipitation_probability_max",
                "forecast_days": FORECAST_DAYS,
                "timezone": "auto",
            })
        except httpx.HTTPError as exc:
            logger.warning("Open-Meteo request failed: %s: %s",
                           type(exc).__name__, exc)
            return None
        except ValueError:  # non-JSON body: same "unavailable" outcome, never a 500
            logger.warning("Open-Meteo returned a non-JSON body")
            return None
    finally:
        if own:
            client.close()
    if not isinstance(data, dict):
        return None
    today_iso = today.isoformat()
    out: list[dict] = []
    for row in _daily_rows(data, include_probability=True):
        if row["date"] < today_iso:
            continue  # the API returns today onwards; ignore any past rows
        prob = row.get("rain_probability_pct")
        out.append({
            "date": row["date"],
            "temp_min_c": row["temp_min_c"],
            "temp_max_c": row["temp_max_c"],
            "rain_mm": row["rain_mm"] if row["rain_mm"] is not None else 0.0,
            "rain_probability": round(prob / 100, 2) if prob is not None else 0.0,
        })
        if len(out) >= FORECAST_DAYS:
            break
    return out


def speed_factor(outlook: list[dict] | None, heavy_rain_mm: float = 10.0) -> tuple[float, str]:
    """Travel-speed multiplier (<1 slows trucks). Heuristic: heavy rain -> 0.75, rain -> 0.9.
    Unknown weather -> 1.0 with an explicit note. (Moved here from the
    retired openweather adapter 2026-11-17; behaviour unchanged.)"""
    if not outlook:
        return 1.0, "weather unavailable; no derating applied"
    today = outlook[0]
    if today["rain_mm"] >= heavy_rain_mm:
        return 0.75, f"heavy rain expected ({today['rain_mm']} mm); speeds derated 25%"
    if today["rain_mm"] >= 2.0:
        return 0.9, f"rain expected ({today['rain_mm']} mm); speeds derated 10%"
    return 1.0, "no significant rain expected"
