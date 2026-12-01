import { describe, expect, it } from "vitest";
import {
  calculateProductLinePrice,
  getProductPricing,
  getStockInSellingUnits,
  getStockQtyForSellingQty,
  normalizeSaleLine,
  getPhysicalStock,
  getStockShortfall,
  isPackagedProduct,
  type ProductMeasurement,
} from "@/lib/ai/inventory";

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

describe("Banana product scenario (dozen with 12 pcs content)", () => {
  const banana = product({
    unit: "dozen",
    price_paise: 6000, // ₹60 per dozen
    content_qty: 12,
    content_unit: "pcs",
    stock_qty: 14,
    stock_unit: "dozen",
  });

  it("should be recognized as packaged product", () => {
    expect(isPackagedProduct(banana)).toBe(true);
  });

  it("should derive correct base unit price (500 paise per piece = ₹5)", () => {
    const pricing = getProductPricing(banana);
    expect(pricing).not.toBeNull();
    expect(pricing!.baseUnit).toBe("pcs");
    expect(pricing!.pricePerBaseUnitPaise).toBe(500); // 6000 / 12 = 500 paise per piece
  });

  it("should calculate 1 dozen = ₹60", () => {
    const result = calculateProductLinePrice(banana, 1, "dozen");
    expect(result).not.toBeNull();
    expect(result!.lineTotalPaise).toBe(6000); // ₹60
  });

  it("should calculate 6 pieces = ₹30", () => {
    const result = calculateProductLinePrice(banana, 6, "pcs");
    expect(result).not.toBeNull();
    expect(result!.lineTotalPaise).toBe(3000); // ₹30
  });

  it("should calculate 12 pieces = ₹60", () => {
    const result = calculateProductLinePrice(banana, 12, "pcs");
    expect(result).not.toBeNull();
    expect(result!.lineTotalPaise).toBe(6000); // ₹60
  });

  it("should calculate 2 dozen = ₹120", () => {
    const result = calculateProductLinePrice(banana, 2, "dozen");
    expect(result).not.toBeNull();
    expect(result!.lineTotalPaise).toBe(12000); // ₹120
  });

  it("should show physical stock as 168 pieces", () => {
    const physical = getPhysicalStock(banana);
    expect(physical).not.toBeNull();
    expect(physical!.qty).toBe(168);
    expect(physical!.unit).toBe("pcs");
  });

  it("should have 14 dozen available in selling units", () => {
    const selling = getStockInSellingUnits(banana);
    expect(selling).toBe(14);
  });

  it("should normalize sale line correctly for 1 dozen", () => {
    const normalized = normalizeSaleLine(banana, 1, "dozen");
    expect(normalized).not.toBeNull();
    expect(normalized!.qty).toBe(1);
    expect(normalized!.unit).toBe("dozen");
    expect(normalized!.stockQty).toBe(1);
    expect(normalized!.stockUnit).toBe("dozen");
  });

  it("should normalize sale line correctly for 6 pieces", () => {
    const normalized = normalizeSaleLine(banana, 6, "pcs");
    expect(normalized).not.toBeNull();
    expect(normalized!.qty).toBe(0.5); // 6 pieces = 0.5 dozen
    expect(normalized!.unit).toBe("dozen");
    expect(normalized!.stockQty).toBe(0.5); // stock unit is dozen, so 0.5 dozen
    expect(normalized!.stockUnit).toBe("dozen");
  });

  it("should calculate stock deduction correctly for stock in pieces", () => {
    const bananaPcs = product({
      unit: "dozen",
      price_paise: 6000,
      content_qty: 12,
      content_unit: "pcs",
      stock_qty: 168, // 168 pieces = 14 dozen
      stock_unit: "pcs",
    });

    const normalized = normalizeSaleLine(bananaPcs, 1, "dozen");
    expect(normalized).not.toBeNull();
    expect(normalized!.qty).toBe(1);
    expect(normalized!.unit).toBe("dozen");
    expect(normalized!.stockQty).toBe(12); // 1 dozen = 12 pieces
    expect(normalized!.stockUnit).toBe("pcs");
  });
});

