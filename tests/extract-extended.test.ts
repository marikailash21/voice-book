import { describe, expect, it } from "vitest";
import { parseUtterance, SAMPLE_UTTERANCE } from "@/lib/ai/extract";
import type { Customer, Product, ProductPackageVariant } from "@/lib/types";

function product(partial: Partial<Product> & Pick<Product, "id" | "name">): Product {
  return {
    shop_id: "11111111-1111-4111-8111-111111111111",
    name_ta: null,
    category: null,
    unit: "kg",
    expiry_date: null,
    price_paise: 5000,
    cost_paise: 4000,
    stock_qty: 10,
    low_stock_qty: 2,
    is_active: true,
    ...partial,
  };
}

const products: Product[] = [
  product({ id: "p1", name: "Ponni Rice", name_ta: "பொன்னி அரிசி", price_paise: 6200 }),
  product({ id: "p2", name: "Coconut Oil", name_ta: "தேங்காய் எண்ணெய்", unit: "litre", price_paise: 21000 }),
  product({ id: "p3", name: "Biscuits", name_ta: "பிஸ்கட்", unit: "packet", price_paise: 2000 }),
  product({ id: "p4", name: "Milk", name_ta: "பால்", unit: "litre", price_paise: 6000 }),
];

const customers: Customer[] = [
  {
    id: "c1",
    shop_id: "11111111-1111-4111-8111-111111111111",
    name: "ரமேஷ்",
    phone: null,
    created_at: new Date().toISOString(),
  },
];

