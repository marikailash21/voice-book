import { describe, expect, it } from "vitest";
import {
  calculateLinePrice,
  calculateTotal,
  convertQtyToBaseUnit,
  unitsAreCompatible,
  calculatePackagePrice,
  isPackagedProduct,
  getProductBaseUnit,
  suggestPackageCombinations,
} from "@/lib/ai/pricing";
import type { Product } from "@/lib/types";

describe("unitsAreCompatible", () => {
  it("returns true for same unit", () => {
    expect(unitsAreCompatible("kg", "kg")).toBe(true);
    expect(unitsAreCompatible("litre", "litre")).toBe(true);
  });

  it("returns true for compatible weight units", () => {
    expect(unitsAreCompatible("kg", "g")).toBe(true);
    expect(unitsAreCompatible("g", "kg")).toBe(true);
    expect(unitsAreCompatible("g", "grams")).toBe(true);
  });

  it("returns true for compatible volume units", () => {
    expect(unitsAreCompatible("litre", "ml")).toBe(true);
    expect(unitsAreCompatible("ml", "litre")).toBe(true);
    expect(unitsAreCompatible("ml", "millilitre")).toBe(true);
  });

  it("returns false for incompatible units", () => {
    expect(unitsAreCompatible("kg", "litre")).toBe(false);
    expect(unitsAreCompatible("kg", "pcs")).toBe(false);
    expect(unitsAreCompatible("litre", "dozen")).toBe(false);
    expect(unitsAreCompatible("packet", "kg")).toBe(false);
  });

  it("returns false for unrecognised units", () => {
    expect(unitsAreCompatible("kg", "unknown")).toBe(false);
    expect(unitsAreCompatible("unknown", "kg")).toBe(false);
  });
});

describe("convertQtyToBaseUnit", () => {
  it("converts 1 kg to 1000 g", () => {
    expect(convertQtyToBaseUnit(1, "kg", "g")).toBe(1000);
  });

  it("converts 500 g to 0.5 kg", () => {
    expect(convertQtyToBaseUnit(500, "g", "kg")).toBe(0.5);
  });

  it("converts 250 g to 0.25 kg", () => {
    expect(convertQtyToBaseUnit(250, "g", "kg")).toBe(0.25);
  });

  it("converts 1000 g to 1 kg", () => {
    expect(convertQtyToBaseUnit(1000, "g", "kg")).toBe(1);
  });

  it("converts 500 ml to 0.5 litre", () => {
    expect(convertQtyToBaseUnit(500, "ml", "litre")).toBe(0.5);
  });

  it("converts 250 ml to 0.25 litre", () => {
    expect(convertQtyToBaseUnit(250, "ml", "litre")).toBe(0.25);
  });

  it("converts 1000 ml to 1 litre", () => {
    expect(convertQtyToBaseUnit(1000, "ml", "litre")).toBe(1);
  });

  it("returns same qty when units match", () => {
    expect(convertQtyToBaseUnit(5, "kg", "kg")).toBe(5);
    expect(convertQtyToBaseUnit(5, "pcs", "pcs")).toBe(5);
  });

  it("returns null for incompatible units", () => {
    expect(convertQtyToBaseUnit(2, "kg", "litre")).toBe(null);
    expect(convertQtyToBaseUnit(2, "packet", "kg")).toBe(null);
  });

  it("returns null for unrecognised units", () => {
    expect(convertQtyToBaseUnit(2, "unknown", "kg")).toBe(null);
    expect(convertQtyToBaseUnit(2, "kg", "unknown")).toBe(null);
  });
});

