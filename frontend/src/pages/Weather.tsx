import { useMemo, useState } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import {
  CloudSun,
  Droplets,
  Eye,
  Gauge,
  Moon,
  Navigation,
  Sun,
  Sunrise,
  Sunset,
  Umbrella,
  Wind,
} from "lucide-react";
import { forecastApi, weatherApi, type WeatherDay, type WeatherResponse } from "../services/api";
import { useLang } from "../i18n/LanguageContext";
import { apiErrorMessage } from "../utils/format";
import { FALLBACK_HUBS } from "../utils/geo";
import { hubLabel } from "../utils/priceLabels";
import { fetchDirectWeather } from "../utils/openmeteo";
import {
  conditionCardClass,
  conditionGlyph,
  conditionLabelKey,
  conditionPillClass,
  moonPhase,
  tempColorClass,
} from "../utils/weather";
import { Button, Card, EmptyState, ErrorState, PageHeader, Spinner } from "../components/ui/core";
import { DivisionPillRow, type DivisionPillItem } from "../components/ui/DivisionPillRow";

/** Fetch one hub's weather: backend first (10-minute server cache), direct
 *  browser call to Open-Meteo when the server cannot reach it. Shared by
 *  the selected-hub query and the per-division pill queries. */
async function fetchHubWeather(
  hubId: string,
  hubs: Array<{ id: string; name: string; lat: number; lon: number }>
): Promise<WeatherResponse> {
  let backend: WeatherResponse | null = null;
  let backendError: unknown = null;
  try {
    backend = await weatherApi.get(hubId);
    if (backend.available) return backend;
  } catch (err) {
    backendError = err;
  }
  const info = hubs.find((h) => h.id === hubId) ?? FALLBACK_HUBS.find((h) => h.id === hubId);
  if (info) {
    const direct = await fetchDirectWeather({
      id: info.id,
      name: info.name,
      lat: info.lat,
      lon: info.lon,
    });
    if (direct) return direct;
  }
  if (backend) return backend;
  if (backendError) throw backendError;
  throw new Error("weather unavailable");
}

type Unit = "C" | "F";

function uvScaleLabel(uv: number | null | undefined, t: (k: string) => string): string | null {
  if (uv == null) return null;
  if (uv < 3) return t("wxUvLow");
  if (uv < 6) return t("wxUvModerate");
  if (uv < 8) return t("wxUvHigh");
  if (uv < 11) return t("wxUvVeryHigh");
  return t("wxUvExtreme");
}

/** One hourly slot cell: hour + condition icon + temperature. */
function HourCell({
  time,
  glyph,
  temp,
  locale,
}: {
  time: string;
  glyph: string;
  temp: string;
  locale: string;
}) {
  const dt = new Date(time);
  const hour = Number.isNaN(dt.getTime())
    ? time.slice(11, 13)
    : dt.toLocaleTimeString(locale, { hour: "numeric", timeZone: "Asia/Dhaka" });
  return (
    <div className="flex w-16 shrink-0 flex-col items-center gap-1 py-1 text-center">
      <span className="text-xs font-bold text-muted dark:text-nightmuted">{hour}</span>
      <span className="text-lg leading-none" aria-hidden>
        {glyph}
      </span>
      <span className="text-[13px] font-extrabold text-forest dark:text-paper">{temp}</span>
    </div>
  );
}

/** 24h temperature curve: plain SVG polyline + gradient fill, aligned to
 *  the 64px hour columns above it (same widths, so every dot sits under
 *  its hour cell). Sunrise/sunset markers are vertical lines with a small
 *  icon at the top. */
