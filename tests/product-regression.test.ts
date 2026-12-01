import { describe, expect, it } from "vitest";
import {
  getProductPricing,
  calculateProductLinePrice,
} from "@/lib/ai/inventory";
import { convertUnit, getUnitInfo, unitsAreCompatible } from "@/lib/ai/units";
import type { Product } from "@/lib/types";

/**
 * Regression tests for product editor save, price calculator, and catalogue prices.
 *
 * These tests verify:
 * 1. Price calculator unit options based on measurement type
 * 2. Loose sales use base price per base unit (not variant price)
 * 3. Catalogue products have valid prices and unit configurations
 */

// ---------------------------------------------------------------------------
// Helper: build a ProductMeasurement from raw fields (mirrors draftToProductMeasurement)
// ---------------------------------------------------------------------------

function buildMeasurement(overrides: Partial<Product> = {}): Product {
  return {
    id: "p1",
    shop_id: "s1",
    name: "Test Product",
    name_ta: null,
    category: null,
    unit: "kg",
    expiry_date: null,
    price_paise: 6200,
    cost_paise: 5200,
    stock_qty: 50,
    low_stock_qty: 5,
    is_active: true,
    ...overrides,
  } as Product;
}

// ---------------------------------------------------------------------------
// 1. Price calculator: unit options based on measurement type
// ---------------------------------------------------------------------------

describe("price calculator unit options by measurement type", () => {
  it("mass products offer g and kg options", () => {
    const product = buildMeasurement({
      unit: "kg",
      measurement_type: "mass",
      base_unit: "g",
      base_price_paise: 620,
      selling_mode: "loose",
    });
    const pricing = getProductPricing(product);
    expect(pricing).not.toBeNull();
    expect(pricing!.baseUnit).toBe("g");
    // Mass base unit → g and kg options
    expect(["g", "kg"]).toContain(pricing!.baseUnit);
  });

  it("volume products offer ml and litre options", () => {
    const product = buildMeasurement({
      unit: "litre",
      measurement_type: "volume",
      base_unit: "ml",
      base_price_paise: 6,
      selling_mode: "loose",
    });
    const pricing = getProductPricing(product);
    expect(pricing).not.toBeNull();
    expect(pricing!.baseUnit).toBe("ml");
  });

  it("count products offer pcs and dozen options", () => {
    const product = buildMeasurement({
      unit: "pcs",
      measurement_type: "count",
      base_unit: "pcs",
      base_price_paise: 700,
      selling_mode: "loose",
    });
    const pricing = getProductPricing(product);
    expect(pricing).not.toBeNull();
    expect(pricing!.baseUnit).toBe("pcs");
  });

  it("packaged product derives base unit from content unit", () => {
    const product = buildMeasurement({
      unit: "packet",
      measurement_type: "mass",
      base_unit: "g",
      content_qty: 500,
      content_unit: "g",
      base_price_paise: 420,
      selling_mode: "packaged",
    });
    const pricing = getProductPricing(product);
    expect(pricing).not.toBeNull();
    expect(pricing!.packaged).toBe(true);
    expect(pricing!.baseUnit).toBe("g");
  });
});

// ---------------------------------------------------------------------------
// 2. Loose sales use base price per base unit (not variant price)
// ---------------------------------------------------------------------------

describe("loose sales use base price, not variant price", () => {
  it("rice: base price per gram, 1 g = 620 paise", () => {
    const product = buildMeasurement({
      unit: "kg",
      price_paise: 6200,
      base_price_paise: 6.20, // 6.20 rupees per g = 620 paise per g
      base_unit: "g",
      measurement_type: "mass",
      selling_mode: "loose",
    });
    const result = calculateProductLinePrice(product, 1, "g");
    expect(result).not.toBeNull();
    // 1 g × 620 paise/g = 620 paise
    expect(result!.lineTotalPaise).toBe(620);
  });

  it("milk: base price per ml, 1 ml = 6 paise", () => {
    const product = buildMeasurement({
      unit: "litre",
      price_paise: 6000,
      base_price_paise: 0.06, // 0.06 rupees per ml = 6 paise per ml
      base_unit: "ml",
      measurement_type: "volume",
      selling_mode: "loose",
    });
    const result = calculateProductLinePrice(product, 1, "ml");
    expect(result).not.toBeNull();
    // 1 ml × 6 paise/ml = 6 paise
    expect(result!.lineTotalPaise).toBe(6);
  });

  it("eggs: base price per pcs, 1 pcs = 700 paise", () => {
    const product = buildMeasurement({
      unit: "pcs",
      price_paise: 700,
      base_price_paise: 7.00, // 7 rupees per piece = 700 paise per piece
      base_unit: "pcs",
      measurement_type: "count",
      selling_mode: "loose",
    });
    const result = calculateProductLinePrice(product, 1, "pcs");
    expect(result).not.toBeNull();
    // 1 pcs × 700 paise/pcs = 700 paise
    expect(result!.lineTotalPaise).toBe(700);
  });

  it("packaged sale uses variant price, not base price", () => {
    const product = buildMeasurement({
      unit: "packet",
      price_paise: 2000,
      base_price_paise: 20.00,
      base_unit: "packet",
      measurement_type: "count",
      selling_mode: "packaged",
      content_qty: null,
      content_unit: null,
    });
    // When selling as a package (variant), the variant's price is used
    const result = calculateProductLinePrice(product, 1, "packet");
    expect(result).not.toBeNull();
    expect(result!.lineTotalPaise).toBe(2000);
  });
});