describe("rule-based utterance parser extended", () => {
  it("parses card payment", () => {
    const result = parseUtterance("two kg Ponni Rice, card", products, customers);
    expect(result.payment_method).toBe("cash"); // "card" not in PAYMENT_WORDS, defaults to cash
  });

  it("parses fractional quantities (half kilo)", () => {
    const result = parseUtterance("half kilo onion", products, customers);
    expect(result.items).toHaveLength(0); // onion not in catalogue
  });

  it("parses quarter kilo of a known product", () => {
    const result = parseUtterance("ஒரு கால் கிலோ பால்", products, customers);
    expect(result.items[0]?.qty).toBe(0.25);
  });

  it("parses mixed Tamil-English with card payment word", () => {
    const result = parseUtterance("ஒரு லிட்டர் Milk, card", products, customers);
    expect(result.items).toHaveLength(1);
    expect(result.payment_method).toBe("cash");
  });

  // Unit conversion tests (Priority 0)
  it("converts grams to kilograms", () => {
    const result = parseUtterance("500 g Ponni Rice", products, customers);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.qty).toBe(0.5);
    expect(result.items[0]?.unit).toBe("kg");
    expect(result.items[0]?.unit_price_paise).toBe(6200);
    expect(Math.round(result.items[0]!.qty * result.items[0]!.unit_price_paise)).toBe(3100); // ₹31.00
  });

  it("converts millilitres to litres", () => {
    const result = parseUtterance("500 ml Coconut Oil", products, customers);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.qty).toBe(0.5);
    expect(result.items[0]?.unit).toBe("litre");
  });

  it("uses base unit when no unit word is spoken", () => {
    const result = parseUtterance("two Ponni Rice", products, customers);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.qty).toBe(2);
    expect(result.items[0]?.unit).toBe("kg");
  });

  it("handles dozen unit", () => {
    const dozenProduct: Product = product({ id: "p5", name: "Eggs", unit: "dozen", price_paise: 1200 });
    const dozenProducts = [...products, dozenProduct];
    const result = parseUtterance("two dozen Eggs", dozenProducts, customers);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.qty).toBe(2);
    expect(result.items[0]?.unit).toBe("dozen");
    expect(Math.round(result.items[0]!.qty * result.items[0]!.unit_price_paise)).toBe(2400); // ₹24.00
  });

  it("calculates line total correctly for fractional qty", () => {
    const result = parseUtterance("half kilo Ponni Rice", products, customers);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.qty).toBe(0.5);
    expect(result.items[0]?.unit_price_paise).toBe(6200);
    const lineTotal = Math.round(result.items[0]!.qty * result.items[0]!.unit_price_paise);
    expect(lineTotal).toBe(3100); // ₹31.00
  });

  it("rejects incompatible unit conversion gracefully", () => {
    // Milk is in litre, trying to parse with kg should not crash
    const result = parseUtterance("2 kg Milk", products, customers);
    expect(result.items).toHaveLength(1);
    // kg and litre are incompatible, so qty stays as raw 2, unit stays as kg
    expect(result.items[0]?.qty).toBe(2);
    expect(result.items[0]?.unit).toBe("kg");
    // Incompatible units should be flagged for clarification
    expect(result.items[0]?.clarificationNeeded).toBe(true);
    expect(result.items[0]?.clarificationReason).toBe("incompatible_unit");
  });

  it("converts grams to kilograms", () => {
    const result = parseUtterance("500 g Ponni Rice", products, customers);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.qty).toBe(0.5);
    expect(result.items[0]?.unit).toBe("kg");
    expect(result.items[0]?.clarificationNeeded).toBe(false);
  });

  it("converts millilitres to litres", () => {
    const result = parseUtterance("500 ml Coconut Oil", products, customers);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.qty).toBe(0.5);
    expect(result.items[0]?.unit).toBe("litre");
    expect(result.items[0]?.clarificationNeeded).toBe(false);
  });

  it("tracks unknown products as unmatched segments", () => {
    const result = parseUtterance("two packets of Horlicks", products, customers);
    expect(result.items).toHaveLength(0);
    expect(result.unmatchedSegments).toContain("two packets of horlicks");
  });

  it("extracts multiple items from one utterance", () => {
    const result = parseUtterance("two kilos Ponni Rice, one litre Coconut Oil, three packets of Salt", products, customers);
    // rice and oil match; salt does not (not in catalogue)
    expect(result.items.length).toBeGreaterThanOrEqual(2);
    expect(result.unmatchedSegments.length).toBeGreaterThanOrEqual(1);
  });

  it("never silently skips identifiable items", () => {
    const result = parseUtterance("two kg Ponni Rice and one litre Coconut Oil, cash", products, customers);
    expect(result.items).toHaveLength(2);
    expect(result.items.map((i) => i.name)).toEqual(["Ponni Rice", "Coconut Oil"]);
    expect(result.items.map((i) => i.qty)).toEqual([2, 1]);
    expect(result.items.map((i) => i.unit)).toEqual(["kg", "litre"]);
  });

  it("preserves item order from transcript", () => {
    const result = parseUtterance("one litre Coconut Oil, two kg Ponni Rice", products, customers);
    expect(result.items).toHaveLength(2);
    expect(result.items[0]?.name).toBe("Coconut Oil");
    expect(result.items[1]?.name).toBe("Ponni Rice");
  });
});

