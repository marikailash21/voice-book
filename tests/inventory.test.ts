import { describe, expect, it } from "vitest";
import {
  calculateProductLinePrice,
  getAvailablePackages,
  getPhysicalStock,
  getProductBaseUnit,
  getProductPricing,
  getStockInSellingUnits,
  getStockQtyForSellingQty,
  getStockShortfall,
  getStockSnapshot,
  isPackagedProduct,
  normalizeSaleLine,
  packageApprovalRequired,
  requestedToContentQty,
  type ProductMeasurement,
} from "@/lib/ai/inventory";

function product(overrides: Partial<ProductMeasurement> = {}): ProductMeasurement {
  const unit = overrides.unit ?? "kg";
  const contentUnit = overrides.content_unit ?? null;

  // Infer measurement_type and base_unit from unit/content_unit if not provided
  let measurementType: "mass" | "volume" | "count" = overrides.measurement_type ?? "mass";
  let baseUnit: "g" | "ml" | "pcs" | "packet" = overrides.base_unit ?? "g";

  if (!overrides.measurement_type || !overrides.base_unit) {
    // Check content_unit first (for packaged products)
    if (contentUnit) {
      if (["g", "kg"].includes(contentUnit)) {
        measurementType = "mass";
        baseUnit = "g";
      } else if (["ml", "litre"].includes(contentUnit)) {
        measurementType = "volume";
        baseUnit = "ml";
      } else if (["pcs", "dozen"].includes(contentUnit)) {
        measurementType = "count";
        baseUnit = "pcs";
      }
    } else {
      // Check selling unit
      const lowerUnit = unit.toLowerCase();
      if (["kg", "kgs", "kilo", "kilogram", "kilograms", "g", "gm", "gms", "gram", "grams"].includes(lowerUnit)) {
        measurementType = "mass";
        baseUnit = "g";
      } else if (["litre", "liter", "liters", "litres", "ltr", "ltrs", "l", "ml", "mls", "millilitre", "milliliter", "millilitres", "milliliters"].includes(lowerUnit)) {
        measurementType = "volume";
        baseUnit = "ml";
      } else if (["pcs", "piece", "pieces", "pc", "nos", "dozen", "dozens", "packet", "packets", "pkt", "pkts", "bottle", "bottles", "box", "boxes", "bag", "bags", "sachet", "sachets", "cover", "covers", "tin", "tins", "jar", "jars"].includes(lowerUnit)) {
        measurementType = "count";
        baseUnit = "pcs";
      }
    }
  }

  return {
    unit,
    stock_qty: 10,
    price_paise: 10000,
    content_qty: null,
    content_unit: null,
    stock_unit: null,
    measurement_type: measurementType,
    base_unit: baseUnit,
    ...overrides,
  };
}

describe("isPackagedProduct", () => {
  it("returns true when both content_qty and content_unit are present", () => {
    expect(isPackagedProduct(product({ content_qty: 100, content_unit: "g" }))).toBe(true);
  });

  it("returns false when content is missing", () => {
    expect(isPackagedProduct(product())).toBe(false);
    expect(isPackagedProduct(product({ content_qty: 100 }))).toBe(false);
    expect(isPackagedProduct(product({ content_unit: "g" }))).toBe(false);
    expect(isPackagedProduct(product({ content_qty: 0, content_unit: "g" }))).toBe(false);
  });
});

describe("getProductPricing - loose kg", () => {
  const p = product({ unit: "kg", price_paise: 10000 }); // ₹100/kg

  it("derives price per gram", () => {
    const pricing = getProductPricing(p);
    expect(pricing).not.toBeNull();
    expect(pricing!.baseUnit).toBe("g");
    expect(pricing!.pricePerBaseUnitPaise).toBe(10); // 10000 paise / 1000 g = 10 paise/g
  });

  it("prices 250 g = ₹25", () => {
    const result = calculateProductLinePrice(p, 250, "g");
    expect(result).not.toBeNull();
    expect(result!.lineTotalPaise).toBe(2500);
  });

  it("prices 1 kg = ₹100", () => {
    const result = calculateProductLinePrice(p, 1, "kg");
    expect(result).not.toBeNull();
    expect(result!.lineTotalPaise).toBe(10000);
  });

  it("prices 0.5 kg = ₹50", () => {
    const result = calculateProductLinePrice(p, 0.5, "kg");
    expect(result).not.toBeNull();
    expect(result!.lineTotalPaise).toBe(5000);
  });

  it("returns null for incompatible units", () => {
    expect(calculateProductLinePrice(p, 100, "ml")).toBeNull();
  });
});

