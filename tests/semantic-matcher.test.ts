import { describe, expect, it } from "vitest";
import { parseUtterance } from "@/lib/ai/extract";
import { phoneticSkeleton, tamilToLatin, scoreName } from "@/lib/ai/phonetic";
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

/** Mirrors the demo shop catalogue (supabase/migrations/0002_seed_demo.sql). */
const products: Product[] = [
  product({ id: "rice", name: "Ponni Rice", name_ta: "பொன்னி அரிசி", price_paise: 6200 }),
  product({ id: "rava", name: "Rava", name_ta: "ரவை", price_paise: 5500 }),
  product({ id: "coriander", name: "Coriander Powder", name_ta: "கொத்தமல்லி தூள்", price_paise: 24000 }),
  product({ id: "coconut", name: "Coconut Oil", name_ta: "தேங்காய் எண்ணெய்", unit: "litre", price_paise: 21000 }),
  product({ id: "sunflower", name: "Sunflower Oil", name_ta: "சூரியகாந்தி எண்ணெய்", unit: "litre", price_paise: 16500 }),
  product({ id: "sesame", name: "Sesame Oil", name_ta: "நல்லெண்ணெய்", unit: "litre", price_paise: 28000 }),
  product({ id: "sugar", name: "Sugar", name_ta: "சர்க்கரை", price_paise: 4800 }),
  product({ id: "milk", name: "Milk", name_ta: "பால்", unit: "litre", price_paise: 6000 }),
  product({ id: "banana", name: "Banana", name_ta: "வாழைப்பழம்", unit: "dozen", price_paise: 6000 }),
  product({ id: "butter", name: "Butter", name_ta: "வெண்ணெய்", unit: "packet", price_paise: 5800 }),
];

const customers: Customer[] = [];

describe("Tamil transliteration and phonetic keys", () => {
  it("transliterates Tamil product names", () => {
    expect(tamilToLatin("வாழைப்பழம்")).toMatch(/^vaa?zhai|^vaalai/);
    expect(tamilToLatin("பால்")).toBe("paal");
  });

  it("collapses pronunciation variants to the same skeleton", () => {
    const spoken = phoneticSkeleton("Valaipalam");
    const tamil = phoneticSkeleton("வாழைப்பழம்");
    expect(spoken).toBe(tamil);
    // The leading "va-" is often dropped in speech ("Aazhaipalam").
    expect(spoken).toContain(phoneticSkeleton("Aazhaipalam"));
  });

  it("scores obvious matches above unrelated names", () => {
    expect(scoreName("valaipalam", "வாழைப்பழம்")).toBeGreaterThan(0.9);
    expect(scoreName("horlicks", "Milk")).toBeLessThan(0.6);
  });
});

describe("Tanglish sale understanding (offline phonetic fallback)", () => {
  it("understands 'Valaipalam rendu dozen'", () => {
    const result = parseUtterance("Valaipalam rendu dozen", products, customers);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.product_id).toBe("banana");
    expect(result.items[0]?.qty).toBe(2);
    expect(result.items[0]?.unit).toBe("dozen");
    expect(result.unmatchedSegments).toHaveLength(0);
  });

  it("understands 'Aazhaipazham' as banana", () => {
    const result = parseUtterance("Aazhaipazham", products, customers);
    expect(result.items[0]?.product_id).toBe("banana");
    expect(result.items[0]?.qty).toBe(1);
  });

  it("understands 'Paalu one litre' as milk", () => {
    const result = parseUtterance("Paalu one litre", products, customers);
    expect(result.items[0]?.product_id).toBe("milk");
    expect(result.items[0]?.qty).toBe(1);
    expect(result.items[0]?.unit).toBe("litre");
  });

  it("understands 'Mallithool 100 gram' as coriander powder", () => {
    const result = parseUtterance("Mallithool 100 gram", products, customers);
    expect(result.items[0]?.product_id).toBe("coriander");
    expect(result.items[0]?.qty).toBe(0.1);
    expect(result.items[0]?.unit).toBe("kg");
  });

  it("understands 'Thengai ennai 1 litre' as coconut oil", () => {
    const result = parseUtterance("Thengai ennai 1 litre", products, customers);
    expect(result.items[0]?.product_id).toBe("coconut");
  });

  it("understands 'Seeni 2 kg' as sugar", () => {
    const result = parseUtterance("Seeni 2 kg", products, customers);
    expect(result.items[0]?.product_id).toBe("sugar");
    expect(result.items[0]?.qty).toBe(2);
  });

  it("understands 'Ravai one kg' as rava", () => {
    const result = parseUtterance("Ravai one kg", products, customers);
    expect(result.items[0]?.product_id).toBe("rava");
  });

  it("never treats the letter l inside a product name as 'litre'", () => {
    const result = parseUtterance("Valaipalam", products, customers);
    expect(result.items[0]?.clarificationNeeded).toBe(false);
    expect(result.items[0]?.unit).toBe("dozen");
  });

  it("keeps a genuinely unknown product in unmatchedSegments", () => {
    const result = parseUtterance("Horlicks", products, customers);
    expect(result.items).toHaveLength(0);
    expect(result.unmatchedSegments).toEqual(["horlicks"]);
  });

  it("asks for confirmation when several products are equally plausible", () => {
    const result = parseUtterance("oil 1 litre", products, customers);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.confidence).toBe("medium");
    expect(result.items[0]?.clarificationNeeded).toBe(true);
  });

  it("never silently drops items from a mixed Tanglish list", () => {
    const result = parseUtterance(
      "Valaipalam rendu dozen, Paalu one litre, Seeni 2 kg, Horlicks one packet",
      products,
      customers,
    );
    expect(result.items).toHaveLength(3);
    expect(result.unmatchedSegments).toHaveLength(1);
    expect(result.unmatchedSegments[0]).toContain("horlicks");
  });
});
