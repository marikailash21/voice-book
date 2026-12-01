import type { Customer, DraftItem, Product, ProductPackageVariant } from "@/lib/types";
import { matchProductsWithGemini } from "@/lib/ai/gemini";
import { NUMBER_WORDS, PAYMENT_WORDS, TANGLISH_SYNONYMS } from "@/lib/ai/lexicon";
import {
  convertUnit,
  convertQtyToBaseUnit,
  detectUnit,
  getUnitInfo,
  unitsAreCompatible,
} from "@/lib/ai/units";
import {
  findSemanticProducts,
  SEMANTIC_HIGH,
  SEMANTIC_MEDIUM,
  stripFillers,
} from "@/lib/ai/phonetic";
import { getCatalogueRateByName } from "@/lib/ai/catalogue";

export type RuleResult = {
  items: DraftItem[];
  payment_method: "cash" | "upi" | "credit";
  customer_id: string | null;
  note: string;
  unmatchedSegments: string[];
};

type ProductMatch = { product: Product; confidence: "high" | "medium"; matchedVia: NonNullable<DraftItem["matchedVia"]> };

function splitSegments(text: string): string[] {
  return text.split(/[,;\n]+|\s+(?:and|&|மற்றும்)\s+/i).map(s => s.trim()).filter(Boolean);
}

function findQty(segment: string): number | null {
  const numeric = segment.match(/(?:^|\s)(\d+(?:\.\d+)?)(?=\s|$)/);
  if (numeric) return Number(numeric[1]);
  const tokens = segment.toLowerCase().match(/[a-zA-Z\u0B80-\u0BFF]+/g) ?? [];
  for (const [i, token] of tokens.entries()) {
    if (NUMBER_WORDS[token] !== undefined) {
      const next = tokens[i + 1];
      if (next && (next === "கால்" || next === "கால")) return NUMBER_WORDS[token]! * 0.25;
      return NUMBER_WORDS[token]!;
    }
    if (token === "கால்" || token === "quarter") return 0.25;
    if (token === "அரை" || token === "half") return 0.5;
  }
  return null;
}

function findProductLocal(segment: string, products: Product[]): ProductMatch | null {
  const cleaned = stripFillers(segment);
  const words = cleaned.split(/\s+/).filter(Boolean);
  const candidates = products.map(product => {
    const names = [product.name, product.name_ta ?? ""];
    const exact = names.some(name => {
      const n = normalize(name);
      return n && normalize(segment).includes(n);
    });
    const score = Math.max(0, ...names.map(name => findSemanticProducts(cleaned, [{ ...product, name }]).find(x => x.product.id === product.id)?.score ?? 0));
    const synonymHit = words.some(word => {
      const synonym = TANGLISH_SYNONYMS[word];
      return synonym && names.some(name => normalize(name).includes(synonym));
    });
    return { product, exact, score, synonymHit };
  }).sort((a,b) => Number(b.exact) - Number(a.exact) || Number(b.synonymHit) - Number(a.synonymHit) || b.score - a.score);
  const best = candidates[0];
  if (!best || (!best.exact && !best.synonymHit && best.score < SEMANTIC_MEDIUM)) return null;
  const tied = candidates.filter(candidate => candidate.product.id !== best.product.id && candidate.score >= SEMANTIC_MEDIUM && Math.abs(candidate.score - best.score) < 0.03);
  return { product: best.product, confidence: tied.length ? "medium" : best.exact || best.score >= SEMANTIC_HIGH ? "high" : "medium", matchedVia: best.exact ? "exact" : best.synonymHit ? "semantic" : "phonetic" };
}

function findCustomer(text: string, customers: Customer[]): Customer | undefined {
  return customers.find(customer => normalize(text).includes(normalize(customer.name)));
}

function detectPayment(text: string): "cash" | "upi" | "credit" {
  const normalized = normalize(text);
  if (PAYMENT_WORDS.credit.some(word => normalized.includes(normalize(word)))) return "credit";
  if (PAYMENT_WORDS.upi.some(word => normalized.includes(normalize(word)))) return "upi";
  return "cash";
}

export async function matchProduct(spoken: string, products: Product[], _geminiAvailable = false): Promise<ProductMatch | { product: null; confidence: "low"; matchedVia: "none" }> {
  return findProductLocal(spoken, products) ?? { product: null, confidence: "low", matchedVia: "none" };
}


