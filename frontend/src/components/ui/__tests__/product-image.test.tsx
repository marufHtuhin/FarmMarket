import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { ProductImage } from "../ProductImage";

/** v7.7 regression: photos stuck behind their leaf skeleton after SPA
 *  navigation. The <img> was fully downloaded (complete, naturalWidth > 0)
 *  but the component never heard the load event — a cached / localhost-fast
 *  image fires it before React attaches onLoad, or before the [src] reset
 *  effect flushes — so `loaded` stayed false and the photo sat at
 *  opacity-0 forever. The fix reads img.complete in the [src] effect.
 *  jsdom never loads images, so the test fakes an already-complete image
 *  on the prototype: with the fix the photo is visible without ANY load
 *  event firing; without it, it would stay opacity-0. */

const completeDesc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "complete");
const widthDesc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "naturalWidth");

afterEach(() => {
  vi.restoreAllMocks();
  if (completeDesc) Object.defineProperty(HTMLImageElement.prototype, "complete", completeDesc);
  if (widthDesc) Object.defineProperty(HTMLImageElement.prototype, "naturalWidth", widthDesc);
});

function mockComplete(width: number) {
  Object.defineProperty(HTMLImageElement.prototype, "complete", {
    configurable: true,
    get() {
      return true;
    },
  });
  Object.defineProperty(HTMLImageElement.prototype, "naturalWidth", {
    configurable: true,
    get() {
      return width;
    },
  });
}

describe("ProductImage (v7.7)", () => {
  it("shows an already-complete (cached) photo without a load event", () => {
    mockComplete(800);
    render(<ProductImage src="/images/crops/tomato.jpg" alt="Tomato" />);
    const img = screen.getByRole("img", { name: "Tomato" });
    expect(img.tagName).toBe("IMG");
    expect(img).toHaveClass("opacity-100");
  });

  it("shows the leaf fallback when the complete image is broken (0 width)", () => {
    mockComplete(0);
    render(<ProductImage src="/images/crops/tomato.jpg" alt="Tomato" />);
    // Fallback tile, not an <img>: role=img div with the name under the leaf.
    const tile = screen.getByRole("img", { name: "Tomato" });
    expect(tile.tagName).toBe("DIV");
    expect(screen.getByText("Tomato")).toBeInTheDocument();
  });

  it("shows the leaf fallback when there is no src", () => {
    render(<ProductImage src={null} alt="Unknown crop" />);
    expect(screen.getByRole("img", { name: "Unknown crop" }).tagName).toBe("DIV");
  });
});
