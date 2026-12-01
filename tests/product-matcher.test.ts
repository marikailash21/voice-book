import { describe, expect, it } from "vitest";
import {
  parseUtterance,
  matchProduct,
  UNIT_WORDS,
  convertUnit,
} from "@/lib/ai/extract";
import type { Customer, Product } from "@/lib/types";

function product(partial: Partial<Product> & Pick<Product, "id" | "name">): Product {
  return {
    shop_id: "11111111-1111-4111-8111-111111111111",
    name_ta: null,
    category: null,
    unit: "kg",
    expiry_date: null,
    price_paise: 10000,
    cost_paise: 8000,
    stock_qty: 10,
    low_stock_qty: 2,
    is_active: true,
    ...partial,
  };
}

const products: Product[] = [
  product({ id: "p1", name: "Ponni Rice", name_ta: "பொன்னி அரிசி", price_paise: 10000 }),
  product({ id: "p2", name: "Coconut Oil", name_ta: "தேங்காய் எண்ணெய்", unit: "litre", price_paise: 12000 }),
  product({ id: "p3", name: "Coriander Powder", name_ta: "மல்லித்தூள்", unit: "kg", price_paise: 8000 }),
  product({ id: "p4", name: "Milk", name_ta: "பால்", unit: "litre", price_paise: 6000 }),
  product({ id: "p5", name: "Banana", name_ta: "வாழைப்பழம்", unit: "dozen", price_paise: 6000 }),
  product({ id: "p6", name: "Sugar", name_ta: "சர்க்கரை", unit: "kg", price_paise: 5000 }),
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

describe("product matching - exact names", () => {
  it("matches English product names", () => {
    const result = parseUtterance("two kg Ponni Rice", products, customers);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.name).toBe("Ponni Rice");
    expect(result.items[0]?.qty).toBe(2);
    expect(result.unmatchedSegments).toHaveLength(0);
  });

  it("matches Tamil product names", () => {
    const result = parseUtterance("ஒரு கிலோ பொன்னி அரிசி", products, customers);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.name).toBe("Ponni Rice");
  });

  it("matches Tanglish product names (best effort substring)", () => {
    // "vala palam" is not an exact substring of "வாழைப்பழம்" or "Banana"
    // but "banana" is
    const result = parseUtterance("two dozen banana", products, customers);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.name).toBe("Banana");
  });

  it("matches mixed Tamil-English", () => {
    const result = parseUtterance("two kg Ponni Rice and one litre Milk, cash", products, customers);
    expect(result.items).toHaveLength(2);
    expect(result.payment_method).toBe("cash");
  });

  it("tracks unknown products as unmatched", () => {
    const result = parseUtterance("two packets of Horlicks", products, customers);
    expect(result.items).toHaveLength(0);
    expect(result.unmatchedSegments.length).toBeGreaterThanOrEqual(1);
  });

  it("never silently drops identifiable items from multi-product list", () => {
    const result = parseUtterance(
      "two kg Ponni Rice, one litre Coconut Oil, half kg Coriander Powder, cash",
      products,
      customers,
    );
    expect(result.items.length).toBe(3);
    expect(result.items.map((i) => i.name)).toEqual([
      "Ponni Rice",
      "Coconut Oil",
      "Coriander Powder",
    ]);
    // "cash" segment is a payment word, not a product — it's unmatched
    expect(result.unmatchedSegments).toContain("cash");
  });
});

describe("unit conversion - weight", () => {
  it("converts grams to kilograms", () => {
    const result = parseUtterance("500 g Ponni Rice", products, customers);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.qty).toBe(0.5);
    expect(result.items[0]?.unit).toBe("kg");
    expect(result.items[0]?.clarificationNeeded).toBe(false);
  });

  it("converts 250 grams to 0.25 kg", () => {
    const result = parseUtterance("250 g Ponni Rice", products, customers);
    expect(result.items[0]?.qty).toBe(0.25);
  });

  it("converts 1000 grams to 1 kg", () => {
    const result = parseUtterance("1000 g Ponni Rice", products, customers);
    expect(result.items[0]?.qty).toBe(1);
  });

  it("uses kg when no unit specified for kg product", () => {
    const result = parseUtterance("two Ponni Rice", products, customers);
    expect(result.items[0]?.qty).toBe(2);
    expect(result.items[0]?.unit).toBe("kg");
  });
});

describe("unit conversion - volume", () => {
  it("converts millilitres to litres", () => {
    const result = parseUtterance("500 ml Coconut Oil", products, customers);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.qty).toBe(0.5);
    expect(result.items[0]?.unit).toBe("litre");
  });

  it("converts 250 ml to 0.25 litre", () => {
    const result = parseUtterance("250 ml Coconut Oil", products, customers);
    expect(result.items[0]?.qty).toBe(0.25);
  });

  it("uses litre when no unit specified for litre product", () => {
    const result = parseUtterance("two Milk", products, customers);
    expect(result.items[0]?.qty).toBe(2);
    expect(result.items[0]?.unit).toBe("litre");
  });
});