describe("calculateLinePrice - weight (₹100/kg = 10000 paise/kg)", () => {
  const PRICE_PER_KG = 10000;

  it("10 g = ₹1 (100 paise)", () => {
    const result = calculateLinePrice(PRICE_PER_KG, 10, "g", "kg");
    expect(result).not.toBeNull();
    expect(result!.lineTotalPaise).toBe(100);
  });

  it("20 g = ₹2 (200 paise)", () => {
    const result = calculateLinePrice(PRICE_PER_KG, 20, "g", "kg");
    expect(result!.lineTotalPaise).toBe(200);
  });

  it("16 g = ₹1.60 (160 paise)", () => {
    const result = calculateLinePrice(PRICE_PER_KG, 16, "g", "kg");
    expect(result!.lineTotalPaise).toBe(160);
  });

  it("50 g = ₹5 (500 paise)", () => {
    const result = calculateLinePrice(PRICE_PER_KG, 50, "g", "kg");
    expect(result!.lineTotalPaise).toBe(500);
  });

  it("100 g = ₹10 (1000 paise)", () => {
    const result = calculateLinePrice(PRICE_PER_KG, 100, "g", "kg");
    expect(result!.lineTotalPaise).toBe(1000);
  });

  it("200 g = ₹20 (2000 paise)", () => {
    const result = calculateLinePrice(PRICE_PER_KG, 200, "g", "kg");
    expect(result!.lineTotalPaise).toBe(2000);
  });

  it("250 g = ₹25 (2500 paise) — ACCEPTANCE CRITERION", () => {
    const result = calculateLinePrice(PRICE_PER_KG, 250, "g", "kg");
    expect(result!.lineTotalPaise).toBe(2500);
  });

  it("500 g = ₹50 (5000 paise)", () => {
    const result = calculateLinePrice(PRICE_PER_KG, 500, "g", "kg");
    expect(result!.lineTotalPaise).toBe(5000);
  });

  it("750 g = ₹75 (7500 paise)", () => {
    const result = calculateLinePrice(PRICE_PER_KG, 750, "g", "kg");
    expect(result!.lineTotalPaise).toBe(7500);
  });

  it("1000 g = ₹100 (10000 paise)", () => {
    const result = calculateLinePrice(PRICE_PER_KG, 1000, "g", "kg");
    expect(result!.lineTotalPaise).toBe(10000);
  });

  it("1.5 kg = ₹150 (15000 paise)", () => {
    const result = calculateLinePrice(PRICE_PER_KG, 1.5, "kg", "kg");
    expect(result!.lineTotalPaise).toBe(15000);
  });

  it("2 kg = ₹200 (20000 paise)", () => {
    const result = calculateLinePrice(PRICE_PER_KG, 2, "kg", "kg");
    expect(result!.lineTotalPaise).toBe(20000);
  });

  it("returns null for incompatible units", () => {
    const result = calculateLinePrice(PRICE_PER_KG, 2, "litre", "kg");
    expect(result).toBeNull();
  });

  it("returns null for zero quantity", () => {
    const result = calculateLinePrice(PRICE_PER_KG, 0, "kg", "kg");
    expect(result).toBeNull();
  });

  it("returns null for negative quantity", () => {
    const result = calculateLinePrice(PRICE_PER_KG, -1, "kg", "kg");
    expect(result).toBeNull();
  });
});