export { UNIT_WORDS } from "@/lib/ai/lexicon";
export { convertUnit, detectUnit, unitsAreCompatible } from "@/lib/ai/units";

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[“”"']/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Normalize piece-related unit words to "pcs" when the product is sold by pieces. */
function normalizePieceUnit(unit: string, productUnit: string): string | null {
  const u = unit.toLowerCase();
  if (productUnit === "pcs" || productUnit === "piece") {
    if (["pc", "pcs", "piece", "pieces", "px", "x"].includes(u)) {
      return "pcs";
    }
  }
  return null;
}

/** Package-count unit words that indicate the owner is buying whole packages, not loose quantity. */
const PACKAGE_COUNT_WORDS: Record<string, true> = {
  packet: true,
  packets: true,
  pkt: true,
  pkts: true,
  பாக்கெட்: true,
  pouch: true,
  pouches: true,
  bag: true,
  bags: true,
  பை: true,
  bottle: true,
  bottles: true,
  பாட்டில்: true,
  box: true,
  boxes: true,
  பாக்ஸ்: true,
  tin: true,
  tins: true,
  jar: true,
  jars: true,
};

/** True when the segment explicitly requests whole packages (e.g. "2 packets of 100g coffee"). */
function indicatesPackage(segment: string): boolean {
  const tokens = segment.toLowerCase().match(/[a-zA-Z\u0B80-\u0BFF]+/g) ?? [];
  return tokens.some((t) => PACKAGE_COUNT_WORDS[t] === true);
}

/** Returns the package count spoken before a package-count word (e.g. "two" in "two packets"). */
function findPackageCount(segment: string): number {
  const tokens = segment.toLowerCase().match(/[a-z0-9\u0B80-\u0BFF]+/g) ?? [];
  const pkgIdx = tokens.findIndex((t) => PACKAGE_COUNT_WORDS[t] === true);
  if (pkgIdx <= 0) return 1;
  const prev = tokens[pkgIdx - 1];
  const digit = Number(prev);
  if (Number.isFinite(digit) && digit > 0) return digit;
  const wordValue = NUMBER_WORDS[prev];
  if (wordValue !== undefined) return wordValue;
  return 1;
}

type BuildItemOptions = {
  product: Product;
  segment: string;
  confidence: "high" | "medium";
  matchedVia: NonNullable<DraftItem["matchedVia"]>;
  variant?: ProductPackageVariant;
}

function buildItem({
  product,
  segment,
  confidence,
  matchedVia,
  variant,
}: BuildItemOptions): DraftItem {
  const detectedUnit = detectUnit(segment);
  const normalizedUnit = normalizePieceUnit(detectedUnit ?? "", product.unit);
  const effectiveUnit = normalizedUnit || detectedUnit || "";
  const rawQty = findQty(segment) ?? 1;

  let finalQty = rawQty;
  let finalUnit = variant?.content_unit ?? product.unit;
  const baseUnit = product.base_unit || product.unit;
  let clarificationNeeded = confidence === "medium";
  let clarificationReason: string | undefined = clarificationNeeded
    ? "low_confidence"
    : undefined;

  if (detectedUnit) {
    const detectedBase = getUnitInfo(effectiveUnit)?.base;
    const isPackageCount =
      variant && detectedBase !== null && detectedBase === variant.stock_unit;

    if (isPackageCount) {
      finalQty = findPackageCount(segment);
      finalUnit = detectedUnit;
    } else {
      const converted = convertUnit(rawQty, effectiveUnit, finalUnit);
      if (converted !== null) {
        finalQty = converted;
      } else {
        finalQty = rawQty;
        finalUnit = detectedUnit;
        clarificationNeeded = true;
        clarificationReason = "incompatible_unit";
      }
    }
  }

  // Compute unit price: variant price for packaged sales, base price per base
  // unit for loose sales. Never use the package price as a loose-unit price.
  let unitPricePaise: number;
  if (variant) {
    unitPricePaise = variant.price_paise;
  } else {
    const basePricePaise = Number(product.base_price_paise);
    if (!Number.isFinite(basePricePaise) || basePricePaise <= 0) {
      // Fall back to catalogue rate by product name, then product price_paise
      const catalogueRate = getCatalogueRateByName(product.name);
      unitPricePaise = product.price_paise > 0 ? product.price_paise : catalogueRate !== null ? catalogueRate * 100 : product.price_paise;
    } else {
      unitPricePaise = basePricePaise * 100; // Stored as rupees per base unit; sale math uses paise
    }
  }

  return {
    product_id: product.id,
    name: product.name,
    name_ta: product.name_ta,
    spoken: segment,
    qty: Math.round(finalQty * 1000) / 1000,
    unit_price_paise: unitPricePaise,
    unit: finalUnit,
    variant_id: variant?.id ?? null,
    variant_content_qty: variant ? variant.content_qty : null,
    variant_content_unit: variant ? variant.content_unit : null,
    clarificationNeeded,
    clarificationReason,
    confidence,
    matchedVia,
  };
}

export function parseUtterance(
  transcript: string,
  products: Product[],
  customers: Customer[],
  variants?: ProductPackageVariant[],
): RuleResult {
  const text = normalize(transcript);
  const segments = splitSegments(text);

  const items: DraftItem[] = [];
  const unmatchedSegments: string[] = [];

  for (const segment of segments) {
    const match = findProductLocal(segment, products);
    if (!match) {
      unmatchedSegments.push(segment);
      continue;
    }

    let variant: ProductPackageVariant | undefined;
    const wantsPackage =
      match.product.content_qty &&
      match.product.content_unit &&
      indicatesPackage(segment);
    if (wantsPackage && variants) {
      const numericParts = segment.match(/\d+(?:\.\d+)?/g) ?? [];
      const spokenContentQty = numericParts.length > 1 ? Number(numericParts[numericParts.length - 1]) : findQty(segment);
      const variantList = variants.filter(
        (v) =>
          v.product_id === match.product.id &&
          spokenContentQty !== null &&
          v.content_qty === spokenContentQty &&
          v.content_unit === match.product.content_unit,
      );
      if (variantList.length === 1) {
        variant = variantList[0];
      } else if (variantList.length > 1) {
        variant = undefined;
      }
    }

    items.push(
      buildItem({
        product: match.product,
        segment,
        confidence: match.confidence,
        matchedVia: match.matchedVia,
        variant,
      }),
    );
  }

  const customer = findCustomer(text, customers);

  return {
    items,
    payment_method: detectPayment(text),
    customer_id: customer?.id ?? null,
    note: transcript.trim().slice(0, 300),
    unmatchedSegments,
  };
}

export async function parseUtteranceAsync(
  transcript: string,
  products: Product[],
  customers: Customer[],
  variants?: ProductPackageVariant[],
  _geminiAvailable: boolean = false,
): Promise<RuleResult> {
  return parseUtterance(transcript, products, customers, variants);
}

export const SAMPLE_UTTERANCE =
  "ரெண்டு கிலோ பொன்னி அரிசி, ஒரு லிட்டர் தேங்காய் எண்ணெய், அஞ்சு பாக்கெட் பிஸ்கட் — கேஷ்";


