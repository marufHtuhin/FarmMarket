import { beforeEach, describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../test/test-utils";
import { useLang } from "./LanguageContext";

function Probe({ value }: { value: string }) {
  const { fmtDateTime } = useLang();
  return <span>{fmtDateTime(value)}</span>;
}

function ProbeLong({ value }: { value: string }) {
  const { fmtDateTimeLong } = useLang();
  return <span>{fmtDateTimeLong(value)}</span>;
}

describe("fmtDateTime", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("Bangla mode has no Latin AM/PM — 24-hour Bangla digits only", () => {
    // Regression: bn-BD toLocaleString rendered "৫:৩৬:৩৮ PM" on the
    // orders page — a lone English leftover in Bangla mode. The hour
    // depends on the runtime timezone, so assert the shape (Bangla
    // digits + colon, no day period) rather than a fixed hour.
    localStorage.setItem("fm_lang", "bn");
    renderWithProviders(<Probe value="2026-12-02T20:36:38+06:00" />);
    const text = screen.getByText(/:/).textContent ?? "";
    expect(text).toMatch(/[০-৯]+:[০-৯]{2}/);
    expect(text).not.toMatch(/AM|PM/);
  });

  it("English mode keeps 12-hour time with PM", () => {
    // 20:36+06:00 is afternoon in both UTC and Asia/Dhaka.
    localStorage.setItem("fm_lang", "en");
    renderWithProviders(<Probe value="2026-12-02T20:36:38+06:00" />);
    expect(screen.getByText(/PM/).textContent).toMatch(/PM/);
  });

  it("renders naive UTC backend timestamps in Asia/Dhaka, not UTC (v7.23 audit logs)", () => {
    // A 00:29 Dhaka admin login was logged as 18:29 (UTC) — the audit
    // page showed the UTC wall-clock as local time because `new Date()`
    // parses a naive "2025-12-05T18:29:00" as local. The stored value is
    // UTC; the display must be Dhaka time.
    localStorage.setItem("fm_lang", "bn");
    renderWithProviders(<ProbeLong value="2025-12-05T18:29:00" />);
    expect(screen.getByText(/৬ ডিসেম্বর, ২০২৫/)).toBeInTheDocument();
    expect(screen.getByText(/০০:২৯/)).toBeInTheDocument();
  });

  it("keeps offset timestamps correct in Dhaka time too", () => {
    // 20:36+06:00 is already Dhaka time — no shift.
    localStorage.setItem("fm_lang", "bn");
    renderWithProviders(<ProbeLong value="2026-12-02T20:36:38+06:00" />);
    expect(screen.getByText(/২০:৩৬/)).toBeInTheDocument();
  });
});
