/**
 * Bill narration — turns the CURRENT bill into natural spoken sentences.
 *
 * Pure functions only: this module never mutates the bill, never recalculates
 * prices, and never calls a network service. It accepts the already-computed
 * line totals and grand total from the Sales screen.
 */

export type NarrationLang = "en" | "ta";

export type NarrationLine = {
  name: string;
  name_ta?: string | null;
  qty: number;
  unit: string;
  /** Current line total in paise, already computed by the bill. */
  lineTotalPaise: number;
};

// ---------------------------------------------------------------------------
// English numbers
// ---------------------------------------------------------------------------

const EN_ONES = [
  "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine",
  "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen",
  "seventeen", "eighteen", "nineteen",
];

const EN_TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

function enBelow100(n: number): string {
  if (n < 20) return EN_ONES[n] ?? String(n);
  const tens = Math.floor(n / 10);
  const ones = n % 10;
  return `${EN_TENS[tens]}${ones ? `-${EN_ONES[ones]}` : ""}`;
}

function enBelow1000(n: number): string {
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  if (hundreds === 0) return enBelow100(rest);
  return `${EN_ONES[hundreds]} hundred${rest ? ` and ${enBelow100(rest)}` : ""}`;
}

/** Indian grouping (thousand → lakh) — sufficient for shop bills. */
export function numberToEnglishWords(value: number): string {
  const n = Math.max(0, Math.round(value));
  if (n < 1000) return enBelow1000(n);
  if (n < 100000) {
    const thousands = Math.floor(n / 1000);
    const rest = n % 1000;
    return `${enBelow1000(thousands)} thousand${rest ? ` ${enBelow1000(rest)}` : ""}`;
  }
  const lakhs = Math.floor(n / 100000);
  const rest = n % 100000;
  return `${enBelow1000(lakhs)} lakh${rest ? ` ${numberToEnglishWords(rest)}` : ""}`;
}

/** Quantity words with colloquial fractions. */
export function quantityToEnglishWords(qty: number): string {
  if (qty === 0.5) return "half";
  if (qty === 0.25) return "quarter";
  if (qty === 0.75) return "three quarters";
  if (qty === 1.5) return "one and a half";
  if (qty === 2.5) return "two and a half";
  if (Number.isInteger(qty)) return numberToEnglishWords(qty);
  const [whole, fraction] = String(qty).split(".");
  const fractionWords = (fraction ?? "").split("").map((d) => EN_ONES[Number(d)] ?? d).join(" ");
  const wholeWords = Number(whole) ? `${numberToEnglishWords(Number(whole))} point` : "point";
  return `${wholeWords} ${fractionWords}`.trim();
}

// ---------------------------------------------------------------------------
// Tamil numbers
// ---------------------------------------------------------------------------

const TA_ONES = [
  "பூஜ்யம்", "ஒன்று", "இரண்டு", "மூன்று", "நான்கு", "ஐந்து", "ஆறு", "ஏழு",
  "எட்டு", "ஒன்பது", "பத்து", "பதினொன்று", "பன்னிரண்டு", "பதிமூன்று",
  "பதிநான்கு", "பதினைந்து", "பதினாறு", "பதினேழு", "பதினெட்டு", "பத்தொன்பது",
];

const TA_TENS: Record<number, { plain: string; joined: string }> = {
  20: { plain: "இருபது", joined: "இருபத்து" },
  30: { plain: "முப்பது", joined: "முப்பத்து" },
  40: { plain: "நாற்பது", joined: "நாற்பத்து" },
  50: { plain: "ஐம்பது", joined: "ஐம்பத்து" },
  60: { plain: "அறுபது", joined: "அறுபத்து" },
  70: { plain: "எழுபது", joined: "எழுபத்து" },
  80: { plain: "எண்பது", joined: "எண்பத்து" },
  90: { plain: "தொண்ணூறு", joined: "தொண்ணூற்று" },
};

const TA_HUNDREDS: Record<number, { plain: string; joined: string }> = {
  1: { plain: "நூறு", joined: "நூற்று" },
  2: { plain: "இருநூறு", joined: "இருநூற்று" },
  3: { plain: "முந்நூறு", joined: "முந்நூற்று" },
  4: { plain: "நானூறு", joined: "நானூற்று" },
  5: { plain: "ஐந்நூறு", joined: "ஐந்நூற்று" },
  6: { plain: "அறுநூறு", joined: "அறுநூற்று" },
  7: { plain: "எழுநூறு", joined: "எழுநூற்று" },
  8: { plain: "எண்ணூறு", joined: "எண்ணூற்று" },
  9: { plain: "தொள்ளாயிரம்", joined: "தொள்ளாயிரத்து" },
};

