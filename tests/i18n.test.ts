import { describe, expect, it } from "vitest";
import { normalizeLang, t } from "@/lib/i18n";

describe("i18n", () => {
  it("defaults to Tamil and only accepts English explicitly", () => {
    expect(normalizeLang(undefined)).toBe("ta");
    expect(normalizeLang(null)).toBe("ta");
    expect(normalizeLang("en")).toBe("en");
    expect(normalizeLang("EN")).toBe("ta");
    expect(normalizeLang("fr")).toBe("ta");
  });

  it("has a Tamil translation for every English key", () => {
    const keys = [
      "app.name",
      "app.tagline",
      "nav.dashboard",
      "nav.sales",
      "nav.products",
      "nav.purchases",
      "nav.expenses",
      "nav.account",
      "nav.reports",
      "nav.assistant",
      "nav.settings",
      "sales.confirm",
      "sales.draftNote",
      "dash.profit",
      "products.expiry",
      "account.owed",
      "reports.exportSales",
      "assistant.noAnswer",
      "demo.banner",
      "errors.quota",
    ] as const;

    for (const key of keys) {
      expect(t("ta", key).length).toBeGreaterThan(0);
      expect(t("en", key).length).toBeGreaterThan(0);
    }
  });

  it("keeps product branding consistent", () => {
    expect(t("en", "app.name")).toBe("VoiceBook");
    expect(t("en", "app.tagline")).toBe("Your Business. Your Voice. Your Books.");
  });

  it("never calls sales profit", () => {
    expect(t("en", "common.neverProfit")).toMatch(/not profit/i);
    expect(t("en", "dash.profit")).toMatch(/margin/i);
  });

  it("returns the key when a translation is missing", () => {
    // @ts-expect-error deliberately unknown key
    expect(t("en", "nope.missing")).toBe("nope.missing");
  });
});
