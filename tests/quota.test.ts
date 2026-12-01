import { afterEach, describe, expect, it } from "vitest";
import { breakerOpen, CAPS, tripBreaker } from "@/lib/ai/quota";

describe("AI quota breaker", () => {
  afterEach(() => {
    // Breakers are module-level and time based; nothing else to reset.
  });

  it("starts closed", () => {
    expect(breakerOpen("gemini")).toBe(false);
    expect(breakerOpen("sarvam")).toBe(false);
  });

  it("opens after a failure and is per provider", () => {
    tripBreaker("sarvam");
    expect(breakerOpen("sarvam")).toBe(true);
    expect(breakerOpen("gemini")).toBe(false);
  });

  it("keeps conservative daily caps", () => {
    expect(CAPS.gemini).toBeGreaterThan(0);
    expect(CAPS.gemini).toBeLessThanOrEqual(500);
    expect(CAPS.sarvam).toBeGreaterThan(0);
    expect(CAPS.sarvam).toBeLessThanOrEqual(500);
  });
});