const TA_VOWEL_SIGNS: Record<string, string> = {
  "அ": "", "ஆ": "ா", "இ": "ி", "ஈ": "ீ", "உ": "ு", "ஊ": "ூ",
  "எ": "ெ", "ஏ": "ே", "ஐ": "ை", "ஒ": "ொ", "ஓ": "ோ", "ஔ": "ௌ",
};

/**
 * Tamil sandhi for tens + ones: "முப்பத்து" + "ஐந்து" → "முப்பத்தைந்து".
 * When the ones word starts with an independent vowel, the stem's final "ு"
 * is dropped and the vowel becomes a combining sign on the preceding letter.
 */
function joinTamilTens(stem: string, onesWord: string): string {
  const sign = TA_VOWEL_SIGNS[onesWord[0] ?? ""];
  if (sign === undefined || !stem.endsWith("ு")) return `${stem} ${onesWord}`;
  return `${stem.slice(0, -1)}${sign}${onesWord.slice(1)}`;
}

function taBelow100(n: number): string {
  if (n <= 19) return TA_ONES[n] ?? String(n);
  const tens = Math.floor(n / 10) * 10;
  const ones = n % 10;
  const entry = TA_TENS[tens];
  if (!entry) return String(n);
  return ones ? joinTamilTens(entry.joined, TA_ONES[ones] ?? String(ones)) : entry.plain;
}

function taBelow1000(n: number): string {
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  if (hundreds === 0) return taBelow100(rest);
  const entry = TA_HUNDREDS[hundreds];
  if (!entry) return String(n);
  return rest ? `${entry.joined} ${taBelow100(rest)}` : entry.plain;
}

/** Tamil cardinal words for shop-bill amounts (0 – 99,999). */
export function numberToTamilWords(value: number): string {
  const n = Math.max(0, Math.round(value));
  if (n < 1000) return taBelow1000(n);
  if (n < 100000) {
    const thousands = Math.floor(n / 1000);
    const rest = n % 1000;
    const thousandWord = thousands === 1 ? "ஆயிரம்" : `${taBelow1000(thousands)} ஆயிரம்`;
    if (!rest) return thousandWord;
    const joined = thousands === 1 ? "ஆயிரத்து" : thousandWord.replace("ஆயிரம்", "ஆயிரத்து");
    return `${joined} ${taBelow1000(rest)}`;
  }
  return n.toLocaleString("ta-IN");
}

export function quantityToTamilWords(qty: number): string {
  if (qty === 1) return "ஒரு";
  if (qty === 0.5) return "அரை";
  if (qty === 0.25) return "கால்";
  if (qty === 0.75) return "முக்கால்";
  if (qty === 1.5) return "ஒன்றரை";
  if (qty === 2.5) return "இரண்டரை";
  if (Number.isInteger(qty)) return numberToTamilWords(qty);
  const fixed = String(qty);
  return fixed.replace(".", " புள்ளி ");
}

// ---------------------------------------------------------------------------
// Units
// ---------------------------------------------------------------------------

const UNIT_WORDS_EN: Record<string, [string, string]> = {
  g: ["gram", "grams"],
  gm: ["gram", "grams"],
  kg: ["kilogram", "kilograms"],
  kgs: ["kilogram", "kilograms"],
  ml: ["millilitre", "millilitres"],
  l: ["litre", "litres"],
  litre: ["litre", "litres"],
  liter: ["litre", "litres"],
  litres: ["litre", "litres"],
  pcs: ["piece", "pieces"],
  pc: ["piece", "pieces"],
  piece: ["piece", "pieces"],
  packet: ["packet", "packets"],
  pkt: ["packet", "packets"],
  dozen: ["dozen", "dozen"],
  bottle: ["bottle", "bottles"],
  box: ["box", "boxes"],
  bag: ["bag", "bags"],
  sachet: ["sachet", "sachets"],
  cover: ["cover", "covers"],
  tin: ["tin", "tins"],
  jar: ["jar", "jars"],
};

const UNIT_WORDS_TA: Record<string, string> = {
  g: "கிராம்",
  gm: "கிராம்",
  kg: "கிலோ",
  kgs: "கிலோ",
  ml: "மில்லி லிட்டர்",
  l: "லிட்டர்",
  litre: "லிட்டர்",
  liter: "லிட்டர்",
  litres: "லிட்டர்",
  pcs: "பீஸ்",
  pc: "பீஸ்",
  piece: "பீஸ்",
  packet: "பாக்கெட்",
  pkt: "பாக்கெட்",
  dozen: "டஜன்",
  bottle: "பாட்டில்",
  box: "பாக்ஸ்",
  bag: "பேக்",
  sachet: "சாச்செட்",
  cover: "கவர்",
  tin: "டின்",
  jar: "ஜார்",
};

/**
 * Presentation-only quantity normalisation: 1000 g reads as 1 kg, 1500 ml as
 * 1.5 litre. Purely cosmetic for speech — the bill itself is untouched.
 */