function HourlyChart({
  hours,
  toTemp,
  sunEvents,
}: {
  hours: NonNullable<WeatherResponse["hourly"]>;
  toTemp: (c: number | null | undefined) => string;
  sunEvents: Array<{ time: string; kind: "sunrise" | "sunset"; label: string }>;
}) {
  const W = hours.length * 64;
  const H = 120;
  const temps = hours.map((h) => (h.temperature_c == null ? null : h.temperature_c));
  const nums = temps.filter((v): v is number => v != null);
  if (nums.length === 0) return null;
  const lo = Math.min(...nums) - 2;
  const hi = Math.max(...nums) + 2;
  const x = (i: number) => i * 64 + 32;
  const y = (v: number | null) =>
    v == null ? H / 2 : H - 14 - ((v - lo) / (hi - lo || 1)) * (H - 28);
  const pts = temps.map((v, i) => `${x(i)},${y(v)}`);
  const line = pts.join(" ");
  const area = `0,${H} ${pts.join(" ")} ${W},${H}`;
  const startMs = new Date(hours[0].time).getTime();
  const markers = sunEvents
    .map((e) => {
      const ms = new Date(e.time).getTime() - startMs;
      if (Number.isNaN(ms) || ms < 0 || ms > 24 * 3600000) return null;
      return { ...e, left: (ms / 3600000) * 64 };
    })
    .filter((e): e is NonNullable<typeof e> => e !== null);
  return (
    <div className="relative" style={{ width: W }}>
      <svg width={W} height={H} className="block" role="img" aria-label="hourly temperature curve">
        <defs>
          <linearGradient id="hourlyTempFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f48721" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#f48721" stopOpacity="0.04" />
          </linearGradient>
        </defs>
        <polygon points={area} fill="url(#hourlyTempFill)" />
        <polyline
          points={line}
          fill="none"
          stroke="#f48721"
          strokeWidth="2.5"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {temps.map((v, i) =>
          v == null ? null : (
            <circle key={i} cx={x(i)} cy={y(v)} r="3.5" fill="#fff" stroke="#f48721" strokeWidth="2" />
          )
        )}
      </svg>
      {markers.map((m, i) => (
        <div key={i} className="pointer-events-none absolute top-0 bottom-0" style={{ left: m.left }}>
          <div className="h-full w-px bg-amber-500/70" />
          <span className="absolute -top-1 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white p-1 text-amber-600 shadow-sm dark:bg-nightcard">
            {m.kind === "sunrise" ? <Sunrise className="h-3.5 w-3.5" /> : <Sunset className="h-3.5 w-3.5" />}
          </span>
        </div>
      ))}
      <span className="sr-only">{markers.map((m) => m.label).join(" · ")}</span>
    </div>
  );
}

