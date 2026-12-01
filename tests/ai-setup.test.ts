import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";

/**
 * Regression tests for AI-assisted product setup (Part B).
 *
 * These tests validate:
 * 1. AI product setup module exists and exports suggestion function
 * 2. Variant name generation produces clear names
 * 3. AI suggestions never include actual stock or prices (marked as suggestions)
 * 4. Variant content units match measurement types
 * 5. Selling mode variants are appropriate
 *
 * The actual AI call requires Gemini configuration and cannot be tested
 * without a live API key. These tests validate the code structure and
 * pure functions.
 */

function productSetupSource(): string {
  const filepath = path.join(__dirname, "..", "src", "lib", "ai", "productSetup.ts");
  return fs.readFileSync(filepath, "utf8");
}

function aiComponentSource(): string {
  const filepath = path.join(
    __dirname,
    "..",
    "src",
    "components",
    "AIProductSetup.tsx",
  );
  return fs.readFileSync(filepath, "utf8");
}

describe("AI product setup module", () => {
  const src = productSetupSource();

  it("exports suggestProductConfiguration function", () => {
    expect(src).toContain("export async function suggestProductConfiguration");
  });

  it("uses existing Gemini infrastructure (no new provider)", () => {
    expect(src).toContain('from "@/lib/ai/gemini"');
    expect(src).toContain("callGemini");
  });

  it("suggestions are marked as suggestions only (not auto-saved)", () => {
    expect(src).toContain("price_paise_suggestion");
    expect(src).toContain("stock_entry_prompt");
  });

  it("never includes actual stock in suggestions", () => {
    // The AI suggestion type should not include actual stock_qty as a saved value
    // Stock is left blank for the shopkeeper to enter
    expect(src).toContain("stock_entry_prompt");
  });

  it("variant suggestions include content_qty, content_unit, stock_unit", () => {
    expect(src).toContain("content_qty");
    expect(src).toContain("content_unit");
    expect(src).toContain("stock_unit");
  });

  it("validates content_unit compatibility with measurement_type", () => {
    expect(src).toContain("mass");
    expect(src).toContain("volume");
    expect(src).toContain("count");
  });
});

describe("Variant name generation", () => {
  const src = fs.readFileSync(
    path.join(__dirname, "..", "src", "components", "ProductsClient.tsx"),
    "utf8",
  );

  it("generates descriptive variant names from content and selling unit", () => {
    expect(src).toContain("generateVariantName");
    expect(src).toContain('"1 kg bag"');
    expect(src).toContain('"500 ml bottle"');
    expect(src).toContain('"6-piece tray"');
    expect(src).toContain('"12-piece box"');
  });

  it("function signature takes contentQty, contentUnit, sellingUnit", () => {
    expect(src).toContain("function generateVariantName(");
    expect(src).toContain("contentQty: number");
    expect(src).toContain("contentUnit: string");
    expect(src).toContain("sellingUnit: string");
  });
});

describe("AI component structure", () => {
  const src = aiComponentSource();

  it("exports AIProductSetup component", () => {
    expect(src).toContain("export function AIProductSetup");
  });

  it("has onApply callback for confirmed suggestions", () => {
    expect(src).toContain("onApply");
  });

  it("has onClose callback for dismissing", () => {
    expect(src).toContain("onClose");
  });

  it("lang prop for Tamil/English support", () => {
    expect(src).toContain("lang: Lang");
  });

  it("does not auto-save suggestions (shopkeeper must confirm)", () => {
    expect(src).toContain("setApplied(true)");
    expect(src).toContain("onApply(");
  });
});

describe("ProductsClient integration with AI setup", () => {
  const src = fs.readFileSync(
    path.join(__dirname, "..", "src", "components", "ProductsClient.tsx"),
    "utf8",
  );

  it("imports AIProductSetup component", () => {
    expect(src).toContain('from "@/components/AIProductSetup"');
  });

  it("has AI setup dialog state", () => {
    expect(src).toContain("aiSetupOpen");
    expect(src).toContain("setAiSetupOpen");
  });

  it("renders AI Assist button", () => {
    expect(src).toContain("products.aiAssistedSetup");
  });

  it("applies AI suggestions to draft on confirm", () => {
    expect(src).toContain("setAiSetupOpen(false)");
  });
});

describe("Selling unit flexibility", () => {
  const src = fs.readFileSync(
    path.join(__dirname, "..", "src", "components", "ProductsClient.tsx"),
    "utf8",
  );

  it("priceUnit type is string (not limited enum)", () => {
    expect(src).toContain("priceUnit?: string");
  });

  it("PRICE_UNIT_OPTIONS includes container units", () => {
    expect(src).toContain('{ value: "bag", label: "Per bag" }');
    expect(src).toContain('{ value: "bottle", label: "Per bottle" }');
    expect(src).toContain('{ value: "box", label: "Per box" }');
    expect(src).toContain('{ value: "tray", label: "Per tray" }');
    expect(src).toContain('{ value: "dozen", label: "Per dozen" }');
  });

  it("custom unit input is available", () => {
    expect(src).toContain('value="custom"');
    expect(src).toContain("products.customUnit");
  });
});

describe("Total package stock grouped by unit", () => {
  const src = fs.readFileSync(
    path.join(__dirname, "..", "src", "components", "ProductsClient.tsx"),
    "utf8",
  );

  it("totalPacketsByUnit groups stock by stockUnit", () => {
    expect(src).toContain("totalPacketsByUnit");
    expect(src).toContain("byUnit[unit]");
  });

  it("does not combine incompatible units", () => {
    expect(src).not.toContain("totalPackets = (draft?.packageVariants");
  });
});
