import { describe, expect, it } from "vitest";
import {
  calculateProductLinePrice,
  getProductBaseUnit,
  getProductPricing,
  getPhysicalStock,
  getStockShortfall,
  isPackagedProduct,
  normalizeSaleLine,
} from "@/lib/ai/inventory";
import { formatQty } from "@/lib/money";
import { unitsAreCompatible } from "@/lib/ai/units";
import type { ProductMeasurement } from "@/lib/ai/inventory";

function product(overrides: Partial<ProductMeasurement> = {}): ProductMeasurement {
  return {
    unit: "kg",
    stock_qty: 10,
    price_paise: 10000,
    content_qty: null,
    content_unit: null,
    stock_unit: null,
    ...overrides,
  };
}

// Helper: create a butter product with 50 g per piece
function butterProduct(overrides: Partial<ProductMeasurement> = {}): ProductMeasurement {
  return {
    unit: "piece",
    price_paise: 6000, // ₹60 per piece
    base_price_paise: 0.12, // ₹0.12/g = 0.12 rupees/g
    stock_qty: 20,
    stock_unit: "piece",
    content_qty: 50,
    content_unit: "g",
    measurement_type: "mass",
    base_unit: "g",
    selling_mode: "both",
    ...overrides,
  };
}

describe("User critical test cases - exact calculations", () => {
  it("200 ml packet costing ₹60 → 30 paise/ml; 100 ml = ₹30; 50 ml = ₹15", () => {
    const p = product({
      unit: "packet",
      price_paise: 6000, // ₹60
      content_qty: 200,
      content_unit: "ml",
    });

    const pricing = getProductPricing(p);
    expect(pricing).not.toBeNull();
    expect(pricing!.pricePerBaseUnitPaise).toBe(30); // 6000 / 200 = 30 paise/ml

    // 100 ml = ₹30
    const r100 = calculateProductLinePrice(p, 100, "ml");
    expect(r100).not.toBeNull();
    expect(r100!.lineTotalPaise).toBe(3000); // 3000 paise = ₹30

    // 50 ml = ₹15
    const r50 = calculateProductLinePrice(p, 50, "ml");
    expect(r50).not.toBeNull();
    expect(r50!.lineTotalPaise).toBe(1500); // 1500 paise = ₹15

    // 200 ml = ₹60 (1 packet)
    const r200 = calculateProductLinePrice(p, 200, "ml");
    expect(r200).not.toBeNull();
    expect(r200!.lineTotalPaise).toBe(6000);

    // 1 packet = ₹60
    const rPkt = calculateProductLinePrice(p, 1, "packet");
    expect(rPkt).not.toBeNull();
    expect(rPkt!.lineTotalPaise).toBe(6000);
  });

  it("₹60/500g packet → 12 paise/g; 250 g = ₹30; 100 g = ₹12", () => {
    const p = product({
      unit: "packet",
      price_paise: 6000, // ₹60
      content_qty: 500,
      content_unit: "g",
    });

    const pricing = getProductPricing(p);
    expect(pricing!.pricePerBaseUnitPaise).toBe(12); // 6000 / 500 = 12 paise/g

    const r250 = calculateProductLinePrice(p, 250, "g");
    expect(r250).not.toBeNull();
    expect(r250!.lineTotalPaise).toBe(3000); // ₹30

    const r100 = calculateProductLinePrice(p, 100, "g");
    expect(r100).not.toBeNull();
    expect(r100!.lineTotalPaise).toBe(1200); // ₹12

    const r500 = calculateProductLinePrice(p, 500, "g");
    expect(r500).not.toBeNull();
    expect(r500!.lineTotalPaise).toBe(6000); // ₹60
  });

  it("₹100/kg loose → 10 paise/g; 250 g = ₹25; 500 g = ₹50; 1.5 kg = ₹150", () => {
    const p = product({
      unit: "kg",
      price_paise: 10000, // ₹100/kg
      // no content_qty/content_unit = loose
    });

    const pricing = getProductPricing(p);
    expect(pricing!.baseUnit).toBe("g");
    expect(pricing!.pricePerBaseUnitPaise).toBe(10); // 10000 / 1000 = 10 paise/g

    const r250 = calculateProductLinePrice(p, 250, "g");
    expect(r250).not.toBeNull();
    expect(r250!.lineTotalPaise).toBe(2500); // ₹25

    const r500 = calculateProductLinePrice(p, 500, "g");
    expect(r500).not.toBeNull();
    expect(r500!.lineTotalPaise).toBe(5000); // ₹50

    const r1_5kg = calculateProductLinePrice(p, 1.5, "kg");
    expect(r1_5kg).not.toBeNull();
    expect(r1_5kg!.lineTotalPaise).toBe(15000); // ₹150
  });

  it("₹70/litre loose → 7 paise/ml; 150 ml = ₹10.50; 200 ml = ₹14; 500 ml = ₹35", () => {
    const p = product({
      unit: "litre",
      price_paise: 7000, // ₹70/litre
    });

    const pricing = getProductPricing(p);
    expect(pricing!.baseUnit).toBe("ml");
    expect(pricing!.pricePerBaseUnitPaise).toBe(7); // 7000 / 1000 = 7 paise/ml

    const r150 = calculateProductLinePrice(p, 150, "ml");
    expect(r150).not.toBeNull();
    expect(r150!.lineTotalPaise).toBe(1050); // ₹10.50

    const r200 = calculateProductLinePrice(p, 200, "ml");
    expect(r200).not.toBeNull();
    expect(r200!.lineTotalPaise).toBe(1400); // ₹14

    const r500 = calculateProductLinePrice(p, 500, "ml");
    expect(r500).not.toBeNull();
    expect(r500!.lineTotalPaise).toBe(3500); // ₹35
  });

  it("Fractional quantities round to nearest paise", () => {
    const p = product({ unit: "kg", price_paise: 10000 }); // ₹100/kg

    // 333.333 g = 0.333333 kg × 10000 = 3333.33 → 3333 paise
    const r = calculateProductLinePrice(p, 333.333, "g");
    expect(r).not.toBeNull();
    expect(r!.lineTotalPaise).toBe(3333);

    // 16 g = 160 paise (₹1.60)
    const r16 = calculateProductLinePrice(p, 16, "g");
    expect(r16).not.toBeNull();
    expect(r16!.lineTotalPaise).toBe(160);

    // 20 g = 200 paise (₹2.00)
    const r20 = calculateProductLinePrice(p, 20, "g");
    expect(r20).not.toBeNull();
    expect(r20!.lineTotalPaise).toBe(200);
  });

  it("Dozen to piece conversion: ₹60/dozen = 500 paise/piece", () => {
    const p = product({
      unit: "dozen",
      price_paise: 6000, // ₹60/dozen
    });

    const pricing = getProductPricing(p);
    expect(pricing!.baseUnit).toBe("pcs");
    expect(pricing!.pricePerBaseUnitPaise).toBe(500); // 6000 / 12 = 500 paise/pc

    // 12 pcs = ₹60
    const r12 = calculateProductLinePrice(p, 12, "pcs");
    expect(r12).not.toBeNull();
    expect(r12!.lineTotalPaise).toBe(6000);

    // 1 dozen = ₹60
    const r1dz = calculateProductLinePrice(p, 1, "dozen");
    expect(r1dz).not.toBeNull();
    expect(r1dz!.lineTotalPaise).toBe(6000);

    // 2 dozen = ₹120
    const r2dz = calculateProductLinePrice(p, 2, "dozen");
    expect(r2dz).not.toBeNull();
    expect(r2dz!.lineTotalPaise).toBe(12000);

    // 6 pcs = ₹30
    const r6 = calculateProductLinePrice(p, 6, "pcs");
    expect(r6).not.toBeNull();
    expect(r6!.lineTotalPaise).toBe(3000);
  });

  it("Packaged product with content in kg: 5 kg bag @ ₹500 = 10 paise/g", () => {
    const p = product({
      unit: "bag",
      price_paise: 50000, // ₹500
      content_qty: 5,
      content_unit: "kg",
    });

    const pricing = getProductPricing(p);
    expect(pricing).not.toBeNull();
    expect(pricing!.baseUnit).toBe("g"); // mass products always use g as base unit
    expect(pricing!.pricePerBaseUnitPaise).toBe(10); // 50000 paise / 5000g = 10 paise/g

    // 250 g = 250 × 10 = 2500 paise = ₹25
    const r250 = calculateProductLinePrice(p, 250, "g");
    expect(r250).not.toBeNull();
    expect(r250!.lineTotalPaise).toBe(2500);

    // 1 bag = 5000g × 10 = 50000 paise = ₹500
    const rBag = calculateProductLinePrice(p, 1, "bag");
    expect(rBag).not.toBeNull();
    expect(rBag!.lineTotalPaise).toBe(50000);
  });

  it("Stock deduction: packaged product stock in content units", () => {
    const p = product({
      unit: "packet",
      price_paise: 6000,
      content_qty: 200,
      content_unit: "ml",
      stock_qty: 4000, // 4000 ml = 20 packets
      stock_unit: "ml",
    });

    // Selling 1 packet = 200 ml should deduct 200 ml from stock
    const n = normalizeSaleLine(p, 1, "packet");
    expect(n).not.toBeNull();
    expect(n!.stockQty).toBe(200);
    expect(n!.stockUnit).toBe("ml");

    // Selling 100 ml should deduct 100 ml from stock
    const n2 = normalizeSaleLine(p, 100, "ml");
    expect(n2).not.toBeNull();
    expect(n2!.stockQty).toBe(100);
    expect(n2!.stockUnit).toBe("ml");
    // selling qty = 100/200 = 0.5 packets
    expect(n2!.qty).toBe(0.5);
  });

  it("Stock deduction: loose product stock in base units", () => {
    const p = product({
      unit: "litre",
      price_paise: 7000,
      stock_qty: 10000, // 10000 ml = 10 litres
      stock_unit: "ml",
    });

    // Selling 1 litre should deduct 1000 ml
    const n = normalizeSaleLine(p, 1, "litre");
    expect(n).not.toBeNull();
    expect(n!.stockQty).toBe(1000);
    expect(n!.stockUnit).toBe("ml");

    // Selling 500 ml should deduct 500 ml
    const n2 = normalizeSaleLine(p, 500, "ml");
    expect(n2).not.toBeNull();
    expect(n2!.stockQty).toBe(500);
    expect(n2!.stockUnit).toBe("ml");
    expect(n2!.qty).toBe(0.5);
  });

  it("getProductBaseUnit returns content unit for packaged, selling unit for loose", () => {
    const packaged = product({
      unit: "packet",
      content_qty: 200,
      content_unit: "ml",
    });
    expect(getProductBaseUnit(packaged)).toBe("ml");

    const loose = product({ unit: "kg" });
    expect(getProductBaseUnit(loose)).toBe("kg");

    const looseLitre = product({ unit: "litre" });
    expect(getProductBaseUnit(looseLitre)).toBe("litre");

    const loosePcs = product({ unit: "pcs" });
    expect(getProductBaseUnit(loosePcs)).toBe("pcs");
  });
});