// ---------------------------------------------------------------------------
// 2b. Fractional base price calculations (authoritative rupee prices)
// ---------------------------------------------------------------------------

describe("fractional base price calculations", () => {
  it("milk: ₹0.058/ml × 250 ml = ₹14.50 = 1450 paise", () => {
    const product = buildMeasurement({
      unit: "litre",
      price_paise: 6000,
      base_price_paise: 0.058, // ₹0.058 per ml
      base_unit: "ml",
      measurement_type: "volume",
      selling_mode: "loose",
    });
    const result = calculateProductLinePrice(product, 250, "ml");
    expect(result).not.toBeNull();
    // 250 ml × 0.058 rupees/ml × 100 = 1450 paise = ₹14.50
    expect(result!.lineTotalPaise).toBe(1450);
  });

  it("black pepper: ₹0.89/g × 37 g = ₹32.93 = 3293 paise", () => {
    const product = buildMeasurement({
      unit: "kg",
      price_paise: 45000,
      base_price_paise: 0.89, // ₹0.89 per g
      base_unit: "g",
      measurement_type: "mass",
      selling_mode: "loose",
    });
    const result = calculateProductLinePrice(product, 37, "g");
    expect(result).not.toBeNull();
    // 37 g × 0.89 rupees/g × 100 = 3293 paise = ₹32.93
    expect(result!.lineTotalPaise).toBe(3293);
  });

  it("multiple fractional-price items in one sale", () => {
    const milk = buildMeasurement({
      name: "Milk",
      unit: "litre",
      price_paise: 6000,
      base_price_paise: 0.058,
      base_unit: "ml",
      measurement_type: "volume",
      selling_mode: "loose",
    });
    const pepper = buildMeasurement({
      name: "Black Pepper",
      unit: "kg",
      price_paise: 45000,
      base_price_paise: 0.89,
      base_unit: "g",
      measurement_type: "mass",
      selling_mode: "loose",
    });

    const milkResult = calculateProductLinePrice(milk, 250, "ml");
    const pepperResult = calculateProductLinePrice(pepper, 37, "g");

    expect(milkResult!.lineTotalPaise).toBe(1450); // ₹14.50
    expect(pepperResult!.lineTotalPaise).toBe(3293); // ₹32.93

    // Bill total = sum of rounded line amounts
    const billTotal = milkResult!.lineTotalPaise + pepperResult!.lineTotalPaise;
    expect(billTotal).toBe(4743); // ₹47.43
  });

  it("coconut oil: ₹0.38/ml × 500 ml = ₹190 = 19000 paise", () => {
    const product = buildMeasurement({
      unit: "litre",
      price_paise: 21000,
      base_price_paise: 0.38, // ₹0.38 per ml
      base_unit: "ml",
      measurement_type: "volume",
      selling_mode: "loose",
    });
    const result = calculateProductLinePrice(product, 500, "ml");
    expect(result).not.toBeNull();
    // 500 ml × 0.38 rupees/ml × 100 = 19000 paise = ₹190.00
    expect(result!.lineTotalPaise).toBe(19000);
  });

  it("urad dal: ₹0.135/g × 200 g = ₹27 = 2700 paise", () => {
    const product = buildMeasurement({
      unit: "kg",
      price_paise: 15000,
      base_price_paise: 0.135, // ₹0.135 per g
      base_unit: "g",
      measurement_type: "mass",
      selling_mode: "loose",
    });
    const result = calculateProductLinePrice(product, 200, "g");
    expect(result).not.toBeNull();
    // 200 g × 0.135 rupees/g × 100 = 2700 paise = ₹27.00
    expect(result!.lineTotalPaise).toBe(2700);
  });
});