export function WeatherPage() {
  const { t, fmtNum, fmtDateTime, lang, locale } = useLang();
  const [hub, setHub] = useState("dhaka");
  const [unit, setUnit] = useState<Unit>("C");
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [tab, setTab] = useState("overview");

  const hubsQ = useQuery({ queryKey: ["forecast-hubs"], queryFn: forecastApi.hubs, retry: false });
  const hubs = hubsQ.data?.hubs || FALLBACK_HUBS;

  // Per-division current weather for the pill row: the selected hub's
  // query shares its cache key (["weather", hub]) with wxQ below, so
  // the pills cost no extra request for the division on screen.
  const pillQs = useQueries({
    queries: hubs.map((h) => ({
      queryKey: ["weather", h.id],
      queryFn: () => fetchHubWeather(h.id, hubs),
      retry: false,
      staleTime: 10 * 60 * 1000,
    })),
  });

  const wxQ = useQuery({
    queryKey: ["weather", hub],
    queryFn: () => fetchHubWeather(hub, hubs),
    retry: false,
    staleTime: 10 * 60 * 1000,
  });

  const wx = wxQ.data;
  const pastUnavailable = (wx?.notes || []).includes("past_unavailable");

  // °C/°F conversion for every displayed temperature on this page.
  const toUnit = (c: number | null | undefined): number | null =>
    c == null ? null : unit === "F" ? (c * 9) / 5 + 32 : c;
  const fmtTemp = (c: number | null | undefined, digits = 0): string => {
    const v = toUnit(c);
    return v == null ? "—" : `${fmtNum(v, digits)}°`;
  };
  const fmtTime = (iso: string | null | undefined): string => {
    if (!iso) return "—";
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return "—";
    return dt.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit", timeZone: "Asia/Dhaka" });
  };
  const fmtWeekday = (dateStr: string): string => {
    const dt = new Date(`${dateStr}T12:00:00Z`);
    if (Number.isNaN(dt.getTime())) return dateStr;
    return dt.toLocaleDateString(locale, { weekday: "short", timeZone: "Asia/Dhaka" });
  };
  const fmtDayShort = (dateStr: string): string => {
    const dt = new Date(`${dateStr}T12:00:00Z`);
    if (Number.isNaN(dt.getTime())) return dateStr;
    return dt.toLocaleDateString(locale, { day: "numeric", month: "short", timeZone: "Asia/Dhaka" });
  };

  const pillItems: DivisionPillItem[] = hubs.map((h, i) => {
    const d = pillQs[i]?.data;
    const cur = d?.available ? d.current : null;
    return {
      id: h.id,
      label: hubLabel(t, h.id, h.name),
      glyph: cur ? conditionGlyph(cur.condition, cur.time) : undefined,
      temp: cur?.temperature_c != null ? fmtTemp(cur.temperature_c) : undefined,
      home: h.id === "dhaka",
      tone: cur ? conditionPillClass(cur.condition) : undefined,
    };
  });

  const today = wx?.forecast?.[0];
  const yesterday = wx?.past?.[wx.past.length - 1];
  const sevenDays: Array<{ day: WeatherDay; kind: "yesterday" | "today" | "coming" }> = [];
  if (yesterday) sevenDays.push({ day: yesterday, kind: "yesterday" });
  if (today) sevenDays.push({ day: today, kind: "today" });
  (wx?.forecast || []).slice(1, 6).forEach((d) => sevenDays.push({ day: d, kind: "coming" }));

  const hours = wx?.hourly || [];
  // Sunrise/sunset events inside the 24h window (today + tomorrow rows).
  const sunEvents = (wx?.forecast || [])
    .slice(0, 2)
    .flatMap((d) => [
      d.sunrise ? { time: d.sunrise, kind: "sunrise" as const, label: `${t("wxSunrise")} ${fmtTime(d.sunrise)}` } : null,
      d.sunset ? { time: d.sunset, kind: "sunset" as const, label: `${t("wxSunset")} ${fmtTime(d.sunset)}` } : null,
    ])
    .filter((e): e is NonNullable<typeof e> => e !== null);
  // Strip shows the NEXT sunrise/sunset still ahead (falling back to
  // today's) — picking the first event unconditionally showed today's
  // already-passed sunset next to tomorrow's marker time (5:11 vs
  // 5:12, SQA 9 Dec). One event object feeds both label and strip.
  const nowMs = Date.now();
  const nextSunrise =
    sunEvents.find((e) => e.kind === "sunrise" && new Date(e.time).getTime() > nowMs) ??
    sunEvents.find((e) => e.kind === "sunrise");
  const nextSunset =
    sunEvents.find((e) => e.kind === "sunset" && new Date(e.time).getTime() > nowMs) ??
    sunEvents.find((e) => e.kind === "sunset");
  // Moon phase for today — deterministic astronomy (utils/weather), so
  // it is the real phase for this date, never a placeholder.
  const moon = moonPhase(new Date());
  const cur = wx?.current;

  const tabs = [
    { id: "overview", label: t("wxTabOverview") },
    { id: "precipitation", label: t("wxPrecipitation") },
    { id: "wind", label: t("wxWind") },
    { id: "air", label: t("wxTabAirQuality") },
    { id: "humidity", label: t("wxHumidity") },
    { id: "pressure", label: t("wxTabPressure") },
    { id: "uv", label: t("wxTabUV") },
    { id: "visibility", label: t("wxTabVisibility") },
  ];

  return (
    <div className="space-y-8">
      <PageHeader title={t("weatherTitle")} sub={t("weatherSub")} />

      {/* Division selector (v7.28): one-line scrollable pill row — name +
          condition icon + real temp per division, Dhaka default with the
          home icon, < > arrows + swipe. */}
      <div>
        <p className="mb-2 text-sm font-bold text-forest dark:text-paper">{t("wxDivision")}</p>
        <DivisionPillRow items={pillItems} selectedId={hub} onSelect={(id) => setHub(id)} />
      </div>

      {wxQ.isLoading && <Spinner label={t("loading")} />}
      {wxQ.isError && (
        <ErrorState message={apiErrorMessage(wxQ.error, t)} onRetry={() => wxQ.refetch()} />
      )}

      {/* Labelled unavailable state: Open-Meteo unreachable. No weather
          values are shown here — nothing is estimated or filled in. */}
      {wx && !wx.available && (
        <Card className="p-5">
          <h2 className="font-display text-lg font-extrabold text-forest dark:text-paper">{t("weatherUnavailable")}</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted dark:text-nightmuted">{wx.note || t("weatherUnavailableNote")}</p>
          <p className="mt-2 text-xs text-muted dark:text-nightmuted">
            {t("weatherSource")} · {t("lastUpdated")}:{" "}{fmtDateTime(wx.fetched_at)}
          </p>
          <div className="mt-4">
            <Button onClick={() => wxQ.refetch()}>{t("retry")}</Button>
          </div>
        </Card>
      )}

      {wx && wx.available && wx.current && (
        /* MSN-style layout (v7.28): the whole page sits on a light
            blue/lavender slab; the site nav above stays sea green. */
        <div className="space-y-6 rounded-[28px] bg-gradient-to-br from-sky-100 via-indigo-50 to-sky-50 p-4 dark:from-slate-900/70 dark:via-indigo-950/50 dark:to-slate-900/70 sm:p-6">
          {/* Header — big temp + °C/°F toggle, condition, High/Low,
              humidity + "+1 more" expandable details. */}
          <Card className={`p-5 sm:p-6 ${conditionCardClass(wx.current.condition)}`}>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <span className="text-5xl leading-none" aria-hidden>
                  {conditionGlyph(wx.current.condition, wx.current.time)}
                </span>
                <div>
                  <p className="flex items-start gap-2">
                    <span className={`font-display text-6xl font-extrabold leading-none ${tempColorClass(wx.current.temperature_c)}`}>
                      {fmtTemp(wx.current.temperature_c)}
                    </span>
                    <span className="mt-1 text-lg font-extrabold text-muted dark:text-nightmuted">
                      {unit === "C" ? "°C" : "°F"}
                    </span>
                  </p>
                  <p className="mt-2 text-base font-bold text-forest dark:text-paper">
                    {t(conditionLabelKey(wx.current.condition))}
                    <span className="font-semibold text-muted dark:text-nightmuted">
                      {" — "}
                      {hubLabel(t, hub, wx.hub_name)}
                    </span>
                  </p>
                </div>
              </div>
              {/* °C/°F toggle: a real conversion of every temperature on
                  the page (header, High/Low, cards, hourly chart). */}
              <div
                className="flex overflow-hidden rounded-full border border-line bg-white dark:border-nightline dark:bg-nightcard"
                role="group"
                aria-label="temperature unit"
              >
                {(["C", "F"] as const).map((u) => (
                  <button
                    key={u}
                    type="button"
                    onClick={() => setUnit(u)}
                    aria-pressed={unit === u}
                    className={`px-3.5 py-2 text-sm font-extrabold transition ${
                      unit === u ? "bg-ghorange text-white" : "text-muted hover:text-ink dark:text-nightmuted"
                    }`}
                  >
                    °{u}
                  </button>
                ))}
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm font-bold text-forest dark:text-paper">
              <span>
                {t("wxTempMax")}: {fmtTemp(today?.temp_max_c)} · {t("wxTempMin")}: {fmtTemp(today?.temp_min_c)}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Droplets className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                {t("wxHumidity")}: {cur?.humidity_pct != null ? `${fmtNum(cur.humidity_pct, 0)}%` : "—"}
              </span>
              <button
                type="button"
                onClick={() => setDetailsOpen((v) => !v)}
                aria-expanded={detailsOpen}
                className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-3 py-1.5 text-[13px] font-extrabold text-ghorange transition hover:border-ghorange dark:border-nightline dark:bg-nightcard"
              >
                {detailsOpen ? t("wxShowLess") : t("wxOneMore")}
              </button>
            </div>
            {detailsOpen && (
              <div className="mt-4 grid grid-cols-2 gap-2.5 text-[13px] sm:grid-cols-3">
                <div className="rounded-2xl bg-white/70 px-3.5 py-3 dark:bg-white/10">
                  <span className="flex items-center gap-1 font-bold text-muted dark:text-nightmuted">
                    <Wind className="h-3.5 w-3.5" /> {t("wxWind")}
                  </span>
                  <b className="mt-1 block text-base font-extrabold text-forest dark:text-paper">
                    {cur?.wind_speed_kmh != null ? `${fmtNum(cur.wind_speed_kmh, 1)} km/h` : "—"}
                    {cur?.wind_direction_deg != null ? ` · ${fmtNum(cur.wind_direction_deg, 0)}°` : ""}
                  </b>
                </div>
                <div className="rounded-2xl bg-white/70 px-3.5 py-3 dark:bg-white/10">
                  <span className="flex items-center gap-1 font-bold text-muted dark:text-nightmuted">
                    <Gauge className="h-3.5 w-3.5" /> {t("wxTabPressure")}
                  </span>
                  <b className="mt-1 block text-base font-extrabold text-forest dark:text-paper">
                    {cur?.pressure_hpa != null ? `${fmtNum(cur.pressure_hpa, 0)} hPa` : "—"}
                  </b>
                </div>
                <div className="rounded-2xl bg-white/70 px-3.5 py-3 dark:bg-white/10">
                  <span className="flex items-center gap-1 font-bold text-muted dark:text-nightmuted">
                    <Sun className="h-3.5 w-3.5" /> {t("wxTabUV")}
                  </span>
                  <b className="mt-1 block text-base font-extrabold text-forest dark:text-paper">
                    {today?.uv_index_max != null
                      ? `${fmtNum(today.uv_index_max, 1)} · ${uvScaleLabel(today.uv_index_max, t) ?? ""}`
                      : "—"}
                  </b>
                </div>
                <div className="rounded-2xl bg-white/70 px-3.5 py-3 dark:bg-white/10">
                  <span className="flex items-center gap-1 font-bold text-muted dark:text-nightmuted">
                    <Eye className="h-3.5 w-3.5" /> {t("wxTabVisibility")}
                  </span>
                  <b className="mt-1 block text-base font-extrabold text-forest dark:text-paper">
                    {cur?.visibility_m != null
                      ? `${fmtNum(cur.visibility_m / 1000, 1)} ${lang === "bn" ? "কিমি" : "km"}`
                      : "—"}
                  </b>
                </div>
                <div className="rounded-2xl bg-white/70 px-3.5 py-3 dark:bg-white/10">
                  <span className="flex items-center gap-1 font-bold text-muted dark:text-nightmuted">
                    <Umbrella className="h-3.5 w-3.5" /> {t("wxPrecipitation")}
                  </span>
                  <b className="mt-1 block text-base font-extrabold text-forest dark:text-paper">
                    {cur?.precipitation_mm != null ? `${fmtNum(cur.precipitation_mm, 1)} mm` : "—"}
                  </b>
                </div>
                <div className="rounded-2xl bg-white/70 px-3.5 py-3 dark:bg-white/10">
                  <span className="flex items-center gap-1 font-bold text-muted dark:text-nightmuted">
                    <CloudSun className="h-3.5 w-3.5" /> {t("wxObservedAt")}
                  </span>
                  <b className="mt-1 block text-base font-extrabold text-forest dark:text-paper">
                    {cur?.time ? fmtDateTime(cur.time) : "—"}
                  </b>
                </div>
              </div>
            )}
          </Card>

          {/* Detail tabs — every value is real Open-Meteo data; a value
              the API does not carry shows its unavailable state, never
              an invented number. Air quality is not in the Open-Meteo
              weather response at all, so that tab is honest about it. */}
          <div>
            <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label={t("weatherCurrent")}>
              {tabs.map((tb) => (
                <button
                  key={tb.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === tb.id}
                  onClick={() => setTab(tb.id)}
                  className={`shrink-0 whitespace-nowrap rounded-full px-4 py-2 text-sm font-bold transition ${
                    tab === tb.id
                      ? "bg-ghorange text-white shadow-lift"
                      : "border border-line bg-white text-ink hover:border-ghorange dark:border-nightline dark:bg-nightcard dark:text-paper"
                  }`}
                >
                  {tb.label}
                </button>
              ))}
            </div>
            <Card className="mt-3 p-5">
              {tab === "overview" && (
                <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                  <p><span className="block font-bold text-muted dark:text-nightmuted">{t("weatherCurrent")}</span><b className="text-base text-forest dark:text-paper">{t(conditionLabelKey(cur?.condition))}</b></p>
                  <p><span className="block font-bold text-muted dark:text-nightmuted">{t("wxTempMax")} / {t("wxTempMin")}</span><b className="text-base text-forest dark:text-paper">{fmtTemp(today?.temp_max_c)} / {fmtTemp(today?.temp_min_c)}</b></p>
                  <p><span className="block font-bold text-muted dark:text-nightmuted">{t("wxHumidity")}</span><b className="text-base text-forest dark:text-paper">{cur?.humidity_pct != null ? `${fmtNum(cur.humidity_pct, 0)}%` : "—"}</b></p>
                  <p><span className="block font-bold text-muted dark:text-nightmuted">{t("wxWind")}</span><b className="text-base text-forest dark:text-paper">{cur?.wind_speed_kmh != null ? `${fmtNum(cur.wind_speed_kmh, 1)} km/h` : "—"}</b></p>
                </div>
              )}
              {tab === "precipitation" && (
                <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
                  <p><span className="block font-bold text-muted dark:text-nightmuted">{t("wxPrecipitation")} ({t("weatherToday")})</span><b className="text-base text-forest dark:text-paper">{today?.rain_mm != null ? `${fmtNum(today.rain_mm, 1)} mm` : "—"}</b></p>
                  <p><span className="block font-bold text-muted dark:text-nightmuted">{t("wxPrecipitation")} ({t("wxObservedAt")})</span><b className="text-base text-forest dark:text-paper">{cur?.precipitation_mm != null ? `${fmtNum(cur.precipitation_mm, 1)} mm` : "—"}</b></p>
                  <p><span className="block font-bold text-muted dark:text-nightmuted">{t("wxRainChance")}</span><b className="text-base text-forest dark:text-paper">{today?.rain_probability_pct != null ? `${fmtNum(today.rain_probability_pct, 0)}%` : "—"}</b></p>
                </div>
              )}
              {tab === "wind" && (
                <div className="flex flex-wrap items-center gap-4 text-sm">
                  <p><span className="block font-bold text-muted dark:text-nightmuted">{t("wxWind")}</span><b className="text-base text-forest dark:text-paper">{cur?.wind_speed_kmh != null ? `${fmtNum(cur.wind_speed_kmh, 1)} km/h` : "—"}</b></p>
                  <p className="flex items-center gap-2">
                    <Navigation
                      className="h-6 w-6 text-ghorange"
                      style={{ transform: `rotate(${cur?.wind_direction_deg ?? 0}deg)` }}
                      aria-hidden
                    />
                    <span>
                      <span className="block font-bold text-muted dark:text-nightmuted">{t("wxWindDirection")}</span>
                      <b className="text-base text-forest dark:text-paper">
                        {cur?.wind_direction_deg != null ? `${fmtNum(cur.wind_direction_deg, 0)}°` : t("wxValueUnavailable")}
                      </b>
                    </span>
                  </p>
                </div>
              )}
              {tab === "air" && (
                <p className="text-sm leading-relaxed text-muted dark:text-nightmuted">{t("wxAirQualityUnavailable")}</p>
              )}
              {tab === "humidity" && (
                <p className="text-sm">
                  <span className="block font-bold text-muted dark:text-nightmuted">{t("wxHumidity")}</span>
                  <b className="text-base text-forest dark:text-paper">
                    {cur?.humidity_pct != null ? `${fmtNum(cur.humidity_pct, 0)}%` : t("wxValueUnavailable")}
                  </b>
                </p>
              )}
              {tab === "pressure" && (
                <p className="text-sm">
                  <span className="block font-bold text-muted dark:text-nightmuted">{t("wxTabPressure")}</span>
                  <b className="text-base text-forest dark:text-paper">
                    {cur?.pressure_hpa != null ? `${fmtNum(cur.pressure_hpa, 0)} hPa` : t("wxValueUnavailable")}
                  </b>
                </p>
              )}
              {tab === "uv" && (
                <p className="text-sm">
                  <span className="block font-bold text-muted dark:text-nightmuted">{t("wxTabUV")} ({t("weatherToday")})</span>
                  <b className="text-base text-forest dark:text-paper">
                    {today?.uv_index_max != null
                      ? `${fmtNum(today.uv_index_max, 1)} · ${uvScaleLabel(today.uv_index_max, t) ?? ""}`
                      : t("wxValueUnavailable")}
                  </b>
                </p>
              )}
              {tab === "visibility" && (
                <p className="text-sm">
                  <span className="block font-bold text-muted dark:text-nightmuted">{t("wxTabVisibility")}</span>
                  <b className="text-base text-forest dark:text-paper">
                    {cur?.visibility_m != null
                      ? `${fmtNum(cur.visibility_m / 1000, 1)} ${lang === "bn" ? "কিমি" : "km"}`
                      : t("wxValueUnavailable")}
                  </b>
                </p>
              )}
            </Card>
          </div>

          {/* 7-day forecast — Yesterday, Today (highlighted, taller),
              then the coming days. Each card: weekday, date, condition
              icon, high/low. Past beyond yesterday is not shown here. */}
          <div>
            <h2 className="font-display text-lg font-extrabold text-forest dark:text-paper">{t("wxSevenDay")}</h2>
            <div className="no-scrollbar mt-3 flex gap-3 overflow-x-auto pb-1">
              {sevenDays.map(({ day, kind }) => {
                const isToday = kind === "today";
                return (
                  <div
                    key={day.date}
                    className={`w-[118px] shrink-0 snap-start rounded-3xl border p-3 text-center shadow-card dark:shadow-none ${
                      isToday
                        ? "border-ghorange bg-ghorange/10 py-5 ring-2 ring-ghorange/60 dark:bg-ghorange/20"
                        : "border-line bg-white dark:border-nightline dark:bg-nightcard"
                    }`}
                  >
                    <p className={`text-[13px] font-extrabold ${isToday ? "text-ghorange" : "text-forest dark:text-paper"}`}>
                      {kind === "yesterday" ? t("wxYesterday") : kind === "today" ? t("weatherToday") : fmtWeekday(day.date)}
                    </p>
                    <p className="mt-0.5 text-xs font-bold text-muted dark:text-nightmuted">{fmtDayShort(day.date)}</p>
                    <p className="mt-2 text-2xl leading-none" aria-hidden>
                      {conditionGlyph(day.condition)}
                    </p>
                    <p className="mt-2 text-sm font-extrabold text-forest dark:text-paper">
                      {fmtTemp(day.temp_max_c)}
                      <span className="font-bold text-muted dark:text-nightmuted"> / {fmtTemp(day.temp_min_c)}</span>
                    </p>
                    {day.rain_probability_pct != null && kind !== "yesterday" && (
                      <p className="mt-1 text-xs font-bold text-sky-700 dark:text-sky-400">
                        {t("wxRain")} {fmtNum(day.rain_probability_pct, 0)}%
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
            {pastUnavailable && (
              <p className="mt-2 text-[13px] text-muted dark:text-nightmuted">{t("wxPastUnavailable")}</p>
            )}
          </div>

          {/* Hourly — temperature curve with gradient fill, hourly icons
              + temps above it, sunrise/sunset markers, precipitation %
              bars below. Moon phase is computed from the date. */}
          <Card className="p-5">
            <h2 className="font-display text-lg font-extrabold text-forest dark:text-paper">{t("wxHourlyTitle")}</h2>
            {hours.length === 0 ? (
              <div className="mt-3">
                <EmptyState title={t("wxHourlyUnavailable")} />
              </div>
            ) : (
              <div className="no-scrollbar mt-3 overflow-x-auto pb-1">
                <div style={{ width: hours.length * 64 }} className="min-w-full">
                  <div className="flex">
                    {hours.map((h) => (
                      <HourCell
                        key={h.time}
                        time={h.time}
                        glyph={conditionGlyph(h.condition, h.time)}
                        temp={fmtTemp(h.temperature_c)}
                        locale={locale}
                      />
                    ))}
                  </div>
                  <HourlyChart hours={hours} toTemp={fmtTemp} sunEvents={sunEvents} />
                  {/* Precipitation % bars, one per hour. */}
                  <div className="mt-1 flex" aria-label={t("wxRainChance")}>
                    {hours.map((h) => {
                      const p = h.precipitation_probability_pct ?? 0;
                      return (
                        <div key={h.time} className="flex w-16 shrink-0 flex-col items-center justify-end gap-0.5" style={{ height: 44 }}>
                          <span className="text-[10px] font-bold text-sky-700 dark:text-sky-400">
                            {p > 0 ? `${fmtNum(p, 0)}%` : ""}
                          </span>
                          <span
                            className="w-5 rounded-t bg-sky-500/70"
                            style={{ height: Math.max(0, Math.min(24, (p / 100) * 24)) }}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
            {/* Sun & moon strip — next sunrise/sunset in the window +
                today's moon phase (computed, never invented). */}
            <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-line pt-4 text-sm font-bold text-forest dark:text-paper dark:border-nightline">
              <span className="inline-flex items-center gap-1.5">
                <Sunrise className="h-4 w-4 text-amber-600" />
                {t("wxSunrise")}: {nextSunrise ? fmtTime(nextSunrise.time) : "—"}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Sunset className="h-4 w-4 text-orange-600" />
                {t("wxSunset")}: {nextSunset ? fmtTime(nextSunset.time) : "—"}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Moon className="h-4 w-4 text-indigo-500" aria-hidden />
                <span aria-hidden>{moon.glyph}</span>
                {t("wxMoonPhase")}: {t(moon.labelKey)} · {fmtNum(moon.illuminationPct, 0)}%
              </span>
            </div>
          </Card>

          {/* Source + fetch time on every view: no value is shown without
              its provenance. */}
          <p className="text-xs text-muted dark:text-nightmuted" lang={lang === "bn" ? "en" : undefined}>
            {t("weatherSource")} · {t("lastUpdated")}:{" "}{fmtDateTime(wx.fetched_at)}
            {wx.direct ? ` · ${t("wxDirect")}` : ""}
          </p>
        </div>
      )}
    </div>
  );
}