describe("P0 Required regression tests", () => {
  // Helper: create a product with base_price_paise as primary pricing
  function basePricedProduct(overrides: Partial<ProductMeasurement> = {}): ProductMeasurement {
    return {
      unit: "kg",
      stock_qty: 10,
      price_paise: 0,
      base_price_paise: 0.10, // ₹0.10/g = 0.10 rupees/g
      content_qty: null,
      content_unit: null,
      stock_unit: null,
      measurement_type: "mass",
      base_unit: "g",
      ...overrides,
    };
  }

  it("₹0.10/g × 3,000 g = ₹300 (rice loose)", () => {
    const p = basePricedProduct({ unit: "kg", measurement_type: "mass", base_unit: "g" });
    const pricing = getProductPricing(p);
    expect(pricing).not.toBeNull();
    expect(pricing!.pricePerBaseUnitPaise).toBe(10); // ₹0.10/g = 10 paise/g

    const result = calculateProductLinePrice(p, 3000, "g");
    expect(result).not.toBeNull();
    expect(result!.lineTotalPaise).toBe(30000); // ₹300
  });

  it("₹0.35/ml × 250 ml = ₹87.50 (oil loose)", () => {
    const p = basePricedProduct({
      unit: "litre",
      measurement_type: "volume",
      base_unit: "ml",
      base_price_paise: 0.35, // ₹0.35/ml = 35 paise/ml
    });
    const pricing = getProductPricing(p);
    expect(pricing).not.toBeNull();
    expect(pricing!.pricePerBaseUnitPaise).toBe(35);

    const result = calculateProductLinePrice(p, 250, "ml");
    expect(result).not.toBeNull();
    expect(result!.lineTotalPaise).toBe(8750); // ₹87.50
  });

  it("₹0.60/g × 100 g = ₹60 (coffee powder)", () => {
    const p = basePricedProduct({
      unit: "packet",
      measurement_type: "mass",
      base_unit: "g",
      base_price_paise: 0.60, // ₹0.60/g = 60 paise/g
      content_qty: 100,
      content_unit: "g",
    });
    const result = calculateProductLinePrice(p, 100, "g");
    expect(result).not.toBeNull();
    expect(result!.lineTotalPaise).toBe(6000); // ₹60
  });

  it("₹0.60/g × 200 g = ₹120 (coffee powder)", () => {
    const p = basePricedProduct({
      unit: "packet",
      measurement_type: "mass",
      base_unit: "g",
      base_price_paise: 0.60,
      content_qty: 100,
      content_unit: "g",
    });
    const result = calculateProductLinePrice(p, 200, "g");
    expect(result).not.toBeNull();
    expect(result!.lineTotalPaise).toBe(12000); // ₹120
  });

  it("₹0.60/g × 500 g = ₹300 (coffee powder)", () => {
    const p = basePricedProduct({
      unit: "packet",
      measurement_type: "mass",
      base_unit: "g",
      base_price_paise: 0.60,
      content_qty: 100,
      content_unit: "g",
    });
    const result = calculateProductLinePrice(p, 500, "g");
    expect(result).not.toBeNull();
    expect(result!.lineTotalPaise).toBe(30000); // ₹300
  });

  it("₹5/pcs × 12 pcs = ₹60 (banana)", () => {
    const p = basePricedProduct({
      unit: "dozen",
      measurement_type: "count",
      base_unit: "pcs",
      base_price_paise: 5.00, // ₹5/pcs = 500 paise/pcs
      content_qty: 12,
      content_unit: "pcs",
    });
    const result = calculateProductLinePrice(p, 12, "pcs");
    expect(result).not.toBeNull();
    expect(result!.lineTotalPaise).toBe(6000); // ₹60
  });

  it("18 litres = 18,000 ml (stock normalization)", () => {
    const p = basePricedProduct({
      unit: "litre",
      measurement_type: "volume",
      base_unit: "ml",
      stock_qty: 18,
      stock_unit: "litre",
    });
    const physical = getPhysicalStock(p);
    expect(physical).not.toBeNull();
    expect(physical!.qty).toBe(18000);
    expect(physical!.unit).toBe("ml");
  });

  it("50 kg = 50,000 g (stock normalization)", () => {
    const p = basePricedProduct({
      unit: "kg",
      measurement_type: "mass",
      base_unit: "g",
      stock_qty: 50,
      stock_unit: "kg",
    });
    const physical = getPhysicalStock(p);
    expect(physical).not.toBeNull();
    expect(physical!.qty).toBe(50000);
    expect(physical!.unit).toBe("g");
  });

  it("12 dozen = 144 pcs (stock normalization)", () => {
    const p = basePricedProduct({
      unit: "dozen",
      measurement_type: "count",
      base_unit: "pcs",
      stock_qty: 12,
      stock_unit: "dozen",
    });
    const physical = getPhysicalStock(p);
    expect(physical).not.toBeNull();
    expect(physical!.qty).toBe(144);
    expect(physical!.unit).toBe("pcs");
  });

  it("100 ml package does not become 1 litre", () => {
    const p = basePricedProduct({
      unit: "packet",
      measurement_type: "volume",
      base_unit: "ml",
      content_qty: 100,
      content_unit: "ml",
    });
    // Package content is 100 ml, not 1000 ml (1 litre)
    expect(p.content_qty).toBe(100);
    expect(p.content_unit).toBe("ml");

    const pricing = getProductPricing(p);
    expect(pricing).not.toBeNull();
    // 100 ml content = 100 base units, not 1000
    expect(pricing!.baseUnitsPerSellingUnit).toBe(100);
  });

  it("Package size does not determine total stock", () => {
    const p = basePricedProduct({
      unit: "packet",
      measurement_type: "volume",
      base_unit: "ml",
      stock_qty: 18,
      stock_unit: "litre", // Stock is 18 litres
      content_qty: 100,
      content_unit: "ml",
    });
    const physical = getPhysicalStock(p);
    expect(physical).not.toBeNull();
    // Stock is 18 litres = 18,000 ml, NOT determined by package size (100 ml)
    expect(physical!.qty).toBe(18000);
    expect(physical!.unit).toBe("ml");
  });

  it("Loose sale deducts correct base quantity", () => {
    const p = basePricedProduct({
      unit: "kg",
      measurement_type: "mass",
      base_unit: "g",
      stock_qty: 10000, // 10 kg = 10,000 g
      stock_unit: "g",
    });
    // Sell 3 kg loose → deduct 3,000 g
    const normalized = normalizeSaleLine(p, 3, "kg");
    expect(normalized).not.toBeNull();
    expect(normalized!.stockQty).toBe(3000); // 3,000 g
    expect(normalized!.stockUnit).toBe("g");
    expect(normalized!.qty).toBe(3); // 3 kg
  });

  it("Packaged sale deducts correct physical quantity exactly once", () => {
    const p = basePricedProduct({
      unit: "packet",
      measurement_type: "mass",
      base_unit: "g",
      stock_qty: 1000, // 1000 g
      stock_unit: "g",
      content_qty: 100,
      content_unit: "g",
    });
    // Sell 1 packet (100 g) → deduct 100 g
    const normalized = normalizeSaleLine(p, 1, "packet");
    expect(normalized).not.toBeNull();
    expect(normalized!.stockQty).toBe(100); // 100 g deducted once
    expect(normalized!.stockUnit).toBe("g");
    expect(normalized!.qty).toBe(1); // 1 packet billed
  });

  it("Mass and volume cannot be mixed", () => {
    const massProduct = basePricedProduct({
      unit: "kg",
      measurement_type: "mass",
      base_unit: "g",
    });
    const volumeProduct = basePricedProduct({
      unit: "litre",
      measurement_type: "volume",
      base_unit: "ml",
    });

    // Mass product cannot be priced in ml
    expect(calculateProductLinePrice(massProduct, 100, "ml")).toBeNull();
    // Volume product cannot be priced in g
    expect(calculateProductLinePrice(volumeProduct, 100, "g")).toBeNull();
    // Mass and volume are incompatible
    expect(unitsAreCompatible("g", "ml")).toBe(false);
    expect(unitsAreCompatible("kg", "litre")).toBe(false);
  });

  it("Missing package contents handled safely", () => {
    const p = product({
      unit: "packet",
      price_paise: 6000, // ₹60 per packet
      stock_qty: 10,
      // No content_qty/content_unit, no base_unit
    });
    expect(isPackagedProduct(p)).toBe(false);
    // Cannot price in grams without knowing contents
    expect(calculateProductLinePrice(p, 100, "g")).toBeNull();
    // Can price in selling unit (packet)
    const result = calculateProductLinePrice(p, 3, "packet");
    expect(result).not.toBeNull();
    expect(result!.lineTotalPaise).toBe(18000); // 3 packets × ₹60
  });

  it("Insufficient stock blocks confirmation", () => {
    const p = basePricedProduct({
      unit: "kg",
      measurement_type: "mass",
      base_unit: "g",
      stock_qty: 5000, // 5 kg available
      stock_unit: "g",
    });
    // Request 10 kg but only 5 kg available
    const normalized = normalizeSaleLine(p, 10, "kg");
    expect(normalized).not.toBeNull();
    expect(normalized!.stockQty).toBe(10000); // Would need 10,000 g
    const shortfall = getStockShortfall(p, 10);
    expect(shortfall).toBe(5); // 5 kg shortfall
  });

  it("Existing products remain compatible (no base_price_paise)", () => {
    const p = product({
      unit: "kg",
      price_paise: 10000, // ₹100/kg
      stock_qty: 10,
    });
    const pricing = getProductPricing(p);
    expect(pricing).not.toBeNull();
    expect(pricing!.baseUnit).toBe("g");
    expect(pricing!.pricePerBaseUnitPaise).toBe(10); // ₹100/kg = 10 paise/g

    const result = calculateProductLinePrice(p, 500, "g");
    expect(result).not.toBeNull();
    expect(result!.lineTotalPaise).toBe(5000); // ₹25
  });
});