export function presentQuantity(qty: number, unit: string): { qty: number; unit: string } {
  const u = (unit || "pcs").toLowerCase();
  if ((u === "g" || u === "gm") && qty >= 1000) {
    const converted = qty / 1000;
    if (Math.abs(converted * 100 - Math.round(converted * 100)) < 1e-9) {
      return { qty: Math.round(converted * 100) / 100, unit: "kg" };
    }
  }
  if (u === "ml" && qty >= 1000) {
    const converted = qty / 1000;
    if (Math.abs(converted * 100 - Math.round(converted * 100)) < 1e-9) {
      return { qty: Math.round(converted * 100) / 100, unit: "litre" };
    }
  }
  return { qty, unit: u };
}

function englishUnit(qty: number, unit: string): string {
  const pair = UNIT_WORDS_EN[unit] ?? [unit, unit];
  return qty === 1 ? pair[0] : pair[1];
}

function tamilUnit(unit: string): string {
  return UNIT_WORDS_TA[unit] ?? unit;
}

// ---------------------------------------------------------------------------
// Money
// ---------------------------------------------------------------------------

function moneyToEnglishWords(paise: number): string {
  const rupees = Math.floor(paise / 100);
  const rest = Math.round(paise % 100);
  const rupeeText = `${numberToEnglishWords(rupees)} ${rupees === 1 ? "rupee" : "rupees"}`;
  return rest > 0 ? `${rupeeText} and ${numberToEnglishWords(rest)} paise` : rupeeText;
}

function moneyToTamilWords(paise: number): string {
  const rupees = Math.floor(paise / 100);
  const rest = Math.round(paise % 100);
  const rupeeText = `${rupees === 1 ? "ஒரு" : numberToTamilWords(rupees)} ரூபாய்`;
  return rest > 0 ? `${rupeeText} ${numberToTamilWords(rest)} பைசா` : rupeeText;
}

// ---------------------------------------------------------------------------
// Narration
// ---------------------------------------------------------------------------

function englishLineName(line: NarrationLine): string {
  return line.name;
}

function tamilLineName(line: NarrationLine): string {
  return line.name_ta?.trim() || line.name;
}

const EN_ORDINALS = [
  "first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth",
  "ninth", "tenth",
];

export function buildBillNarration(
  lines: NarrationLine[],
  totalPaise: number,
  lang: NarrationLang,
): string {
  const usable = lines.filter((line) => line.qty > 0 && (line.name ?? "").trim().length > 0);
  if (usable.length === 0) return "";

  if (lang === "ta") {
    const sentences = usable.map((line, index) => {
      const { qty, unit } = presentQuantity(line.qty, line.unit);
      const qtyText = quantityToTamilWords(qty);
      const unitText = tamilUnit(unit);
      const amount = moneyToTamilWords(Math.round(line.lineTotalPaise));
      const name = tamilLineName(line);
      const opener =
        index === 0
          ? "முதல் பொருள்"
          : index === usable.length - 1
            ? "கடைசியாக"
            : index === 1
              ? "அடுத்தது"
              : "அடுத்து";
      return `${opener} ${name}, ${qtyText} ${unitText}, ${amount}.`;
    });
    sentences.push(`மொத்த பில் தொகை ${moneyToTamilWords(Math.round(totalPaise))}.`);
    sentences.push("நன்றி!");
    return sentences.join(" ");
  }

  const sentences = usable.map((line, index) => {
    const { qty, unit } = presentQuantity(line.qty, line.unit);
    const qtyText = quantityToEnglishWords(qty);
    const unitText = englishUnit(qty, unit);
    const amount = moneyToEnglishWords(Math.round(line.lineTotalPaise));
    const name = englishLineName(line);
    const ordinal = EN_ORDINALS[index] ?? `number ${index + 1}`;
    const opener =
      index === 0
        ? `Your ${ordinal} item is`
        : index === 2
          ? "Next, we have"
          : `The ${ordinal} item is`;
    return `${opener} ${name}, ${qtyText} ${unitText}, costing ${amount}.`;
  });
  sentences.push(`Your total bill amount is ${moneyToEnglishWords(Math.round(totalPaise))}.`);
  sentences.push("Thank you!");
  return sentences.join(" ");
}

/** Split narration at sentence boundaries so no TTS request is truncated. */
export function splitNarration(text: string, maxChars = 280): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const sentences = clean.match(/[^.!?]+[.!?]+|[^.!?]+$/g)?.map((s) => s.trim()).filter(Boolean) ?? [clean];
  const chunks: string[] = [];
  let current = "";
  for (const sentence of sentences) {
    if (!current) {
      current = sentence;
    } else if (current.length + 1 + sentence.length <= maxChars) {
      current = `${current} ${sentence}`;
    } else {
      chunks.push(current);
      current = sentence;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}