describe("getProductPricing - loose litre", () => {
  const p = product({ unit: "litre", price_paise: 7000 }); // ₹70/litre

  it("derives price per ml", () => {
    const pricing = getProductPricing(p);
    expect(pricing!.baseUnit).toBe("ml");
    expect(pricing!.pricePerBaseUnitPaise).toBe(7); // 7000 paise / 1000 ml = 7 paise/ml
  });

  it("prices 150 ml = ₹10.50", () => {
    const result = calculateProductLinePrice(p, 150, "ml");
    expect(result).not.toBeNull();
    expect(result!.lineTotalPaise).toBe(1050);
  });

  it("prices 200 ml = ₹14", () => {
    const result = calculateProductLinePrice(p, 200, "ml");
    expect(result).not.toBeNull();
    expect(result!.lineTotalPaise).toBe(1400);
  });

  it("prices 500 ml = ₹35", () => {
    const result = calculateProductLinePrice(p, 500, "ml");
    expect(result).not.toBeNull();
    expect(result!.lineTotalPaise).toBe(3500);
  });
});

describe("getProductPricing - packaged", () => {
  const butter = product({
    unit: "packet",
    price_paise: 6000, // ₹60 per packet
    content_qty: 100,
    content_unit: "g",
    stock_qty: 30,
  }); // 1 packet = 100 g, ₹60 → 60 paise/g

  it("derives price per gram", () => {
    const pricing = getProductPricing(butter);
    expect(pricing!.baseUnit).toBe("g");
    expect(pricing!.pricePerBaseUnitPaise).toBe(60); // 6000 paise / 100 g = 60 paise/g
  });

  it("prices 50 g = ₹30", () => {
    const result = calculateProductLinePrice(butter, 50, "g");
    expect(result).not.toBeNull();
    expect(result!.lineTotalPaise).toBe(3000);
  });

  it("prices 1 packet = ₹60", () => {
    const result = calculateProductLinePrice(butter, 1, "packet");
    expect(result).not.toBeNull();
    expect(result!.lineTotalPaise).toBe(6000);
  });

  it("prices 10 packets = ₹600", () => {
    const result = calculateProductLinePrice(butter, 10, "packet");
    expect(result).not.toBeNull();
    expect(result!.lineTotalPaise).toBe(60000);
  });

  it("prices 1 kg = ₹600 (10 packets)", () => {
    const result = calculateProductLinePrice(butter, 1, "kg");
    expect(result).not.toBeNull();
    expect(result!.lineTotalPaise).toBe(60000);
  });
});

describe("getProductPricing - curd packaged in ml", () => {
  const curd = product({
    unit: "packet",
    price_paise: 2000, // ₹20 per packet
    content_qty: 200,
    content_unit: "ml",
    stock_qty: 20,
  }); // 1 packet = 200 ml, ₹20 → 10 paise/ml

  it("derives price per ml", () => {
    const pricing = getProductPricing(curd);
    expect(pricing!.pricePerBaseUnitPaise).toBe(10); // 2000 / 200 = 10 paise/ml
  });

  it("prices 150 ml = ₹15", () => {
    const result = calculateProductLinePrice(curd, 150, "ml");
    expect(result).not.toBeNull();
    expect(result!.lineTotalPaise).toBe(1500);
  });

  it("prices 1 packet = ₹20", () => {
    const result = calculateProductLinePrice(curd, 1, "packet");
    expect(result).not.toBeNull();
    expect(result!.lineTotalPaise).toBe(2000);
  });
});

describe("getProductPricing - rice in bags", () => {
  const rice = product({
    unit: "bag",
    price_paise: 50000, // ₹500 per bag
    content_qty: 5,
    content_unit: "kg",
    stock_qty: 10,
  }); // 1 bag = 5 kg, ₹500 → 10 paise/g

  it("derives price per g", () => {
    const pricing = getProductPricing(rice);
    expect(pricing!.baseUnit).toBe("g");
    expect(pricing!.pricePerBaseUnitPaise).toBe(10); // 50000 paise / 5000g = 10 paise/g
  });

  it("prices 250 g = ₹25", () => {
    const result = calculateProductLinePrice(rice, 250, "g");
    expect(result).not.toBeNull();
    expect(result!.lineTotalPaise).toBe(2500);
  });

  it("prices 1 bag = ₹500", () => {
    const result = calculateProductLinePrice(rice, 1, "bag");
    expect(result).not.toBeNull();
    expect(result!.lineTotalPaise).toBe(50000);
  });
});