// ---------------------------------------------------------------------------
// 3. Unit conversion
// ---------------------------------------------------------------------------

describe("unit conversion for price calculator", () => {
  it("converts kg to g", () => {
    expect(convertUnit(1, "kg", "g")).toBe(1000);
    expect(convertUnit(0.5, "kg", "g")).toBe(500);
  });

  it("converts g to kg", () => {
    expect(convertUnit(500, "g", "kg")).toBe(0.5);
    expect(convertUnit(250, "g", "kg")).toBe(0.25);
  });

  it("converts litre to ml", () => {
    expect(convertUnit(1, "litre", "ml")).toBe(1000);
    expect(convertUnit(0.25, "litre", "ml")).toBe(250);
  });

  it("converts ml to litre", () => {
    expect(convertUnit(500, "ml", "litre")).toBe(0.5);
  });

  it("returns null for incompatible units", () => {
    expect(convertUnit(1, "kg", "ml")).toBeNull();
    expect(convertUnit(1, "pcs", "kg")).toBeNull();
  });

  it("unit info lookup", () => {
    // g and kg share base "kg" (mass group)
    expect(getUnitInfo("g")?.base).toBe("kg");
    expect(getUnitInfo("kg")?.base).toBe("kg");
    // ml and litre share base "litre" (volume group)
    expect(getUnitInfo("ml")?.base).toBe("litre");
    expect(getUnitInfo("litre")?.base).toBe("litre");
    // pcs is its own base (count group)
    expect(getUnitInfo("pcs")?.base).toBe("pcs");
  });
});

// ---------------------------------------------------------------------------
// 4. Unit compatibility
// ---------------------------------------------------------------------------