describe("calculateLinePrice - volume (₹120/litre = 12000 paise/litre)", () => {
  const PRICE_PER_LITRE = 12000;

  it("10 ml = ₹1.20 (120 paise)", () => {
    const result = calculateLinePrice(PRICE_PER_LITRE, 10, "ml", "litre");
    expect(result!.lineTotalPaise).toBe(120);
  });

  it("20 ml = ₹2.40 (240 paise)", () => {
    const result = calculateLinePrice(PRICE_PER_LITRE, 20, "ml", "litre");
    expect(result!.lineTotalPaise).toBe(240);
  });

  it("16 ml = ₹1.92 (192 paise)", () => {
    const result = calculateLinePrice(PRICE_PER_LITRE, 16, "ml", "litre");
    expect(result!.lineTotalPaise).toBe(192);
  });

  it("50 ml = ₹6 (600 paise)", () => {
    const result = calculateLinePrice(PRICE_PER_LITRE, 50, "ml", "litre");
    expect(result!.lineTotalPaise).toBe(600);
  });

  it("100 ml = ₹12 (1200 paise)", () => {
    const result = calculateLinePrice(PRICE_PER_LITRE, 100, "ml", "litre");
    expect(result!.lineTotalPaise).toBe(1200);
  });

  it("200 ml = ₹24 (2400 paise)", () => {
    const result = calculateLinePrice(PRICE_PER_LITRE, 200, "ml", "litre");
    expect(result!.lineTotalPaise).toBe(2400);
  });

  it("250 ml = ₹30 (3000 paise) — ACCEPTANCE CRITERION", () => {
    const result = calculateLinePrice(PRICE_PER_LITRE, 250, "ml", "litre");
    expect(result!.lineTotalPaise).toBe(3000);
  });

  it("500 ml = ₹60 (6000 paise)", () => {
    const result = calculateLinePrice(PRICE_PER_LITRE, 500, "ml", "litre");
    expect(result!.lineTotalPaise).toBe(6000);
  });

  it("750 ml = ₹90 (9000 paise)", () => {
    const result = calculateLinePrice(PRICE_PER_LITRE, 750, "ml", "litre");
    expect(result!.lineTotalPaise).toBe(9000);
  });

  it("1000 ml = ₹120 (12000 paise)", () => {
    const result = calculateLinePrice(PRICE_PER_LITRE, 1000, "ml", "litre");
    expect(result!.lineTotalPaise).toBe(12000);
  });

  it("1.5 litres = ₹180 (18000 paise)", () => {
    const result = calculateLinePrice(PRICE_PER_LITRE, 1.5, "litre", "litre");
    expect(result!.lineTotalPaise).toBe(18000);
  });

  it("2 litres = ₹240 (24000 paise)", () => {
    const result = calculateLinePrice(PRICE_PER_LITRE, 2, "litre", "litre");
    expect(result!.lineTotalPaise).toBe(24000);
  });

  it("returns null for incompatible units", () => {
    const result = calculateLinePrice(PRICE_PER_LITRE, 2, "kg", "litre");
    expect(result).toBeNull();
  });
});

describe("calculateLinePrice - different prices", () => {
  it("₹50/kg for 250 g = ₹12.50 (1250 paise)", () => {
    const result = calculateLinePrice(5000, 250, "g", "kg");
    expect(result!.lineTotalPaise).toBe(1250);
  });

  it("₹200/litre for 250 ml = ₹50 (5000 paise)", () => {
    const result = calculateLinePrice(20000, 250, "ml", "litre");
    expect(result!.lineTotalPaise).toBe(5000);
  });

  it("₹30/dozen for 2 dozen = ₹60 (6000 paise)", () => {
    const result = calculateLinePrice(3000, 2, "dozen", "dozen");
    expect(result!.lineTotalPaise).toBe(6000);
  });

  it("₹10/pcs for 5 pcs = ₹50 (5000 paise)", () => {
    const result = calculateLinePrice(1000, 5, "pcs", "pcs");
    expect(result!.lineTotalPaise).toBe(5000);
  });
});

describe("calculateTotal", () => {
  it("sums multiple line items", () => {
    const items = [
      { lineTotalPaise: 2500 },
      { lineTotalPaise: 3000 },
      { lineTotalPaise: 1500 },
    ];
    expect(calculateTotal(items as any)).toBe(7000);
  });

  it("returns 0 for empty items", () => {
    expect(calculateTotal([])).toBe(0);
  });
});

describe("decimal quantities and rounding", () => {
  it("handles decimal quantities accurately", () => {
    const result = calculateLinePrice(10000, 333, "g", "kg");
    // 333 g = 0.333 kg × 10000 paise/kg = 3330 paise
    expect(result!.lineTotalPaise).toBe(3330);
  });

  it("rounds final line amount to nearest paise", () => {
    const result = calculateLinePrice(10000, 333.333, "g", "kg");
    // 333.333 g = 0.333333 kg × 10000 = 3333.33 → rounds to 3333
    expect(result!.lineTotalPaise).toBe(3333);
  });

  it("very small quantity still calculates", () => {
    const result = calculateLinePrice(10000, 1, "g", "kg");
    // 1 g = 0.001 kg × 10000 = 10 paise
    expect(result!.lineTotalPaise).toBe(10);
  });
});