describe("getProductPricing - bananas in dozens", () => {
  const banana = product({
    unit: "dozen",
    price_paise: 6000, // ₹60 per dozen
    stock_qty: 5,
  }); // 1 dozen = 12 pcs, ₹60 → 500 paise/dozen, ~41.67 paise/pc

  it("prices 1 dozen = ₹60", () => {
    const result = calculateProductLinePrice(banana, 1, "dozen");
    expect(result).not.toBeNull();
    expect(result!.lineTotalPaise).toBe(6000);
  });

  it("prices 2 dozen = ₹120", () => {
    const result = calculateProductLinePrice(banana, 2, "dozen");
    expect(result).not.toBeNull();
    expect(result!.lineTotalPaise).toBe(12000);
  });

  it("prices 12 pcs = ₹60", () => {
    const result = calculateProductLinePrice(banana, 12, "pcs");
    expect(result).not.toBeNull();
    expect(result!.lineTotalPaise).toBe(6000);
  });

  it("prices 24 pcs = ₹120", () => {
    const result = calculateProductLinePrice(banana, 24, "pcs");
    expect(result).not.toBeNull();
    expect(result!.lineTotalPaise).toBe(12000);
  });
});

describe("stock in selling units", () => {
  it("loose product: stock in selling unit", () => {
    const p = product({ unit: "kg", stock_qty: 10 });
    expect(getStockInSellingUnits(p)).toBe(10);
  });

  it("packaged: stock in g, selling in packets (3000 g = 30 packets)", () => {
    const p = product({
      unit: "packet",
      stock_qty: 3000,
      stock_unit: "g",
      content_qty: 100,
      content_unit: "g",
    });
    expect(getStockInSellingUnits(p)).toBe(30);
  });

  it("packaged: stock in packets = selling in packets", () => {
    const p = product({
      unit: "packet",
      stock_qty: 30,
      content_qty: 100,
      content_unit: "g",
    });
    expect(getStockInSellingUnits(p)).toBe(30);
  });

  it("loose: stock in ml, selling in litre (10000 ml = 10 litres)", () => {
    const p = product({
      unit: "litre",
      stock_qty: 10000,
      stock_unit: "ml",
    });
    expect(getStockInSellingUnits(p)).toBe(10);
  });

  it("returns null for incompatible stock/selling units without content", () => {
    const p = product({ unit: "packet", stock_qty: 10, stock_unit: "kg" });
    expect(getStockInSellingUnits(p)).toBeNull();
  });
});

describe("stock qty for selling qty (deduction)", () => {
  it("same unit: 1 packet → 1", () => {
    const p = product({ unit: "packet", stock_qty: 10 });
    expect(getStockQtyForSellingQty(p, 1)).toBe(1);
  });

  it("stock in g, selling packets: 1 packet (100 g) → 100 g", () => {
    const p = product({
      unit: "packet",
      stock_qty: 3000,
      stock_unit: "g",
      content_qty: 100,
      content_unit: "g",
    });
    expect(getStockQtyForSellingQty(p, 1)).toBe(100);
  });

  it("stock in g, selling packets: 3 packets → 300 g", () => {
    const p = product({
      unit: "packet",
      stock_qty: 3000,
      stock_unit: "g",
      content_qty: 100,
      content_unit: "g",
    });
    expect(getStockQtyForSellingQty(p, 3)).toBe(300);
  });

  it("stock in ml, selling litre: 0.5 litre → 500 ml", () => {
    const p = product({
      unit: "litre",
      stock_qty: 10000,
      stock_unit: "ml",
    });
    expect(getStockQtyForSellingQty(p, 0.5)).toBe(500);
  });
});