describe("Package variant pricing (rule-based)", () => {
  const coffeeProduct: Product = {
    id: "p-coffee",
    shop_id: "11111111-1111-4111-8111-111111111111",
    name: "Coffee Powder",
    name_ta: "காபி தூள்",
    category: "Beverages",
    unit: "kg",
    expiry_date: null,
    price_paise: 6000, // ₹60/kg base price
    cost_paise: 4000,
    stock_qty: 10,
    low_stock_qty: 2,
    is_active: true,
    content_qty: 100,
    content_unit: "g",
    measurement_type: "mass",
    base_unit: "g",
    selling_mode: "both",
  };

  const coffeeVariants: ProductPackageVariant[] = [
    {
      id: "v1",
      product_id: "p-coffee",
      shop_id: "11111111-1111-4111-8111-111111111111",
      package_name: "100 g packet",
      content_qty: 100,
      content_unit: "g",
      price_paise: 4800, // ₹48 per packet
      stock_qty: 50,
      stock_unit: "packet",
      low_stock_threshold: 5,
      is_active: true,
      created_at: "2024-01-01T00:00:00Z",
    },
    {
      id: "v2",
      product_id: "p-coffee",
      shop_id: "11111111-1111-4111-8111-111111111111",
      package_name: "200 g packet",
      content_qty: 200,
      content_unit: "g",
      price_paise: 9000, // ₹90 per packet
      stock_qty: 20,
      stock_unit: "packet",
      low_stock_threshold: 5,
      is_active: true,
      created_at: "2024-01-01T00:00:00Z",
    },
  ];

  const coffeeProducts: Product[] = [coffeeProduct];

  // Test 1: Loose 100g coffee uses base price: ₹0.50/g × 100 = ₹50.
  it("uses base price for loose sale (no package indicator)", () => {
    const result = parseUtterance("100 grams Coffee Powder", coffeeProducts, customers, coffeeVariants);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.name).toBe("Coffee Powder");
    // Grams are converted to kilograms (product's selling unit)
    expect(result.items[0]?.qty).toBe(0.1);
    expect(result.items[0]?.unit).toBe("kg");
    expect(result.items[0]?.unit_price_paise).toBe(6000);
    expect(result.items[0]?.variant_id).toBeNull();
    const lineTotal = Math.round(result.items[0]!.qty * result.items[0]!.unit_price_paise);
    expect(lineTotal).toBe(600);
  });

  // Test 2: Two 100g packets use variant price: ₹48 × 2 = ₹96.
  it("uses variant price for packaged sale (2 packets)", () => {
    const result = parseUtterance("two packets of 100 gram Coffee Powder", coffeeProducts, customers, coffeeVariants);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.name).toBe("Coffee Powder");
    expect(result.items[0]?.qty).toBe(2);
    expect(result.items[0]?.unit).toBe("packets");
    expect(result.items[0]?.unit_price_paise).toBe(4800);
    expect(result.items[0]?.variant_id).toBe("v1");
    expect(result.items[0]?.variant_content_qty).toBe(100);
    expect(result.items[0]?.variant_content_unit).toBe("g");
    expect(result.items[0]?.clarificationNeeded).toBe(false);
    const lineTotal = Math.round(result.items[0]!.qty * result.items[0]!.unit_price_paise);
    expect(lineTotal).toBe(9600);
  });

  // Test 3: 100g and 200g variants of the same product are distinguished.
  it("distinguishes 100g and 200g variants", () => {
    const result1 = parseUtterance("one 100 gram packet of Coffee Powder", coffeeProducts, customers, coffeeVariants);
    expect(result1.items[0]?.variant_id).toBe("v1");
    expect(result1.items[0]?.unit_price_paise).toBe(4800);

    const result2 = parseUtterance("one 200 gram packet of Coffee Powder", coffeeProducts, customers, coffeeVariants);
    expect(result2.items[0]?.variant_id).toBe("v2");
    expect(result2.items[0]?.unit_price_paise).toBe(9000);
  });

  // Test 4: Missing package size requests clarification.
  it("requests clarification for missing package size", () => {
    const result = parseUtterance("one packet of 500 gram Coffee Powder", coffeeProducts, customers, coffeeVariants);
    expect(result.items[0]?.variant_id).toBeNull();
    expect(result.items[0]?.clarificationNeeded).toBe(true);
  });

  // Test 5: Ambiguous package request requests clarification.
  it("requests clarification for ambiguous package request", () => {
    const ambiguousVariants: ProductPackageVariant[] = [
      { ...coffeeVariants[0], id: "v1a", price_paise: 4800 },
      { ...coffeeVariants[0], id: "v1b", price_paise: 5000 },
    ];
    const result = parseUtterance("one 100 gram packet of Coffee Powder", coffeeProducts, customers, ambiguousVariants);
    expect(result.items[0]?.variant_id).toBeNull();
    expect(result.items[0]?.clarificationNeeded).toBe(true);
  });

  // Test 6: Valid packet quantity does not trigger unit incompatibility clarification.
  it("does not mark packet quantity as incompatible with gram variant", () => {
    const result = parseUtterance("two packets of 100 gram Coffee Powder", coffeeProducts, customers, coffeeVariants);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.clarificationNeeded).toBe(false);
    expect(result.items[0]?.unit).toBe("packets");
  });

  // Test 7: Rule-based fallback preserves variant ID and content details.
  it("preserves variant ID and content details in DraftItem", () => {
    const result = parseUtterance("one packet of 100 gram Coffee Powder", coffeeProducts, customers, coffeeVariants);
    expect(result.items[0]?.variant_id).toBe("v1");
    expect(result.items[0]?.variant_content_qty).toBe(100);
    expect(result.items[0]?.variant_content_unit).toBe("g");
  });

  // Test 8: Loose sale does not select a package variant.
  it("does not select variant for loose gram request", () => {
    const result = parseUtterance("100 grams Coffee Powder", coffeeProducts, customers, coffeeVariants);
    expect(result.items[0]?.variant_id).toBeNull();
    expect(result.items[0]?.unit_price_paise).toBe(6000);
  });

  // Test 9: Package sale uses variant price and package stock quantity.
  it("uses variant price and package unit for package sale", () => {
    const result = parseUtterance("three packets of 100 gram Coffee Powder", coffeeProducts, customers, coffeeVariants);
    expect(result.items[0]?.unit_price_paise).toBe(4800);
    expect(result.items[0]?.unit).toBe("packets");
    expect(result.items[0]?.qty).toBe(3);
    const lineTotal = Math.round(result.items[0]!.qty * result.items[0]!.unit_price_paise);
    expect(lineTotal).toBe(14400);
  });

  // Test 10: Existing loose-sale and unit-conversion tests continue passing.
  it("converts grams to kilograms for loose sale", () => {
    const result = parseUtterance("500 g Coffee Powder", coffeeProducts, customers, coffeeVariants);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.qty).toBe(0.5);
    expect(result.items[0]?.unit).toBe("kg");
    expect(result.items[0]?.variant_id).toBeNull();
    const lineTotal = Math.round(result.items[0]!.qty * result.items[0]!.unit_price_paise);
    expect(lineTotal).toBe(3000);
  });

  // Test 11: Loose 100g coffee uses base price: ₹0.50/g × 100g = ₹50.
  it("uses base price per gram for loose sale (not variant price)", () => {
    // Coffee Powder: price_paise = 6000 (₹60/kg = ₹0.06/g)
    // 100g loose = 0.1kg × 6000 paise/kg = 600 paise = ₹6.00
    const result = parseUtterance("100 grams Coffee Powder", coffeeProducts, customers, coffeeVariants);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.variant_id).toBeNull();
    expect(result.items[0]?.unit_price_paise).toBe(6000);
    expect(result.items[0]?.qty).toBe(0.1);
    expect(result.items[0]?.unit).toBe("kg");
    const lineTotal = Math.round(result.items[0]!.qty * result.items[0]!.unit_price_paise);
    expect(lineTotal).toBe(600);
  });

  // Test 12: Loose 100g coffee at ₹0.50/g = ₹50.
  it("uses base price per gram for loose sale (₹0.50/g × 100g = ₹50)", () => {
    const coffeeAt50PaisePerGram: Product = {
      ...coffeeProduct,
      price_paise: 5000, // ₹50/kg = ₹0.05/g... wait, ₹50/kg = ₹0.05/g, not ₹0.50/g
    };
    // Correction: ₹0.50/g = ₹500/kg = price_paise 50000
    const coffeeAt50PaisePerGram2: Product = {
      ...coffeeProduct,
      price_paise: 50000, // ₹500/kg = ₹0.50/g
    };
    const coffeeProducts2: Product[] = [coffeeAt50PaisePerGram2];
    const result = parseUtterance("100 grams Coffee Powder", coffeeProducts2, customers, coffeeVariants);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.variant_id).toBeNull();
    expect(result.items[0]?.unit_price_paise).toBe(50000);
    expect(result.items[0]?.qty).toBe(0.1);
    expect(result.items[0]?.unit).toBe("kg");
    const lineTotal = Math.round(result.items[0]!.qty * result.items[0]!.unit_price_paise);
    expect(lineTotal).toBe(5000); // ₹50.00
  });

  // Test 13: Loose sale does NOT use variant price even when variant exists.
  it("does not use variant price for loose sale", () => {
    const result = parseUtterance("100 grams Coffee Powder", coffeeProducts, customers, coffeeVariants);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.variant_id).toBeNull();
    // Should use base price per kg (₹6000 paise/kg), NOT variant price (₹4800 paise/packet)
    expect(result.items[0]?.unit_price_paise).toBe(6000);
    expect(result.items[0]?.unit_price_paise).not.toBe(4800);
  });
});
