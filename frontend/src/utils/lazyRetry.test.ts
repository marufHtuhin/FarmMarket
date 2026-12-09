import { describe, expect, it, vi } from "vitest";
import { retryChunk } from "./lazyRetry";

describe("retryChunk (v7.24 — cold-load chunk failure)", () => {
  it("resolves on the first try when the import succeeds", async () => {
    const factory = vi.fn().mockResolvedValue({ default: "ok" });
    await expect(retryChunk(factory)).resolves.toEqual({ default: "ok" });
    expect(factory).toHaveBeenCalledTimes(1);
  });

  it("retries once after a transient failure and then resolves", async () => {
    const factory = vi
      .fn()
      .mockRejectedValueOnce(new Error("Failed to fetch dynamically imported module"))
      .mockResolvedValue({ default: "ok" });
    await expect(retryChunk(factory)).resolves.toEqual({ default: "ok" });
    expect(factory).toHaveBeenCalledTimes(2);
  });

  it("rejects after the retry also fails (a real failure still surfaces)", async () => {
    const factory = vi.fn().mockRejectedValue(new Error("chunk missing"));
    await expect(retryChunk(factory)).rejects.toThrow("chunk missing");
    expect(factory).toHaveBeenCalledTimes(2);
  });
});