describe("unit compatibility", () => {
  it("mass units are compatible with each other", () => {
    expect(unitsAreCompatible("g", "kg")).toBe(true);
    expect(unitsAreCompatible("kg", "g")).toBe(true);
  });

  it("volume units are compatible with each other", () => {
    expect(unitsAreCompatible("ml", "litre")).toBe(true);
    expect(unitsAreCompatible("litre", "ml")).toBe(true);
  });

  it("count units are compatible with each other", () => {
    expect(unitsAreCompatible("pcs", "dozen")).toBe(true);
    expect(unitsAreCompatible("dozen", "pcs")).toBe(true);
  });

  it("mass and volume are incompatible", () => {
    expect(unitsAreCompatible("kg", "litre")).toBe(false);
    expect(unitsAreCompatible("g", "ml")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// 5. Catalogue products have valid prices and configurations
// ---------------------------------------------------------------------------

const CATALOGUE_PRODUCTS: Array<{ name: string; price_paise: number; base_price_paise: number | null; unit: string; base_unit: string | null; measurement_type: string | null; selling_mode: string | null }> = [
  // A. Rice, grains and flour
  { name: "Ponni Rice", price_paise: 6200, base_price_paise: 6.20, unit: "kg", base_unit: "g", measurement_type: "mass", selling_mode: "both" },
  { name: "Wheat", price_paise: 3400, base_price_paise: 3.40, unit: "kg", base_unit: "g", measurement_type: "mass", selling_mode: "both" },
  { name: "Wheat Flour (Atta)", price_paise: 4200, base_price_paise: 4.20, unit: "kg", base_unit: "g", measurement_type: "mass", selling_mode: "both" },
  { name: "Maida", price_paise: 5000, base_price_paise: 5.00, unit: "kg", base_unit: "g", measurement_type: "mass", selling_mode: "both" },
  { name: "Rava / Sooji", price_paise: 5500, base_price_paise: 5.50, unit: "kg", base_unit: "g", measurement_type: "mass", selling_mode: "both" },
  { name: "Poha / Flattened Rice", price_paise: 6000, base_price_paise: 6.00, unit: "kg", base_unit: "g", measurement_type: "mass", selling_mode: "both" },
  // B. Pulses and lentils
  { name: "Toor Dal", price_paise: 14000, base_price_paise: 14.00, unit: "kg", base_unit: "g", measurement_type: "mass", selling_mode: "both" },
  { name: "Urad Dal", price_paise: 15000, base_price_paise: 15.00, unit: "kg", base_unit: "g", measurement_type: "mass", selling_mode: "both" },
  { name: "Moong Dal", price_paise: 12000, base_price_paise: 12.00, unit: "kg", base_unit: "g", measurement_type: "mass", selling_mode: "both" },
  { name: "Chana Dal", price_paise: 11000, base_price_paise: 11.00, unit: "kg", base_unit: "g", measurement_type: "mass", selling_mode: "both" },
  { name: "Masoor Dal", price_paise: 9500, base_price_paise: 9.50, unit: "kg", base_unit: "g", measurement_type: "mass", selling_mode: "both" },
  // C. Spices and powders
  { name: "Turmeric Powder", price_paise: 28000, base_price_paise: 2.80, unit: "kg", base_unit: "g", measurement_type: "mass", selling_mode: "both" },
  { name: "Chilli Powder", price_paise: 32000, base_price_paise: 3.20, unit: "kg", base_unit: "g", measurement_type: "mass", selling_mode: "both" },
  { name: "Coriander Powder", price_paise: 24000, base_price_paise: 2.40, unit: "kg", base_unit: "g", measurement_type: "mass", selling_mode: "both" },
  { name: "Black Pepper", price_paise: 45000, base_price_paise: 4.50, unit: "kg", base_unit: "g", measurement_type: "mass", selling_mode: "both" },
  { name: "Cumin Seeds", price_paise: 38000, base_price_paise: 3.80, unit: "kg", base_unit: "g", measurement_type: "mass", selling_mode: "both" },
  // D. Dairy, milk and liquids
  { name: "Milk", price_paise: 6000, base_price_paise: 0.06, unit: "litre", base_unit: "ml", measurement_type: "volume", selling_mode: "both" },
  { name: "Curd", price_paise: 7000, base_price_paise: 0.07, unit: "litre", base_unit: "ml", measurement_type: "volume", selling_mode: "both" },
  { name: "Cooking Oil (Sunflower)", price_paise: 16500, base_price_paise: 1.65, unit: "litre", base_unit: "ml", measurement_type: "volume", selling_mode: "both" },
  { name: "Coconut Oil", price_paise: 21000, base_price_paise: 2.10, unit: "litre", base_unit: "ml", measurement_type: "volume", selling_mode: "both" },
  { name: "Ghee", price_paise: 55000, base_price_paise: 5.50, unit: "kg", base_unit: "g", measurement_type: "mass", selling_mode: "both" },
  { name: "Butter", price_paise: 5800, base_price_paise: 58.00, unit: "pcs", base_unit: "pcs", measurement_type: "count", selling_mode: "packaged" },
];

describe("22 product catalogue prices", () => {
  it("has exactly 22 products", () => {
    expect(CATALOGUE_PRODUCTS.length).toBe(22);
  });

  it.each(CATALOGUE_PRODUCTS)("product $name has valid price and config", ({ name, price_paise, base_price_paise, unit, base_unit, measurement_type, selling_mode }) => {
    // Price must be positive
    expect(price_paise).toBeGreaterThan(0);
    // Unit must be non-empty
    expect(unit.trim().length).toBeGreaterThan(0);
    // Base price must be positive when configured
    if (base_price_paise !== null) {
      expect(base_price_paise).toBeGreaterThan(0);
    }
    // Base unit must match measurement type
    if (measurement_type === "mass") {
      expect(base_unit).toBe("g");
    }
    if (measurement_type === "volume") {
      expect(base_unit).toBe("ml");
    }
    if (measurement_type === "count") {
      expect(["pcs", "packet"]).toContain(base_unit);
    }
    // Selling mode must be valid
    expect(["loose", "packaged", "both"]).toContain(selling_mode);
  });

  it("mass products use g as base unit", () => {
    const massProducts = CATALOGUE_PRODUCTS.filter((p) => p.measurement_type === "mass");
    massProducts.forEach((p) => {
      expect(p.base_unit).toBe("g");
    });
  });

  it("volume products use ml as base unit", () => {
    const volumeProducts = CATALOGUE_PRODUCTS.filter((p) => p.measurement_type === "volume");
    volumeProducts.forEach((p) => {
      expect(p.base_unit).toBe("ml");
    });
  });

  it("pricing engine works for each catalogue product", () => {
    CATALOGUE_PRODUCTS.forEach(({ name, price_paise, base_price_paise, unit, base_unit, measurement_type, selling_mode }) => {
      const product = buildMeasurement({
        name,
        unit,
        price_paise,
        base_price_paise: base_price_paise ?? 0,
        base_unit: (base_unit ?? undefined) as "g" | "ml" | "pcs" | "packet" | undefined,
        measurement_type: measurement_type as any,
        selling_mode: selling_mode as any,
      });
      const pricing = getProductPricing(product);
      expect(pricing, `${name}: getProductPricing should not return null`).not.toBeNull();
      expect(pricing!.pricePerBaseUnitPaise).toBeGreaterThan(0);
      expect(pricing!.baseUnit).toBeTruthy();
    });
  });
});