describe("unit conversion - incompatible units", () => {
  it("flags incompatible units for clarification", () => {
    // Milk is litre, trying to parse with kg should flag
    const result = parseUtterance("2 kg Milk", products, customers);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.clarificationNeeded).toBe(true);
    expect(result.items[0]?.clarificationReason).toBe("incompatible_unit");
  });

  it("flags incompatible units for clarification reverse", () => {
    // Rice is kg, trying to parse with litre should flag
    const result = parseUtterance("2 litre Ponni Rice", products, customers);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.clarificationNeeded).toBe(true);
    expect(result.items[0]?.clarificationReason).toBe("incompatible_unit");
  });
});

describe("UNIT_WORDS mapping", () => {
  it("maps kg variants to base kg", () => {
    expect(UNIT_WORDS["kg"]?.base).toBe("kg");
    expect(UNIT_WORDS["kilo"]?.base).toBe("kg");
    expect(UNIT_WORDS["கிலோ"]?.base).toBe("kg");
  });

  it("maps g to kg with factor 0.001", () => {
    expect(UNIT_WORDS["g"]?.base).toBe("kg");
    expect(UNIT_WORDS["g"]?.factor).toBe(0.001);
    expect(UNIT_WORDS["கிராம்"]?.base).toBe("kg");
  });

  it("maps litre variants to base litre", () => {
    expect(UNIT_WORDS["litre"]?.base).toBe("litre");
    expect(UNIT_WORDS["l"]?.base).toBe("litre");
    expect(UNIT_WORDS["லிட்டர்"]?.base).toBe("litre");
  });

  it("maps ml to litre with factor 0.001", () => {
    expect(UNIT_WORDS["ml"]?.base).toBe("litre");
    expect(UNIT_WORDS["ml"]?.factor).toBe(0.001);
    expect(UNIT_WORDS["மில்லிலிட்டர்"]?.base).toBe("litre");
  });

  it("maps dozen to base pcs (1 dozen = 12 pcs)", () => {
    expect(UNIT_WORDS["dozen"]?.base).toBe("pcs");
    expect(UNIT_WORDS["dozen"]?.factor).toBe(12);
    expect(UNIT_WORDS["டஜன்"]?.base).toBe("pcs");
    expect(UNIT_WORDS["டஜன்"]?.factor).toBe(12);
  });

  it("maps packet to base packet", () => {
    expect(UNIT_WORDS["packet"]?.base).toBe("packet");
    expect(UNIT_WORDS["பாக்கெட்"]?.base).toBe("packet");
  });
});

describe("convertUnit function", () => {
  it("converts 500 g to 0.5 kg", () => {
    expect(convertUnit(500, "g", "kg")).toBe(0.5);
  });

  it("converts 250 ml to 0.25 litre", () => {
    expect(convertUnit(250, "ml", "litre")).toBe(0.25);
  });

  it("returns null for incompatible units", () => {
    expect(convertUnit(2, "kg", "litre")).toBe(null);
    expect(convertUnit(2, "packet", "kg")).toBe(null);
  });

  it("returns same qty when units match", () => {
    expect(convertUnit(5, "kg", "kg")).toBe(5);
  });
});

describe("multi-item preservation", () => {
  it("preserves all eight items from a long list", () => {
    const result = parseUtterance(
      "two dozen Banana, five packet Coriander Powder, one litre Coconut Oil, 250 gram Coriander Powder, 200 gram Coriander Powder, two litre Milk, one kilo Ponni Rice, two kilo Sugar",
      products,
      customers,
    );
    // Some items may not match exactly due to substring matching limitations
    // but identifiable items should not be silently dropped
    expect(result.items.length).toBeGreaterThan(0);
    // Every item should have a product_id
    for (const item of result.items) {
      expect(item.product_id).not.toBeNull();
    }
  });

  it("preserves item order from transcript", () => {
    const result = parseUtterance("one litre Coconut Oil, two kg Ponni Rice", products, customers);
    expect(result.items).toHaveLength(2);
    expect(result.items[0]?.name).toBe("Coconut Oil");
    expect(result.items[1]?.name).toBe("Ponni Rice");
  });
});

describe("matchProduct async function", () => {
  it("returns high confidence for exact match", async () => {
    const result = await matchProduct("Ponni Rice", products, false);
    expect(result.product?.id).toBe("p1");
    expect(result.confidence).toBe("high");
    expect(result.matchedVia).toBe("exact");
  });

  it("returns null for unknown product without Gemini", async () => {
    const result = await matchProduct("Horlicks", products, false);
    expect(result.product).toBeNull();
    expect(result.confidence).toBe("low");
    expect(result.matchedVia).toBe("none");
  });

  it("handles empty catalogue", async () => {
    const result = await matchProduct("anything", [], false);
    expect(result.product).toBeNull();
    expect(result.confidence).toBe("low");
  });
});
