import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { LanguageProvider } from "../i18n/LanguageContext";
import { ProductStatusBadge, productStatusLabel, productStatusTone } from "./ProductStatus";
import { dictionaries } from "../i18n/LanguageContext";

// v7.31 (Maruf, 8 Dec): every product status renders as a Bangla
// label — a buyer, farmer or admin must never see a raw English code
// like "pending" or "restricted" in the UI.
describe("productStatusLabel / productStatusTone", () => {
  it("labels every status in Bangla", () => {
    const t = (k: string) => dictionaries.bn[k as keyof typeof dictionaries.bn] ?? k;
    expect(productStatusLabel("available", t)).toBe("লাইভ");
    expect(productStatusLabel("pending", t)).toBe("অপেক্ষমাণ");
    expect(productStatusLabel("rejected", t)).toBe("প্রত্যাখ্যাত");
    expect(productStatusLabel("hidden", t)).toBe("লুকানো");
    expect(productStatusLabel("restricted", t)).toBe("সীমিত");
    expect(productStatusLabel("removed", t)).toBe("সরানো হয়েছে");
  });

  it("falls back to live for unknown statuses", () => {
    const t = (k: string) => dictionaries.bn[k as keyof typeof dictionaries.bn] ?? k;
    expect(productStatusLabel("available", t)).toBe("লাইভ");
    expect(productStatusLabel("weird-status", t)).toBe("লাইভ");
  });

  it("tones: live green, pending amber, rejected red, restricted marigold", () => {
    expect(productStatusTone("available")).toBe("green");
    expect(productStatusTone("pending")).toBe("amber");
    expect(productStatusTone("rejected")).toBe("red");
    expect(productStatusTone("hidden")).toBe("gray");
    expect(productStatusTone("restricted")).toBe("marigold");
    expect(productStatusTone("removed")).toBe("gray");
  });
});

describe("ProductStatusBadge", () => {
  it("renders the Bangla label for a pending post", () => {
    render(
      <LanguageProvider>
        <ProductStatusBadge status="pending" />
      </LanguageProvider>,
    );
    expect(screen.getByText("অপেক্ষমাণ")).toBeInTheDocument();
  });

  it("renders the Bangla label for a rejected post", () => {
    render(
      <LanguageProvider>
        <ProductStatusBadge status="rejected" />
      </LanguageProvider>,
    );
    expect(screen.getByText("প্রত্যাখ্যাত")).toBeInTheDocument();
  });
});