describe("isPackagedProduct", () => {
  const packagedProduct: Product = {
    id: "p1",
    shop_id: "s1",
    name: "Butter",
    name_ta: null,
    category: null,
    unit: "packet",
    expiry_date: null,
    price_paise: 6000,
    cost_paise: 4000,
    stock_qty: 10,
    low_stock_qty: 2,
    is_active: true,
    content_qty: 100,
    content_unit: "g",
  };

  const looseProduct: Product = {
    id: "p2",
    shop_id: "s1",
    name: "Rice",
    name_ta: null,
    category: null,
    unit: "kg",
    expiry_date: null,
    price_paise: 10000,
    cost_paise: 8000,
    stock_qty: 10,
    low_stock_qty: 2,
    is_active: true,
    content_qty: null,
    content_unit: null,
  };

  it("returns true for product with package content", () => {
    expect(isPackagedProduct(packagedProduct)).toBe(true);
  });

  it("returns false for product without package content", () => {
    expect(isPackagedProduct(looseProduct)).toBe(false);
  });

  it("returns false for product with null content_qty", () => {
    const p: Product = { ...packagedProduct, content_qty: null };
    expect(isPackagedProduct(p)).toBe(false);
  });

  it("returns false for product with null content_unit", () => {
    const p: Product = { ...packagedProduct, content_unit: null };
    expect(isPackagedProduct(p)).toBe(false);
  });

  it("returns false for product with zero content_qty", () => {
    const p: Product = { ...packagedProduct, content_qty: 0 };
    expect(isPackagedProduct(p)).toBe(false);
  });
});

describe("getProductBaseUnit", () => {
  const packagedProduct: Product = {
    id: "p1",
    shop_id: "s1",
    name: "Butter",
    name_ta: null,
    category: null,
    unit: "packet",
    expiry_date: null,
    price_paise: 6000,
    cost_paise: 4000,
    stock_qty: 10,
    low_stock_qty: 2,
    is_active: true,
    content_qty: 100,
    content_unit: "g",
  };

  const looseProduct: Product = {
    id: "p2",
    shop_id: "s1",
    name: "Rice",
    name_ta: null,
    category: null,
    unit: "kg",
    expiry_date: null,
    price_paise: 10000,
    cost_paise: 8000,
    stock_qty: 10,
    low_stock_qty: 2,
    is_active: true,
    content_qty: null,
    content_unit: null,
  };

  it("returns content unit for packaged product", () => {
    expect(getProductBaseUnit(packagedProduct)).toBe("g");
  });

  it("returns selling unit for loose product", () => {
    expect(getProductBaseUnit(looseProduct)).toBe("kg");
  });
});