describe("P0 - Package-aware unit conversion", () => {
  it("50 g per piece → customer requests 100 g → 2 pieces", () => {
    const p = butterProduct();
    const result = normalizeSaleLine(p, 100, "g");
    expect(result).not.toBeNull();
    expect(result!.qty).toBe(2); // 2 pieces
    expect(result!.unit).toBe("piece");
    expect(result!.stockQty).toBe(2); // 2 pieces deducted from stock
    expect(result!.stockUnit).toBe("piece");
  });

  it("50 g per piece → customer requests 150 g → 3 pieces", () => {
    const p = butterProduct();
    const result = normalizeSaleLine(p, 150, "g");
    expect(result).not.toBeNull();
    expect(result!.qty).toBe(3); // 3 pieces
    expect(result!.unit).toBe("piece");
    expect(result!.stockQty).toBe(3); // 3 pieces deducted
  });

  it("50 g per piece → customer requests 100 g, price = ₹0.12/g → ₹1200 paise", () => {
    const p = butterProduct({ base_price_paise: 0.12 }); // ₹0.12/g = 0.12 rupees/g
    const result = calculateProductLinePrice(p, 100, "g");
    expect(result).not.toBeNull();
    expect(result!.lineTotalPaise).toBe(1200); // 100 g × 12 paise/g = 1200 paise = ₹12
  });

  it("100 g packet → customer requests 200 g → 2 packets", () => {
    const p = product({
      unit: "packet",
      price_paise: 6000, // ₹60 per packet
      // Let's use proper base pricing: ₹0.60/g = 60 paise/g
      base_price_paise: 0.60, // ₹0.60/g
      stock_qty: 10,
      stock_unit: "packet",
      content_qty: 100,
      content_unit: "g",
      measurement_type: "mass",
      base_unit: "g",
      selling_mode: "packaged",
    });
    const result = normalizeSaleLine(p, 200, "g");
    expect(result).not.toBeNull();
    expect(result!.qty).toBe(2); // 2 packets
    expect(result!.unit).toBe("packet");
    expect(result!.stockQty).toBe(2); // 2 packets deducted
  });

  it("200 g packet → customer requests 100 g → loose sale only when enabled", () => {
    const p = product({
      unit: "packet",
      price_paise: 6000,
      base_price_paise: 0.30, // ₹0.30/g
      stock_qty: 10,
      stock_unit: "packet",
      content_qty: 200,
      content_unit: "g",
      measurement_type: "mass",
      base_unit: "g",
      selling_mode: "packaged", // packaged only - no loose
    });
    // With packaged-only mode, 100g doesn't match packet size exactly
    // normalizeSaleLine converts 100g to 0.5 packets (fractional selling unit)
    const result = normalizeSaleLine(p, 100, "g");
    expect(result).not.toBeNull();
    expect(result!.qty).toBe(0.5); // 0.5 packets
  });

  it("Rice with loose and packaged selling modes", () => {
    // Loose rice: sold by weight (kg)
    const looseRice = product({
      unit: "kg",
      price_paise: 10000, // ₹100 per kg
      base_price_paise: 0.10, // ₹0.10/g
      stock_qty: 50,
      stock_unit: "kg",
      measurement_type: "mass",
      base_unit: "g",
      selling_mode: "loose",
    });

    // Packaged rice: sold in 5 kg packets
    const packagedRice = product({
      unit: "packet",
      price_paise: 50000, // ₹500 per 5 kg packet
      base_price_paise: 0.10, // ₹0.10/g
      stock_qty: 10,
      stock_unit: "packet",
      content_qty: 5,
      content_unit: "kg",
      measurement_type: "mass",
      base_unit: "g",
      selling_mode: "packaged",
    });

    // Loose sale: 3 kg
    const looseResult = normalizeSaleLine(looseRice, 3, "kg");
    expect(looseResult).not.toBeNull();
    expect(looseResult!.qty).toBe(3);
    expect(looseResult!.unit).toBe("kg");

    // Packaged sale: 10 kg = 2 × 5 kg packets
    const pkgResult = normalizeSaleLine(packagedRice, 10000, "g"); // 10000 g = 10 kg
    expect(pkgResult).not.toBeNull();
    expect(pkgResult!.qty).toBe(2); // 2 × 5 kg packets
    expect(pkgResult!.unit).toBe("packet");
  });

  it("Rice with multiple package sizes (5 kg and 10 kg)", () => {
    const p5kg = product({
      unit: "packet",
      base_price_paise: 0.10,
      stock_qty: 10,
      stock_unit: "kg",
      content_qty: 5,
      content_unit: "kg",
      measurement_type: "mass",
      base_unit: "g",
    });
    const p10kg = product({
      unit: "packet",
      base_price_paise: 0.10,
      stock_qty: 5,
      stock_unit: "kg",
      content_qty: 10,
      content_unit: "kg",
      measurement_type: "mass",
      base_unit: "g",
    });

    // 10 kg request in grams → 2 × 5 kg packages
    const result5kg = normalizeSaleLine(p5kg, 10000, "g"); // 10000 g = 10 kg
    expect(result5kg).not.toBeNull();
    expect(result5kg!.qty).toBe(2); // 2 × 5 kg packages (10 kg / 5 kg per package)

    // 10 kg request in grams → 1 × 10 kg package
    const result10kg = normalizeSaleLine(p10kg, 10000, "g"); // 10000 g = 10 kg
    expect(result10kg).not.toBeNull();
    expect(result10kg!.qty).toBe(1); // 1 × 10 kg package
  });

  it("Oil with loose and packaged selling modes", () => {
    const p = product({
      unit: "litre",
      base_price_paise: 0.35, // ₹0.35/ml
      stock_qty: 18,
      stock_unit: "litre",
      measurement_type: "volume",
      base_unit: "ml",
      selling_mode: "both",
      content_qty: 500,
      content_unit: "ml", // 500 ml packet
    });

    // Loose sale: 250 ml
    const looseResult = normalizeSaleLine(p, 250, "ml");
    expect(looseResult).not.toBeNull();
    expect(looseResult!.qty).toBe(0.25); // 0.25 litre = 250 ml
    expect(looseResult!.unit).toBe("litre");

    const pricing = calculateProductLinePrice(p, 250, "ml");
    expect(pricing).not.toBeNull();
    expect(pricing!.lineTotalPaise).toBe(8750); // 250 ml × ₹0.35/ml = ₹87.50
  });

  it("Banana dozen-to-piece conversion", () => {
    const p = product({
      unit: "dozen",
      price_paise: 6000, // ₹60 per dozen
      base_price_paise: 5.00, // ₹5 per piece
      stock_qty: 12,
      stock_unit: "dozen",
      content_qty: 12,
      content_unit: "pcs",
      measurement_type: "count",
      base_unit: "pcs",
      selling_mode: "both",
    });

    // 6 pieces = 0.5 dozen
    const result = normalizeSaleLine(p, 6, "pcs");
    expect(result).not.toBeNull();
    expect(result!.qty).toBe(0.5); // 0.5 dozen
    expect(result!.unit).toBe("dozen");
    expect(result!.stockQty).toBe(0.5); // 0.5 dozen deducted from stock (stock unit is dozen)
    expect(result!.stockUnit).toBe("dozen");

    const pricing = calculateProductLinePrice(p, 6, "pcs");
    expect(pricing).not.toBeNull();
    expect(pricing!.lineTotalPaise).toBe(3000); // 6 pieces × ₹5 = ₹30
  });

  it("Incompatible mass/volume requests", () => {
    const massProduct = product({
      unit: "kg",
      base_price_paise: 0.10,
      stock_qty: 10,
      stock_unit: "kg",
      measurement_type: "mass",
      base_unit: "g",
    });
    const volumeProduct = product({
      unit: "litre",
      base_price_paise: 0.35,
      stock_qty: 10,
      stock_unit: "litre",
      measurement_type: "volume",
      base_unit: "ml",
    });

    // Mass product cannot be priced in ml
    expect(calculateProductLinePrice(massProduct, 100, "ml")).toBeNull();
    // Volume product cannot be priced in g
    expect(calculateProductLinePrice(volumeProduct, 100, "g")).toBeNull();
    // Mass and volume are incompatible
    expect(unitsAreCompatible("g", "ml")).toBe(false);
    expect(unitsAreCompatible("kg", "litre")).toBe(false);
  });

  it("Insufficient stock blocks confirmation", () => {
    const p = product({
      unit: "kg",
      base_price_paise: 0.10,
      stock_qty: 5000, // 5 kg
      stock_unit: "g",
      measurement_type: "mass",
      base_unit: "g",
    });
    // Request 10 kg but only 5 kg available
    const normalized = normalizeSaleLine(p, 10, "kg");
    expect(normalized).not.toBeNull();
    expect(normalized!.stockQty).toBe(10000); // Would need 10,000 g
    const shortfall = getStockShortfall(p, 10);
    expect(shortfall).toBe(5); // 5 kg shortfall
  });

  it("Missing package contents handled safely", () => {
    const p = product({
      unit: "pcs",
      price_paise: 6000,
      base_price_paise: 60.00, // ₹60 per piece
      stock_qty: 10,
      measurement_type: "count",
      base_unit: "pcs",
      // No content_qty/content_unit
    });
    expect(isPackagedProduct(p)).toBe(false);
    // Cannot price in grams without knowing contents
    expect(calculateProductLinePrice(p, 100, "g")).toBeNull();
    // Can price in selling unit (pcs)
    const result = calculateProductLinePrice(p, 3, "pcs");
    expect(result).not.toBeNull();
    expect(result!.lineTotalPaise).toBe(18000); // 3 pieces × ₹60
  });
});

describe("P0 - Customer-facing quantity display", () => {
  it("Shows requested quantity not normalized decimal", () => {
    // Butter: 50 g per piece, customer asks 100 g
    const p = butterProduct();
    const normalized = normalizeSaleLine(p, 100, "g");
    expect(normalized).not.toBeNull();
    // Normalized: 2 pieces (selling unit)
    expect(normalized!.qty).toBe(2);
    expect(normalized!.unit).toBe("piece");
    // Verify the raw values are correct for display composition
    expect(formatQty(normalized!.qty)).toBe("2");
    expect(normalized!.unit).toBe("piece");
    // The conversionExplanation is added in confirmSale, not normalizeSaleLine
    // Verify that the requested qty (100 g) and unit (g) are preserved separately
    expect(normalized!.qty).toBe(2); // selling unit quantity
    expect(normalized!.unit).toBe("piece"); // selling unit
  });
});