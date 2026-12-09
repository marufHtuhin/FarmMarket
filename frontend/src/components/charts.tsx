import {
  Area,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useLang } from "../i18n/LanguageContext";

interface ForecastRow {
  ds: string;
  history?: number | null;
  forecast?: number | null;
  lower?: number | null;
  band?: number | null;
}

/** History (solid leaf line) + forecast (dashed marigold) + 80% confidence band. */
export function ForecastChart({
  history,
  forecast,
  height = 280,
}: {
  history: Array<{ ds: string; y: number }>;
  forecast: Array<{ ds: string; yhat: number; lower: number; upper: number }>;
  height?: number;
}) {
  const { t, fmtNum, fmtDate, locale } = useLang();
  // Defect 3 (SQA, 5 Dec — v7.19): the axis showed ISO "2024-12" month
  // ticks. Short day + short month ("১ ডিসে") matches the weather and
  // price-history axes; the tooltip keeps the full date via fmtDate.
  const shortDate = (v: string) => {
    const dt = new Date(v);
    if (Number.isNaN(dt.getTime())) return v;
    return dt.toLocaleDateString(locale, { day: "numeric", month: "short" });
  };
  const rows: ForecastRow[] = history.map((h) => ({ ds: h.ds, history: h.y }));
  if (history.length && forecast.length) {
    // Bridge point so the forecast line starts at the last history value.
    const last = history[history.length - 1];
    rows.push({ ds: last.ds, history: last.y, forecast: last.y, lower: last.y, band: 0 });
  }
  forecast.forEach((f) => rows.push({ ds: f.ds, forecast: f.yhat, lower: f.lower, band: f.upper - f.lower }));

  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e7e0cc" />
          {/* Month labels: short day + short month ("১ ডিসে"), same as the
              weather / price-history axes (defect 3, SQA 5 Dec). The
              tooltip label is a full Bangla date via fmtDate. */}
          <XAxis dataKey="ds" tick={{ fontSize: 11 }} minTickGap={28} tickFormatter={(v: string) => shortDate(v)} />
          <YAxis tick={{ fontSize: 11 }} width={48} domain={["auto", "auto"]} />
          <Tooltip
            labelFormatter={(label) => fmtDate(String(label))}
            formatter={(value, name) => [
              typeof value === "number" ? `৳${fmtNum(value, 2)}` : value,
              name === "band" ? t("ti_intervalBand") : name,
            ]}
          />
          <Legend />
          <Area
            type="monotone"
            dataKey="lower"
            stackId="band"
            stroke="none"
            fill="transparent"
            name={t("ti_intervalBand")}
            tooltipType="none"
            legendType="none"
          />
          <Area
            type="monotone"
            dataKey="band"
            stackId="band"
            stroke="none"
            fill="rgba(242,163,60,0.25)"
            name={t("ti_intervalBand")}
          />
          <Line
            type="monotone"
            dataKey="history"
            stroke="#1E7A4C"
            strokeWidth={2}
            dot={false}
            name={t("ti_history")}
            connectNulls
          />
          <Line
            type="monotone"
            dataKey="forecast"
            stroke="#F2A33C"
            strokeWidth={2.5}
            strokeDasharray="6 4"
            dot={{ r: 2 }}
            name={t("ti_forecast")}
            connectNulls
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export function PriceHistoryChart({
  data,
  height = 260,
}: {
  data: Array<{ date: string; price: number }>;
  height?: number;
}) {
  const { t, fmtNum, fmtDate, locale } = useLang();
  // Defect 5 (SQA, 5 Dec): the full numeric date ("৪/১২/২০২৬") is too
  // wide for the tick spacing, so axis labels were truncated. Short
  // day + short month ("৪ ডিসে") fits; the tooltip keeps the full date.
  const shortDate = (v: string) => {
    const dt = new Date(v);
    if (Number.isNaN(dt.getTime())) return v;
    return dt.toLocaleDateString(locale, { day: "numeric", month: "short" });
  };
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e7e0cc" />
          {/* N6 (SQA, 4 Dec): raw ISO dates rendered in Latin digits — the
              axis ticks and the tooltip label both go through fmtDate so
              the Bangla UI shows Bangla digits. */}
          <XAxis dataKey="date" tick={{ fontSize: 11 }} minTickGap={28} tickMargin={6} tickFormatter={(v: string) => shortDate(v)} />
          <YAxis tick={{ fontSize: 11 }} width={48} domain={["auto", "auto"]} />
          <Tooltip labelFormatter={(label) => fmtDate(String(label))} formatter={(value) => [typeof value === "number" ? `৳${fmtNum(value, 2)}` : value, t("price")]} />
          <Line type="monotone" dataKey="price" stroke="#1E7A4C" strokeWidth={2} dot={{ r: 3 }} name={t("price")} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

interface WeatherDayRow {
  date: string;
  temp_max_c: number | null;
  temp_min_c: number | null;
}

/**
 * Past 7 days (solid leaf lines) + forecast incl. today (dashed marigold
 * lines) for daily max/min temperature, with a vertical marker on today.
 * Missing values render as gaps (connectNulls is off) — never interpolated.
 */
export function WeatherChart({
  past,
  forecast,
  height = 280,
}: {
  past: WeatherDayRow[];
  forecast: WeatherDayRow[];
  height?: number;
}) {
  const { t, fmtDate, locale } = useLang();
  const today = forecast[0]?.date;
  // Defect 5 (SQA, 5 Dec): the full numeric date ("৪/১২/২০২৬") is too
  // wide for the tick spacing, so axis labels were truncated. Short
  // day + short month ("৪ ডিসে") fits; the tooltip keeps the full date.
  const shortDate = (v: string) => {
    const dt = new Date(v);
    if (Number.isNaN(dt.getTime())) return v;
    return dt.toLocaleDateString(locale, { day: "numeric", month: "short" });
  };
  const rows = [
    ...past.map((d) => ({ date: d.date, pastMax: d.temp_max_c, pastMin: d.temp_min_c })),
    ...forecast.map((d) => ({ date: d.date, fcMax: d.temp_max_c, fcMin: d.temp_min_c })),
  ];
  const pastLabel = t("weatherPast");
  const fcLabel = t("weatherForecast");
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e7e0cc" />
          {/* N6 (SQA, 4 Dec): raw ISO dates rendered in Latin digits — the
              axis ticks and the tooltip label both go through fmtDate. */}
          <XAxis dataKey="date" tick={{ fontSize: 11 }} minTickGap={28} tickMargin={6} tickFormatter={(v: string) => shortDate(v)} />
          <YAxis tick={{ fontSize: 11 }} width={44} domain={["auto", "auto"]} unit="°C" />
          <Tooltip
            labelFormatter={(label) => fmtDate(String(label))}
            formatter={(value, name) => [
              typeof value === "number" ? `${value.toFixed(1)}°C` : value,
              name,
            ]}
          />
          <Legend />
          {today && (
            <ReferenceLine x={today} stroke="#80632d" strokeDasharray="3 3" label={{ value: t("weatherToday"), fontSize: 11, fill: "#80632d" }} />
          )}
          {/* D5 (SQA, 4 Dec): no mount animation. Recharts draws each
              line left-to-right over ~1.5s, so a screenshot taken just
              after load showed only the first two points of each series
              (11-27–11-28 and 12-04–12-05) while the tables already
              listed every day. With animation off the chart is complete
              on first paint. Missing values still render as gaps —
              never interpolated. */}
          <Line isAnimationActive={false}
            type="monotone"
            dataKey="pastMax"
            stroke="#1E7A4C"
            strokeWidth={2}
            dot={{ r: 2 }}
            name={`${pastLabel} · ${t("wxTempMax")}`}
          />
          <Line isAnimationActive={false}
            type="monotone"
            dataKey="pastMin"
            stroke="#7FB069"
            strokeWidth={2}
            dot={{ r: 2 }}
            name={`${pastLabel} · ${t("wxTempMin")}`}
          />
          <Line isAnimationActive={false}
            type="monotone"
            dataKey="fcMax"
            stroke="#F2A33C"
            strokeWidth={2.5}
            strokeDasharray="6 4"
            dot={{ r: 2 }}
            name={`${fcLabel} · ${t("wxTempMax")}`}
          />
          <Line isAnimationActive={false}
            type="monotone"
            dataKey="fcMin"
            stroke="#E07B39"
            strokeWidth={2}
            strokeDasharray="6 4"
            dot={{ r: 2 }}
            name={`${fcLabel} · ${t("wxTempMin")}`}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
