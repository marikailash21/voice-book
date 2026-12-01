import { describe, expect, it } from "vitest";
import { parseUtterance, SAMPLE_UTTERANCE } from "@/lib/ai/extract";
import type { Customer, Product } from "@/lib/types";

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

describe("rule-based utterance parser", () => {
  it("parses the Tamil sample with quantities and units", () => {
    const result = parseUtterance(SAMPLE_UTTERANCE, products, customers);
    expect(result.items.map((i) => i.name)).toEqual(["Ponni Rice", "Coconut Oil", "Biscuits"]);
    expect(result.items.map((i) => i.qty)).toEqual([2, 1, 5]);
    expect(result.payment_method).toBe("cash");
  });

  it("parses mixed Tamil/English with UPI", () => {
    const result = parseUtterance("two kg Ponni Rice and one Milk, UPI", products, customers);
    expect(result.items).toHaveLength(2);
    expect(result.payment_method).toBe("upi");
  });

  it("detects a credit sale and a known customer", () => {
    const result = parseUtterance("ஒரு லிட்டர் பால், ரமேஷ், கடன்", products, customers);
    expect(result.payment_method).toBe("credit");
    expect(result.customer_id).toBe("c1");
  });

  it("never invents a product that is not in the catalogue", () => {
    const result = parseUtterance("two kg gold bars", products, customers);
    expect(result.items).toHaveLength(0);
  });

  it("never invents a price: catalogue price is used", () => {
    const result = parseUtterance("ஒரு கிலோ பொன்னி அரிசி", products, customers);
    expect(result.items[0]?.unit_price_paise).toBe(6200);
  });

  it("falls back to quantity 1 when none is spoken", () => {
    const result = parseUtterance("பிஸ்கட்", products, customers);
    expect(result.items[0]?.qty).toBe(1);
  });

  it("keeps the note bounded", () => {
    const result = parseUtterance("பால் ".repeat(200), products, customers);
    expect(result.note.length).toBeLessThanOrEqual(300);
  });
});
