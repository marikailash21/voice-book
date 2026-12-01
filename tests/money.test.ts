import { describe, expect, it } from "vitest";
import { formatMoney, formatQty, fromPaise, istRange, toPaise } from "@/lib/money";

describe("money", () => {
  it("converts rupee input to integer paise", () => {
    expect(toPaise("37.50")).toBe(3750);
    expect(toPaise("₹1,234.56")).toBe(123456);
    expect(toPaise(12)).toBe(1200);
    expect(toPaise("")).toBe(0);
    expect(toPaise("abc")).toBe(0);
  });

  it("round-trips without floating point drift", () => {
    for (const value of [0, 1, 99, 1234, 999999]) {
      expect(toPaise(String(fromPaise(value)))).toBe(value);
    }
    expect(toPaise("0.1")).toBe(10);
    expect(toPaise("0.2")).toBe(20);
  });

  it("formats Indian rupees", () => {
    expect(formatMoney(3750)).toContain("37.50");
    expect(formatMoney(0)).toContain("0.00");
    expect(formatMoney(12500000, { compact: true })).toBe("₹1.25L");
  });

  it("formats quantities without trailing zeros", () => {
    expect(formatQty(2)).toBe("2");
    expect(formatQty(2.5)).toBe("2.5");
    expect(formatQty(1.25)).toBe("1.25");
  });

  it("builds IST ranges covering the requested number of days", () => {
    const today = istRange(1);
    const week = istRange(7);
    const ms = 24 * 60 * 60 * 1000;
    expect(Math.round((today.to.getTime() - today.from.getTime()) / ms)).toBe(1);
    expect(Math.round((week.to.getTime() - week.from.getTime()) / ms)).toBe(7);
    // Both ranges end at the same instant (start of tomorrow, IST).
    expect(today.to.toISOString()).toBe(week.to.toISOString());
  });
});
