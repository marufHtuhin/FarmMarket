import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { DivisionPillRow, type DivisionPillItem } from "../ui/DivisionPillRow";
import { LanguageProvider } from "../../i18n/LanguageContext";

const ITEMS: DivisionPillItem[] = [
  { id: "dhaka", label: "ঢাকা", glyph: "🌙", temp: "২১°", home: true, tone: "bg-amber-50" },
  { id: "chattogram", label: "চট্টগ্রাম", glyph: "🌧️", temp: "২৪°", tone: "bg-sky-100" },
  { id: "khulna", label: "খুলনা" },
];

function renderRow(onSelect = vi.fn(), selectedId = "dhaka") {
  return render(
    <LanguageProvider>
      <DivisionPillRow items={ITEMS} selectedId={selectedId} onSelect={onSelect} />
    </LanguageProvider>
  );
}

describe("DivisionPillRow (v7.28, arrows mobile-only v7.32)", () => {
  it("renders every division label in one non-wrapping scrollable row", () => {
    const { container } = renderRow();
    expect(screen.getByRole("button", { name: /ঢাকা/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /চট্টগ্রাম/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /খুলনা/ })).toBeInTheDocument();
    const row = container.querySelector(".overflow-x-auto");
    expect(row).not.toBeNull();
    expect(row!.className).toContain("flex-nowrap");
  });

  it("marks the selected pill orange and pressed, others not", () => {
    renderRow();
    const dhaka = screen.getByRole("button", { name: /ঢাকা/ });
    const khulna = screen.getByRole("button", { name: /খুলনা/ });
    expect(dhaka).toHaveAttribute("aria-pressed", "true");
    expect(dhaka.className).toContain("bg-ghorange");
    expect(khulna).toHaveAttribute("aria-pressed", "false");
    expect(khulna.className).not.toContain("bg-ghorange");
  });

  it("shows the glyph + real temp when present, nothing when absent", () => {
    renderRow();
    expect(screen.getByRole("button", { name: /ঢাকা/ }).textContent).toContain("২১°");
    expect(screen.getByRole("button", { name: /ঢাকা/ }).textContent).toContain("🌙");
    // Khulna has no temp/glyph yet (data still loading) — no placeholder.
    expect(screen.getByRole("button", { name: /খুলনা/ }).textContent).toBe("খুলনা");
  });

  it("applies the condition tint to unselected pills only", () => {
    renderRow();
    expect(screen.getByRole("button", { name: /চট্টগ্রাম/ }).className).toContain("bg-sky-100");
    expect(screen.getByRole("button", { name: /ঢাকা/ }).className).not.toContain("bg-amber-50");
  });

  it("clicking a pill calls onSelect with its id", () => {
    const onSelect = vi.fn();
    renderRow(onSelect);
    fireEvent.click(screen.getByRole("button", { name: /চট্টগ্রাম/ }));
    expect(onSelect).toHaveBeenCalledWith("chattogram");
  });

  it("the < > arrows scroll the row", () => {
    // jsdom has no scrollBy — define it so the spy has something to wrap.
    if (!("scrollBy" in window.HTMLElement.prototype)) {
      Object.defineProperty(window.HTMLElement.prototype, "scrollBy", {
        value: () => {},
        configurable: true,
      });
    }
    const spy = vi
      .spyOn(window.HTMLElement.prototype, "scrollBy")
      .mockImplementation(() => {});
    renderRow();
    fireEvent.click(screen.getByRole("button", { name: /ডানে স্ক্রল করুন/ }));
    expect(spy).toHaveBeenCalledWith(expect.objectContaining({ left: 320 }));
    fireEvent.click(screen.getByRole("button", { name: /বামে স্ক্রল করুন/ }));
    expect(spy).toHaveBeenCalledWith(expect.objectContaining({ left: -320 }));
    spy.mockRestore();
  });

  it("scroll arrows are mobile/tablet-only (hidden at lg and up)", () => {
    renderRow();
    const left = screen.getByRole("button", { name: /বামে স্ক্রল করুন/ });
    const right = screen.getByRole("button", { name: /ডানে স্ক্রল করুন/ });
    expect(left.parentElement?.className).toContain("lg:hidden");
    expect(right.parentElement).toBe(left.parentElement);
  });
});