describe("physical stock display", () => {
  it("packaged: 20 packets × 200 ml = 4,000 ml", () => {
    const p = product({
      unit: "packet",
      stock_qty: 20,
      content_qty: 200,
      content_unit: "ml",
    });
    const phys = getPhysicalStock(p);
    expect(phys).not.toBeNull();
    expect(phys!.qty).toBe(4000);
    expect(phys!.unit).toBe("ml");
  });

  it("loose kg: 10 kg = 10,000 g", () => {
    const p = product({ unit: "kg", stock_qty: 10 });
    const phys = getPhysicalStock(p);
    expect(phys).not.toBeNull();
    expect(phys!.qty).toBe(10000);
    expect(phys!.unit).toBe("g");
  });

  it("loose litre: 5 litres = 5,000 ml", () => {
    const p = product({ unit: "litre", stock_qty: 5 });
    const phys = getPhysicalStock(p);
    expect(phys).not.toBeNull();
    expect(phys!.qty).toBe(5000);
    expect(phys!.unit).toBe("ml");
  });
});

describe("available packages", () => {
  it("returns whole packets available", () => {
    const p = product({ unit: "packet", stock_qty: 10, content_qty: 100, content_unit: "g" });
    expect(getAvailablePackages(p)).toBe(10);
  });

  it("returns 0 when out of stock", () => {
    const p = product({ unit: "packet", stock_qty: 0, content_qty: 100, content_unit: "g" });
    expect(getAvailablePackages(p)).toBe(0);
  });

  it("stock in g: 350 g = 3 packets of 100 g", () => {
    const p = product({
      unit: "packet",
      stock_qty: 350,
      stock_unit: "g",
      content_qty: 100,
      content_unit: "g",
    });
    expect(getAvailablePackages(p)).toBe(3);
  });
});

describe("normalizeSaleLine", () => {
  it("same unit: 2 kg → 2 kg, stock 2 kg", () => {
    const p = product({ unit: "kg", stock_qty: 10 });
    const n = normalizeSaleLine(p, 2, "kg");
    expect(n).not.toBeNull();
    expect(n!.qty).toBe(2);
    expect(n!.unit).toBe("kg");
    expect(n!.stockQty).toBe(2);
    expect(n!.stockUnit).toBe("kg");
  });

  it("g → kg: 500 g → 0.5 kg, stock 0.5 kg", () => {
    const p = product({ unit: "kg", stock_qty: 10 });
    const n = normalizeSaleLine(p, 500, "g");
    expect(n).not.toBeNull();
    expect(n!.qty).toBe(0.5);
    expect(n!.stockQty).toBe(0.5);
  });

  it("content unit → selling unit: 200 g → 2 packets of 100 g", () => {
    const p = product({
      unit: "packet",
      stock_qty: 1000,
      stock_unit: "g",
      content_qty: 100,
      content_unit: "g",
    });
    const n = normalizeSaleLine(p, 200, "g");
    expect(n).not.toBeNull();
    expect(n!.qty).toBe(2);
    expect(n!.unit).toBe("packet");
    expect(n!.stockQty).toBe(200);
    expect(n!.stockUnit).toBe("g");
  });

  it("returns null for incompatible units", () => {
    const p = product({ unit: "kg", stock_qty: 10 });
    expect(normalizeSaleLine(p, 100, "ml")).toBeNull();
  });

  it("returns null for zero qty", () => {
    const p = product({ unit: "kg", stock_qty: 10 });
    expect(normalizeSaleLine(p, 0, "kg")).toBeNull();
  });
});

describe("packageApprovalRequired", () => {
  it("false when selling in selling unit", () => {
    const p = product({
      unit: "packet",
      stock_qty: 10,
      content_qty: 100,
      content_unit: "g",
    });
    expect(packageApprovalRequired(p, 2, "packet")).toBe(false);
  });

  it("false when exact package multiple in content unit", () => {
    const p = product({
      unit: "packet",
      stock_qty: 10,
      content_qty: 100,
      content_unit: "g",
    });
    expect(packageApprovalRequired(p, 200, "g")).toBe(false);
  });

  it("true when non-exact package multiple in content unit", () => {
    const p = product({
      unit: "packet",
      stock_qty: 10,
      content_qty: 100,
      content_unit: "g",
    });
    expect(packageApprovalRequired(p, 150, "g")).toBe(true);
  });

  it("false for non-packaged product", () => {
    const p = product({ unit: "kg", stock_qty: 10 });
    expect(packageApprovalRequired(p, 500, "g")).toBe(false);
  });
});