describe("Butter packet scenario (packet with 100g content)", () => {
  const butter = product({
    unit: "packet",
    price_paise: 6000, // ₹60 per packet
    content_qty: 100,
    content_unit: "g",
    stock_qty: 3000, // 3000g = 30 packets
    stock_unit: "g",
  });

  it("should derive correct base unit price (60 paise per g = ₹0.60/g)", () => {
    const pricing = getProductPricing(butter);
    expect(pricing).not.toBeNull();
    expect(pricing!.baseUnit).toBe("g");
    expect(pricing!.pricePerBaseUnitPaise).toBe(60); // 6000 / 100 = 60 paise per g
  });

  it("should calculate 1 packet = ₹60", () => {
    const result = calculateProductLinePrice(butter, 1, "packet");
    expect(result).not.toBeNull();
    expect(result!.lineTotalPaise).toBe(6000);
  });

  it("should calculate 50g = ₹30", () => {
    const result = calculateProductLinePrice(butter, 50, "g");
    expect(result).not.toBeNull();
    expect(result!.lineTotalPaise).toBe(3000); // 50 * 60 = 3000 paise = ₹30
  });

  it("should calculate 200g = ₹120 (2 packets)", () => {
    const result = calculateProductLinePrice(butter, 200, "g");
    expect(result).not.toBeNull();
    expect(result!.lineTotalPaise).toBe(12000); // 200 * 60 = 12000 paise = ₹120
  });

  it("should normalize sale line for 1 packet (deduct 100g from stock)", () => {
    const normalized = normalizeSaleLine(butter, 1, "packet");
    expect(normalized).not.toBeNull();
    expect(normalized!.qty).toBe(1);
    expect(normalized!.unit).toBe("packet");
    expect(normalized!.stockQty).toBe(100); // 100g
    expect(normalized!.stockUnit).toBe("g");
  });

  it("should normalize sale line for 50g (deduct 50g from stock, 0.5 packets billed)", () => {
    const normalized = normalizeSaleLine(butter, 50, "g");
    expect(normalized).not.toBeNull();
    expect(normalized!.qty).toBe(0.5);
    expect(normalized!.unit).toBe("packet");
    expect(normalized!.stockQty).toBe(50); // 50g
    expect(normalized!.stockUnit).toBe("g");
  });
});

describe("Loose product scenarios (kg, litre)", () => {
  it("should handle ₹100/kg rice correctly", () => {
    const rice = product({
      unit: "kg",
      price_paise: 10000, // ₹100/kg
      stock_qty: 50,
      stock_unit: "kg",
    });

    const pricing = getProductPricing(rice);
    expect(pricing).not.toBeNull();
    expect(pricing!.baseUnit).toBe("g");
    expect(pricing!.pricePerBaseUnitPaise).toBe(10); // 10000 / 1000 = 10 paise per g

    const result = calculateProductLinePrice(rice, 250, "g");
    expect(result).not.toBeNull();
    expect(result!.lineTotalPaise).toBe(2500); // ₹25
  });

  it("should handle ₹70/litre milk correctly", () => {
    const milk = product({
      unit: "litre",
      price_paise: 7000, // ₹70/litre
      stock_qty: 10000, // 10000ml = 10 litres
      stock_unit: "ml",
    });

    const pricing = getProductPricing(milk);
    expect(pricing).not.toBeNull();
    expect(pricing!.baseUnit).toBe("ml");
    expect(pricing!.pricePerBaseUnitPaise).toBe(7); // 7000 / 1000 = 7 paise per ml

    const result = calculateProductLinePrice(milk, 500, "ml");
    expect(result).not.toBeNull();
    expect(result!.lineTotalPaise).toBe(3500); // ₹35
  });

  it("should handle ₹100/kg rice with stock in kg", () => {
    const rice = product({
      unit: "kg",
      price_paise: 10000,
      stock_qty: 50,
      stock_unit: "kg",
    });

    const normalized = normalizeSaleLine(rice, 250, "g");
    expect(normalized).not.toBeNull();
    expect(normalized!.qty).toBe(0.25); // 250g = 0.25kg
    expect(normalized!.unit).toBe("kg");
    expect(normalized!.stockQty).toBe(0.25); // 0.25kg
    expect(normalized!.stockUnit).toBe("kg");
  });
});

describe("Stock deduction edge cases", () => {
  it("should prevent negative stock", () => {
    const butter = product({
      unit: "packet",
      price_paise: 6000,
      content_qty: 100,
      content_unit: "g",
      stock_qty: 100, // only 1 packet worth
      stock_unit: "g",
    });

    // Try to sell 2 packets (200g) but only 100g in stock
    const normalized = normalizeSaleLine(butter, 2, "packet");
    expect(normalized).not.toBeNull();
    expect(normalized!.stockQty).toBe(200); // Would need 200g

    // Check shortfall
    const shortfall = getStockShortfall(butter, 2); // 2 packets requested
    expect(shortfall).toBe(1); // 1 packet short
  });

  it("should handle fractional quantities correctly", () => {
    const rice = product({
      unit: "kg",
      price_paise: 5000, // ₹50/kg
      stock_qty: 10,
      stock_unit: "kg",
    });

    const result = calculateProductLinePrice(rice, 16, "g");
    expect(result).not.toBeNull();
    // 16g = 0.016kg * 5000 = 80 paise = ₹0.80
    expect(result!.lineTotalPaise).toBe(80);
  });
});