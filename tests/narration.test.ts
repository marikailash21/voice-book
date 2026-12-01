import { describe, expect, it } from "vitest";
import {
  buildBillNarration,
  numberToEnglishWords,
  numberToTamilWords,
  presentQuantity,
  quantityToEnglishWords,
  quantityToTamilWords,
  splitNarration,
  type NarrationLine,
} from "@/lib/narration";

const SAMPLE: NarrationLine[] = [
  { name: "Ponni Rice", name_ta: "பொன்னி அரிசி", qty: 1000, unit: "g", lineTotalPaise: 7000 },
  { name: "Wheat Flour", name_ta: "கோதுமை மாவு", qty: 500, unit: "g", lineTotalPaise: 3500 },
  { name: "Black Pepper", name_ta: "மிளகு", qty: 100, unit: "g", lineTotalPaise: 9000 },
  { name: "Butter", name_ta: "வெண்ணெய்", qty: 100, unit: "g", lineTotalPaise: 6500 },
];

describe("number words", () => {
  it("renders English cardinal numbers with Indian grouping", () => {
    expect(numberToEnglishWords(0)).toBe("zero");
    expect(numberToEnglishWords(70)).toBe("seventy");
    expect(numberToEnglishWords(260)).toBe("two hundred and sixty");
    expect(numberToEnglishWords(1050)).toBe("one thousand fifty");
    expect(numberToEnglishWords(12345)).toBe("twelve thousand three hundred and forty-five");
  });

  it("renders Tamil cardinal numbers", () => {
    expect(numberToTamilWords(70)).toBe("எழுபது");
    expect(numberToTamilWords(35)).toBe("முப்பத்தைந்து");
    expect(numberToTamilWords(100)).toBe("நூறு");
    expect(numberToTamilWords(260)).toBe("இருநூற்று அறுபது");
    expect(numberToTamilWords(1000)).toBe("ஆயிரம்");
    expect(numberToTamilWords(1500)).toBe("ஆயிரத்து ஐந்நூறு");
  });

  it("speaks colloquial fractional quantities", () => {
    expect(quantityToEnglishWords(0.5)).toBe("half");
    expect(quantityToEnglishWords(1.5)).toBe("one and a half");
    expect(quantityToEnglishWords(12)).toBe("twelve");
    expect(quantityToTamilWords(0.5)).toBe("அரை");
    expect(quantityToTamilWords(1.5)).toBe("ஒன்றரை");
    expect(quantityToTamilWords(12)).toBe("பன்னிரண்டு");
  });
});

describe("quantity presentation", () => {
  it("promotes grams and millilitres for natural speech only", () => {
    expect(presentQuantity(1000, "g")).toEqual({ qty: 1, unit: "kg" });
    expect(presentQuantity(1500, "ml")).toEqual({ qty: 1.5, unit: "litre" });
    expect(presentQuantity(500, "g")).toEqual({ qty: 500, unit: "g" });
    expect(presentQuantity(1234, "g")).toEqual({ qty: 1234, unit: "g" });
  });
});

describe("English narration", () => {
  it("narrates the sample bill naturally, in order, with totals", () => {
    const text = buildBillNarration(SAMPLE, 26000, "en");
    expect(text).toBe(
      "Your first item is Ponni Rice, one kilogram, costing seventy rupees. " +
        "The second item is Wheat Flour, five hundred grams, costing thirty-five rupees. " +
        "Next, we have Black Pepper, one hundred grams, costing ninety rupees. " +
        "The fourth item is Butter, one hundred grams, costing sixty-five rupees. " +
        "Your total bill amount is two hundred and sixty rupees. Thank you!",
    );
  });

  it("uses the edited quantity and line total, not stale data", () => {
    const edited: NarrationLine[] = [
      { name: "Ponni Rice", qty: 2, unit: "kg", lineTotalPaise: 14000 },
    ];
    const text = buildBillNarration(edited, 14000, "en");
    expect(text).toContain("two kilograms");
    expect(text).toContain("one hundred and forty rupees");
    expect(text).not.toContain("seventy rupees");
  });

  it("speaks paise when the amount is not a whole rupee", () => {
    const text = buildBillNarration(
      [{ name: "Loose Tea", qty: 1, unit: "pcs", lineTotalPaise: 2050 }],
      2050,
      "en",
    );
    expect(text).toContain("twenty rupees and fifty paise");
  });

  it("says dozen and packets naturally", () => {
    const text = buildBillNarration(
      [
        { name: "Bananas", qty: 1, unit: "dozen", lineTotalPaise: 7200 },
        { name: "Biscuits", qty: 2, unit: "packet", lineTotalPaise: 2000 },
        { name: "Eggs", qty: 12, unit: "pcs", lineTotalPaise: 8400 },
      ],
      17600,
      "en",
    );
    expect(text).toContain("one dozen");
    expect(text).toContain("two packets");
    expect(text).toContain("twelve pieces");
  });
});

describe("Tamil narration", () => {
  it("narrates the sample bill in natural spoken Tamil", () => {
    const text = buildBillNarration(SAMPLE, 26000, "ta");
    expect(text).toBe(
      "முதல் பொருள் பொன்னி அரிசி, ஒரு கிலோ, எழுபது ரூபாய். " +
        "அடுத்தது கோதுமை மாவு, ஐந்நூறு கிராம், முப்பத்தைந்து ரூபாய். " +
        "அடுத்து மிளகு, நூறு கிராம், தொண்ணூறு ரூபாய். " +
        "கடைசியாக வெண்ணெய், நூறு கிராம், அறுபத்தைந்து ரூபாய். " +
        "மொத்த பில் தொகை இருநூற்று அறுபது ரூபாய். நன்றி!",
    );
  });

  it("falls back to the English product name when no Tamil name exists", () => {
    const text = buildBillNarration(
      [{ name: "Biscuits", qty: 2, unit: "packet", lineTotalPaise: 2000 }],
      2000,
      "ta",
    );
    expect(text).toContain("Biscuits");
    expect(text).toContain("இருபது ரூபாய்");
  });

  it("speaks Tamil paise", () => {
    const text = buildBillNarration(
      [{ name: "Tea", name_ta: "தேயிலை", qty: 1, unit: "pcs", lineTotalPaise: 2050 }],
      2050,
      "ta",
    );
    expect(text).toContain("இருபது ரூபாய் ஐம்பது பைசா");
  });
});

describe("narration safety", () => {
  it("returns an empty string for an empty bill", () => {
    expect(buildBillNarration([], 0, "en")).toBe("");
  });

  it("does not mutate the bill data", () => {
    const snapshot = JSON.stringify(SAMPLE);
    buildBillNarration(SAMPLE, 26000, "en");
    buildBillNarration(SAMPLE, 26000, "ta");
    expect(JSON.stringify(SAMPLE)).toBe(snapshot);
  });

  it("splits long narration into TTS-safe chunks without losing text", () => {
    const text = buildBillNarration(SAMPLE, 26000, "en");
    const chunks = splitNarration(text, 120);
    expect(chunks.length).toBeGreaterThan(1);
    chunks.forEach((chunk) => expect(chunk.length).toBeLessThanOrEqual(120));
    expect(chunks.join(" ").replace(/\s+/g, " ")).toBe(text.replace(/\s+/g, " "));
  });
});