describe("getStockShortfall", () => {
  it("returns 0 when stock is sufficient", () => {
    const p = product({ unit: "kg", stock_qty: 10 });
    expect(getStockShortfall(p, 5)).toBe(0);
  });

  it("returns shortfall when stock is insufficient", () => {
    const p = product({ unit: "kg", stock_qty: 3 });
    expect(getStockShortfall(p, 5)).toBe(2);
  });

  it("returns null when stock cannot be determined", () => {
    const p = product({ unit: "packet", stock_qty: 10, stock_unit: "kg" });
    expect(getStockShortfall(p, 5)).toBeNull();
  });
});

describe("requestedToContentQty", () => {
  it("converts kg request to g content", () => {
    const p = product({
      unit: "packet",
      content_qty: 100,
      content_unit: "g",
    });
    expect(requestedToContentQty(p, 1, "kg")).toBe(1000); // 1 kg = 1000 g
  });

  it("converts packet request to g content", () => {
    const p = product({
      unit: "packet",
      content_qty: 100,
      content_unit: "g",
    });
    expect(requestedToContentQty(p, 2, "packet")).toBe(200); // 2 packets × 100 g
  });

  it("returns null for non-packaged product", () => {
    const p = product({ unit: "kg" });
    expect(requestedToContentQty(p, 500, "g")).toBeNull();
  });

  it("returns null for incompatible units", () => {
    const p = product({
      unit: "packet",
      content_qty: 100,
      content_unit: "g",
    });
    expect(requestedToContentQty(p, 100, "ml")).toBeNull();
  });
});

describe("getStockSnapshot", () => {
  it("returns full snapshot for loose product", () => {
    const p = product({ unit: "kg", stock_qty: 10 });
    const s = getStockSnapshot(p);
    expect(s).not.toBeNull();
    expect(s!.sellingQty).toBe(10);
    expect(s!.sellingUnit).toBe("kg");
    expect(s!.physicalQty).toBe(10000);
    expect(s!.physicalUnit).toBe("g");
    expect(s!.packages).toBe(10);
  });

  it("returns full snapshot for packaged product", () => {
    const p = product({
      unit: "packet",
      stock_qty: 20,
      content_qty: 200,
      content_unit: "ml",
    });
    const s = getStockSnapshot(p);
    expect(s).not.toBeNull();
    expect(s!.sellingQty).toBe(20);
    expect(s!.physicalQty).toBe(4000);
    expect(s!.physicalUnit).toBe("ml");
    expect(s!.packages).toBe(20);
  });
});

describe("getProductBaseUnit", () => {
  it("returns content unit for packaged", () => {
    const p = product({ unit: "packet", content_qty: 100, content_unit: "g" });
    expect(getProductBaseUnit(p)).toBe("g");
  });

  it("returns selling unit for loose", () => {
    const p = product({ unit: "kg" });
    expect(getProductBaseUnit(p)).toBe("kg");
  });
});

describe("money rounding", () => {
  it("rounds fractional paise to nearest whole", () => {
    const p = product({ unit: "kg", price_paise: 10001 }); // ₹100.01/kg
    const result = calculateProductLinePrice(p, 333, "g");
    // 333 g = 0.333 kg × 10001 = 3330.333 → rounds to 3330
    expect(result).not.toBeNull();
    expect(result!.lineTotalPaise).toBe(3330);
  });

  it("rounds up when needed", () => {
    const p = product({ unit: "kg", price_paise: 10000 });
    const result = calculateProductLinePrice(p, 1, "g");
    // 1 g = 0.001 kg × 10000 = 10 paise
    expect(result!.lineTotalPaise).toBe(10);
  });
});

describe("existing product compatibility (no content info)", () => {
  it("loose kg product works as before", () => {
    const p = product({ unit: "kg", price_paise: 10000, stock_qty: 10 });
    expect(isPackagedProduct(p)).toBe(false);
    const result = calculateProductLinePrice(p, 500, "g");
    expect(result).not.toBeNull();
    expect(result!.lineTotalPaise).toBe(5000);
    expect(getStockInSellingUnits(p)).toBe(10);
  });

  it("loose packet product without content cannot be priced (needs measurement_type)", () => {
    const p = product({ unit: "packet", price_paise: 6000, stock_qty: 10 });
    expect(isPackagedProduct(p)).toBe(false);
    // Container units without content info cannot determine base unit
    const result = calculateProductLinePrice(p, 3, "packet");
    expect(result).toBeNull();
    // But stock in selling units still works
    expect(getStockInSellingUnits(p)).toBe(10);
  });
});