describe("calculatePackagePrice", () => {
  const butterProduct: Product = {
    id: "p1",
    shop_id: "s1",
    name: "Butter",
    name_ta: null,
    category: null,
    unit: "packet",
    expiry_date: null,
    price_paise: 6000, // ₹60 per packet
    cost_paise: 4000,
    stock_qty: 10,
    low_stock_qty: 2,
    is_active: true,
    content_qty: 100,
    content_unit: "g",
  };

  it("100 g = 1 packet = ₹60", () => {
    const result = calculatePackagePrice(butterProduct, 100);
    expect(result).not.toBeNull();
    expect(result!.packageCount).toBe(1);
    expect(result!.totalPricePaise).toBe(6000);
    expect(result!.exactMatch).toBe(true);
  });

  it("200 g = 2 packets = ₹120", () => {
    const result = calculatePackagePrice(butterProduct, 200);
    expect(result!.packageCount).toBe(2);
    expect(result!.totalPricePaise).toBe(12000);
    expect(result!.exactMatch).toBe(true);
  });

  it("1 kg = 10 × 100 g packets = ₹600", () => {
    const result = calculatePackagePrice(butterProduct, 1, "kg");
    expect(result).not.toBeNull();
    expect(result!.packageCount).toBe(10);
    expect(result!.totalPhysicalQty).toBe(1000);
    expect(result!.totalPricePaise).toBe(60000);
    expect(result!.exactMatch).toBe(true);
  });

  it("50 g = 1 packet (round up) = ₹60", () => {
    const result = calculatePackagePrice(butterProduct, 50);
    expect(result!.packageCount).toBe(1);
    expect(result!.totalPricePaise).toBe(6000);
    expect(result!.exactMatch).toBe(false);
    expect(result!.suggestion).toBeDefined();
  });

  it("150 g = 2 packets (round up) = ₹120", () => {
    const result = calculatePackagePrice(butterProduct, 150);
    expect(result!.packageCount).toBe(2);
    expect(result!.totalPricePaise).toBe(12000);
    expect(result!.exactMatch).toBe(false);
  });

  it("returns null for non-packaged product", () => {
    const looseProduct: Product = {
      id: "p2",
      shop_id: "s1",
      name: "Rice",
      name_ta: null,
      category: null,
      unit: "kg",
      expiry_date: null,
      price_paise: 10000,
      cost_paise: 8000,
      stock_qty: 10,
      low_stock_qty: 2,
      is_active: true,
      content_qty: null,
      content_unit: null,
    };
    expect(calculatePackagePrice(looseProduct, 500)).toBeNull();
  });

  it("returns null for zero quantity", () => {
    expect(calculatePackagePrice(butterProduct, 0)).toBeNull();
  });
});

describe("suggestPackageCombinations", () => {
  const butterProduct: Product = {
    id: "p1",
    shop_id: "s1",
    name: "Butter",
    name_ta: null,
    category: null,
    unit: "packet",
    expiry_date: null,
    price_paise: 6000,
    cost_paise: 4000,
    stock_qty: 10,
    low_stock_qty: 2,
    is_active: true,
    content_qty: 100,
    content_unit: "g",
  };

  it("suggests exact match first", () => {
    const suggestions = suggestPackageCombinations(butterProduct, 200);
    expect(suggestions[0].exactMatch).toBe(true);
    expect(suggestions[0].packageCount).toBe(2);
    expect(suggestions[0].totalPricePaise).toBe(12000);
  });

  it("suggests closest package count for non-exact", () => {
    const suggestions = suggestPackageCombinations(butterProduct, 150);
    expect(suggestions[0].exactMatch).toBe(false);
    // 100g (1 packet) and 200g (2 packets) are equally close to 150g.
    // Sort picks fewer packages first.
    expect(suggestions[0].packageCount).toBe(1);
    expect(suggestions[0].totalPricePaise).toBe(6000);
  });

  it("returns empty array for non-packaged product", () => {
    const looseProduct: Product = {
      id: "p2",
      shop_id: "s1",
      name: "Rice",
      name_ta: null,
      category: null,
      unit: "kg",
      expiry_date: null,
      price_paise: 10000,
      cost_paise: 8000,
      stock_qty: 10,
      low_stock_qty: 2,
      is_active: true,
      content_qty: null,
      content_unit: null,
    };
    expect(suggestPackageCombinations(looseProduct, 500)).toEqual([]);
  });

  it("never suggests more packages than the shop has in stock", () => {
    const lowStock: Product = { ...butterProduct, stock_qty: 2 };
    const suggestions = suggestPackageCombinations(lowStock, 500);
    expect(suggestions.length).toBe(2);
    expect(Math.max(...suggestions.map((s) => s.packageCount))).toBe(2);
  });

  it("returns no options when the product is out of stock", () => {
    const outOfStock: Product = { ...butterProduct, stock_qty: 0 };
    expect(suggestPackageCombinations(outOfStock, 100)).toEqual([]);
  });

  it("converts a kg request into content units before suggesting", () => {
    const suggestions = suggestPackageCombinations(butterProduct, 1, "kg");
    expect(suggestions[0].packageCount).toBe(10);
    expect(suggestions[0].requestedQty).toBe(1000);
    expect(suggestions[0].exactMatch).toBe(true);
  });
});
