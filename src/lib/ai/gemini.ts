import { serverEnv } from "@/lib/env";
import type { Customer, DraftItem, Product, ProductPackageVariant } from "@/lib/types";
import { UNIT_WORDS } from "@/lib/ai/lexicon";
import { convertUnit } from "@/lib/ai/units";
import {
  findSemanticProducts,
  SEMANTIC_HIGH,
  SEMANTIC_MEDIUM,
} from "@/lib/ai/phonetic";

export class AiUnavailable extends Error {
  code: "quota" | "unavailable" | "not_configured";
  constructor(code: "quota" | "unavailable" | "not_configured", message?: string) {
    super(message ?? code);
    this.code = code;
  }
}

/**
 * Model chain.
 *
 * The Flash-Lite models are fast and have a generous free allowance, so they
 * are tried first. `gemini-3.8-flash` is the strongest interpreter but its free
 * tier allows only ~20 requests/day, so it is the last resort (and can be
 * pinned first with `GEMINI_MODEL`).
 */
const DEFAULT_MODELS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.8-flash"];

function modelChain(): string[] {
  const configured = (process.env.GEMINI_MODEL ?? "").trim();
  return [...new Set([configured, ...DEFAULT_MODELS].filter(Boolean))];
}

const modelCooldownUntil = new Map<string, number>();
const COOLDOWN_MS = 5 * 60 * 1000;

function endpointFor(model: string): string {
  return `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
}

async function callModel(model: string, body: unknown, timeoutMs: number): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${endpointFor(model)}?key=${encodeURIComponent(serverEnv.geminiKey)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
      cache: "no-store",
    });

    if (res.status === 429) throw new AiUnavailable("quota", `${model} quota`);
    if (!res.ok) throw new AiUnavailable("unavailable", `${model} HTTP ${res.status}`);

    const json = await res.json();
    const candidate = json?.candidates?.[0];
    if (candidate?.finishReason === "MAX_TOKENS") {
      throw new AiUnavailable("unavailable", "response truncated");
    }
    const text = candidate?.content?.parts?.[0]?.text;
    if (typeof text !== "string") throw new AiUnavailable("unavailable", "empty response");
    return text;
  } catch (err) {
    if (err instanceof AiUnavailable) throw err;
    throw new AiUnavailable("unavailable", (err as Error).message);
  } finally {
    clearTimeout(timer);
  }
}

/** Call Gemini, trying each model in the chain until one answers. */
async function callGeminiDetailed(
  body: unknown,
  timeoutMs = 8000,
): Promise<{ text: string; model: string }> {
  if (!serverEnv.geminiKey) throw new AiUnavailable("not_configured");

  let sawQuota = false;
  let lastError: AiUnavailable | null = null;

  for (const model of modelChain()) {
    const until = modelCooldownUntil.get(model) ?? 0;
    if (until > Date.now()) {
      if (lastError === null) lastError = new AiUnavailable("quota", `${model} cooling down`);
      continue;
    }
    try {
      const text = await callModel(model, body, timeoutMs);
      return { text, model };
    } catch (err) {
      if (!(err instanceof AiUnavailable)) throw err;
      if (err.code === "not_configured") throw err;
      lastError = err;
      if (err.code === "quota") sawQuota = true;
      modelCooldownUntil.set(model, Date.now() + COOLDOWN_MS);
    }
  }

  throw new AiUnavailable(sawQuota ? "quota" : "unavailable", lastError?.message);
}

export async function callGemini(body: unknown, timeoutMs = 20000): Promise<string> {
  return (await callGeminiDetailed(body, timeoutMs)).text;
}

// ---------------------------------------------------------------------------
// Sale extraction
// ---------------------------------------------------------------------------

const EXTRACTION_SCHEMA = {
  type: "OBJECT",
  properties: {
    items: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          spoken: { type: "STRING" },
          product_id: { type: "STRING", nullable: true },
          variant_id: { type: "STRING", nullable: true },
          name: { type: "STRING" },
          name_ta: { type: "STRING", nullable: true },
          qty: { type: "NUMBER" },
          unit: { type: "STRING", nullable: true },
          confidence: { type: "STRING", enum: ["high", "medium", "low"] },
          reason: { type: "STRING", nullable: true },
        },
        required: ["spoken", "name", "qty", "confidence"],
      },
    },
    unmatched: { type: "ARRAY", items: { type: "STRING" } },
    payment_method: { type: "STRING", enum: ["cash", "upi", "card", "credit"] },
    customer_name: { type: "STRING", nullable: true },
    note: { type: "STRING", nullable: true },
  },
  required: ["items", "payment_method"],
};

export type Extracted = {
  items: DraftItem[];
  payment_method: "cash" | "upi" | "credit";
  customer_id: string | null;
  note: string;
  unmatchedSegments: string[];
  /** Which Gemini model produced the interpretation (null for fallbacks). */
  model: string | null;
};

function normalize(text: string) {
  return text.toLowerCase().trim();
}

function normalizeConfidence(value: unknown): "high" | "medium" | "low" {
  return value === "high" || value === "medium" || value === "low" ? value : "low";
}

function normalizeUnitWord(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const token = raw.trim().toLowerCase();
  if (!token) return undefined;
  if (UNIT_WORDS[token]) return token;
  const singular = token.replace(/s$/, "");
  if (UNIT_WORDS[singular]) return singular;
  const aliases: Record<string, string> = {
    grams: "g", gram: "g", gms: "g", gm: "g",
    kilograms: "kg", kilogram: "kg", kgs: "kg", kilo: "kg",
    litres: "litre", liters: "litre", liter: "litre", ltr: "litre", ltrs: "litre", l: "litre",
    millilitres: "ml", milliliters: "ml", mls: "ml",
    packets: "packet", pkt: "packet", pkts: "packet",
    pieces: "pcs", piece: "pcs", pc: "pcs", pcs: "pcs",
    dozens: "dozen",
  };
  return aliases[token] ?? token;
}

const EXTRACTION_SYSTEM = [
  "You are the listening brain of a Tamil Nadu kirana shop billing app.",
  "The owner speaks naturally in Tamil, English, Tanglish (Tamil in Latin letters), or a mix, with regional accents and pronunciation variations.",
  "Understand the MEANING and map each spoken item to the shop catalogue.",
  "",
  "Interpretation rules:",
  "- Transliterate and interpret phonetics rather than exact spelling. For example Valaipalam / Vaazhaipalam / Aazhaipazham all mean வாழைப்பழம் (Banana); Paalu = பால் (Milk); Mallithool = மல்லித்தூள் (Coriander powder); Thengai ennai = தேங்காய் எண்ணெய் (Coconut oil); Seeni = சீனி (Sugar); Ravai = ரவை (Rava).",
  "- Generalise this to unfamiliar words and pronunciations. Do not rely only on those examples.",
  "- Translate between Tamil and English meanings in both directions.",
  "- Use ONLY products in the supplied catalogue. product_id must be copied exactly from the catalogue, or null.",
  "- variant_id must be copied exactly from the catalogue variants listed, or null.",
  "- Never invent product ids, prices, stock, package sizes or categories.",
  "- If the intended product is clearly in the catalogue, set product_id and confidence high.",
  "- If it is probably in the catalogue but ambiguous, set the best product_id and confidence medium.",
  "- If it is not in the catalogue, set product_id null, put the intended English name in name, the intended Tamil name in name_ta, and confidence low. Still return the item.",
  "- NEVER drop a spoken item. Phrases you cannot understand at all go in unmatched.",
  "- qty is the number the owner said (decimals allowed: 0.5, 0.25).",
  "- unit is the spoken unit normalised to one of: g, kg, ml, litre, packet, pcs, dozen. Use null when no unit was spoken.",
  "- Do not return prices; the application reads the catalogue price.",
  "- payment_method is cash unless the speaker says UPI, card, credit or account.",
  "- Keep spoken as the exact phrase for that item.",
].join("\n");

const extractionCache = new Map<string, { at: number; value: Extracted }>();
const CACHE_TTL_MS = 5 * 60 * 1000;
const CACHE_MAX = 40;

function hash(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  }
  return (h >>> 0).toString(36);
}

function cacheKey(transcript: string, products: Product[], shopId?: string): string {
  return `${shopId ?? "shop"}:${hash(transcript)}:${hash(
    products.map((p) => `${p.id}:${p.price_paise}:${p.unit}:${p.content_qty ?? ""}:${p.content_unit ?? ""}`).join(","),
  )}`;
}

export async function extractWithGemini(
  transcript: string,
  products: Product[],
  customers: Customer[],
  shopId?: string,
  variants?: ProductPackageVariant[],
): Promise<Extracted> {
  const key = cacheKey(transcript, products, shopId);
  const cached = extractionCache.get(key);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.value;

  // Build a map from product_id to its variants for lookup after Gemini returns.
  const variantsByProduct = new Map<string, ProductPackageVariant[]>();
  for (const v of variants ?? []) {
    const list = variantsByProduct.get(v.product_id) ?? [];
    list.push(v);
    variantsByProduct.set(v.product_id, list);
  }

  const catalogue = products.map((p) => ({
    id: p.id,
    name: p.name,
    tamil: p.name_ta,
    category: p.category,
    unit: p.unit,
    content_qty: p.content_qty ?? null,
    content_unit: p.content_unit ?? null,
    variants: (variantsByProduct.get(p.id) ?? []).map((v) => ({
      id: v.id,
      package_name: v.package_name,
      content_qty: v.content_qty,
      content_unit: v.content_unit,
      price_paise: v.price_paise,
    })),
  }));

  const user = JSON.stringify({
    transcript,
    catalogue,
    customers: customers.map((c) => ({ id: c.id, name: c.name })),
  });

  const { text, model } = await callGeminiDetailed({
    systemInstruction: { parts: [{ text: EXTRACTION_SYSTEM }] },
    contents: [{ role: "user", parts: [{ text: user }] }],
    generationConfig: {
      temperature: 0.1,
      maxOutputTokens: 1024,
      responseMimeType: "application/json",
      responseSchema: EXTRACTION_SCHEMA,
    },
  });

  let parsed: any;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new AiUnavailable("unavailable", "invalid JSON");
  }

  const byId = new Map(products.map((p) => [p.id, p]));
  const byVariantId = new Map<string, ProductPackageVariant>();
  for (const v of variants ?? []) {
    byVariantId.set(v.id, v);
  }
  const items: DraftItem[] = [];
  const unmatchedSegments = Array.isArray(parsed?.unmatched)
    ? parsed.unmatched.filter((s: unknown) => typeof s === "string").map((s: string) => s.trim()).filter(Boolean)
    : [];

  for (const raw of Array.isArray(parsed?.items) ? parsed.items : []) {
    const spoken = String(raw?.spoken ?? raw?.name ?? "").trim();
    const qtyValue = Number(raw?.qty);
    const qty = Number.isFinite(qtyValue) && qtyValue > 0 ? qtyValue : 1;

    let product = typeof raw?.product_id === "string" ? byId.get(raw.product_id) ?? null : null;
    let confidence = normalizeConfidence(raw?.confidence);
    let matchedVia: DraftItem["matchedVia"] = product ? "gemini" : "none";

    // Gemini could not resolve the id (or returned an id outside the
    // catalogue): try the offline phonetic matcher on the spoken phrase.
    if (!product) {
      const scored = findSemanticProducts(spoken || String(raw?.name ?? ""), products);
      const top = scored[0];
      if (top && top.score >= SEMANTIC_HIGH) {
        product = top.product;
        confidence = "high";
        matchedVia = "phonetic";
      } else if (top && top.score >= SEMANTIC_MEDIUM) {
        product = top.product;
        confidence = "medium";
        matchedVia = "phonetic";
      }
    }

    const spokenUnit = normalizeUnitWord(raw?.unit);

    if (!product) {
      // Preserve the unknown item so the owner can add it or remove it.
      items.push({
        product_id: null,
        name: String(raw?.name ?? spoken ?? "Item").slice(0, 80),
        name_ta: typeof raw?.name_ta === "string" ? raw.name_ta : null,
        spoken,
        qty: Math.round(qty * 1000) / 1000,
        unit_price_paise: 0,
        unit: spokenUnit ?? "pcs",
        clarificationNeeded: true,
        clarificationReason: "not_in_catalogue",
        confidence: "low",
        matchedVia: "none",
      });
      continue;
    }

    let finalQty = qty;
    let finalUnit = product.unit;
    let clarificationNeeded = confidence === "medium";
    let clarificationReason: string | undefined = clarificationNeeded
      ? "low_confidence"
      : undefined;

    // Resolve the selected package variant (if any) and use its price.
    let variant: ProductPackageVariant | null = null;
    if (raw?.variant_id) {
      const found = byVariantId.get(raw.variant_id);
      if (found) {
        variant = found;
      }
    }
    if (variant) {
      finalUnit = variant.content_unit;
      if (spokenUnit && spokenUnit !== variant.content_unit) {
        const converted = convertUnit(qty, spokenUnit, variant.content_unit);
        if (converted !== null) {
          finalQty = converted;
        } else {
          clarificationNeeded = true;
          clarificationReason = "incompatible_unit";
        }
      }
    } else if (spokenUnit && spokenUnit !== product.unit) {
      const converted = convertUnit(qty, spokenUnit, product.unit);
      if (converted !== null) {
        finalQty = converted;
        finalUnit = product.unit;
      } else {
        finalQty = qty;
        finalUnit = spokenUnit;
        clarificationNeeded = true;
        clarificationReason = "incompatible_unit";
      }
    }

    items.push({
      product_id: product.id,
      name: product.name,
      name_ta: product.name_ta,
      spoken: spoken || product.name,
      qty: Math.round(finalQty * 1000) / 1000,
      // Price always comes from the catalogue: variant price if a variant
      // was selected, otherwise the product base price.
      unit_price_paise: variant ? variant.price_paise : product.price_paise,
      unit: finalUnit,
      variant_id: variant ? variant.id : null,
      variant_content_qty: variant ? variant.content_qty : null,
      variant_content_unit: variant ? variant.content_unit : null,
      clarificationNeeded,
      clarificationReason,
      confidence,
      matchedVia,
    });
  }

  const customerName = parsed?.customer_name ? normalize(String(parsed.customer_name)) : null;
  const customer =
    (customerName && customers.find((c) => normalize(c.name) === customerName)) || null;

  const method = ["cash", "upi", "credit"].includes(parsed?.payment_method)
    ? (parsed.payment_method as "cash" | "upi" | "credit")
    : "cash";

  const result: Extracted = {
    items,
    payment_method: method,
    customer_id: customer?.id ?? null,
    note: transcript.slice(0, 300),
    unmatchedSegments,
    model,
  };

  extractionCache.set(key, { at: Date.now(), value: result });
  if (extractionCache.size > CACHE_MAX) {
    const oldest = [...extractionCache.entries()].sort((a, b) => a[1].at - b[1].at)[0];
    if (oldest) extractionCache.delete(oldest[0]);
  }

  return result;
}

/**
 * Answer a business question strictly from pre-computed facts.
 * The model never sees the database and cannot invent numbers.
 */
export async function answerWithGemini(question: string, facts: unknown): Promise<string> {
  const system = [
    "You are a bookkeeping assistant for a small Indian shop.",
    "Answer ONLY using the JSON facts provided. Never invent numbers.",
    "If the facts do not contain the answer, say so plainly.",
    "Use Indian rupee formatting. Keep it to 1-3 short sentences.",
    "If cost_missing is true, never state a profit or margin figure; say the cost data is missing.",
    "Never call gross margin 'profit' without saying it is an estimate that excludes other costs.",
    "Reply in the language of the question (Tamil or English).",
  ].join(" ");

  return callGemini({
    systemInstruction: { parts: [{ text: system }] },
    contents: [
      {
        role: "user",
        parts: [{ text: `FACTS:\n${JSON.stringify(facts)}\n\nQUESTION: ${question}` }],
      },
    ],
    generationConfig: { temperature: 0.1, maxOutputTokens: 1024 },
  });
}

/**
 * Semantic product matching via Gemini (single pair).
 * Gemini must choose only from actual catalogue candidates — it cannot invent
 * product ids or prices.
 */
const MATCH_PRODUCT_SCHEMA = {
  type: "OBJECT",
  properties: {
    match: {
      type: "OBJECT",
      properties: {
        product_id: { type: "STRING", nullable: true },
        name: { type: "STRING" },
        confidence: { type: "STRING", enum: ["high", "medium", "low"] },
        reason: { type: "STRING" },
      },
      required: ["product_id", "name", "confidence", "reason"],
    },
  },
  required: ["match"],
};

export async function matchProductsWithGemini(
  spokenName: string,
  products: Product[],
): Promise<{
  product: Product | null;
  confidence: "high" | "medium" | "low";
  matchReason: string;
}> {
  if (products.length === 0) {
    return { product: null, confidence: "low", matchReason: "Empty catalogue" };
  }

  const catalogue = products.map((p) => ({
    id: p.id,
    name: p.name,
    tamil: p.name_ta,
    unit: p.unit,
    category: p.category,
  }));

  const system = [
    "You are a product matching assistant for a small Indian shop.",
    "Match the spoken product name to the best catalogue candidate.",
    "The shop owner may speak in Tamil, English, or Tanglish (Tamil written in English letters).",
    "Consider pronunciation variations, spelling variations, and regional accents.",
    "Return only JSON matching the schema.",
    "Choose ONLY from the provided catalogue candidates. Never invent product IDs.",
    "If no candidate is a reasonable match, set product_id to null and confidence to 'low'.",
    "If multiple candidates are similar, choose the best one and explain why.",
  ].join(" ");

  const user = JSON.stringify({ spokenName, catalogue });

  try {
    const text = await callGemini({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts: [{ text: user }] }],
      generationConfig: {
        temperature: 0.1,
        maxOutputTokens: 1024,
        responseMimeType: "application/json",
        responseSchema: MATCH_PRODUCT_SCHEMA,
      },
    });

    let parsed: any;
    try {
      parsed = JSON.parse(text);
    } catch {
      return { product: null, confidence: "low", matchReason: "Invalid Gemini response" };
    }

    const match = parsed?.match;
    if (!match || typeof match.product_id !== "string" || match.product_id === null) {
      return { product: null, confidence: "low", matchReason: "No match found" };
    }

    const product = products.find((p) => p.id === match.product_id);
    if (!product) {
      return { product: null, confidence: "low", matchReason: "Catalogue product not found" };
    }

    const confidence = ["high", "medium", "low"].includes(match.confidence)
      ? match.confidence
      : "low";

    return {
      product,
      confidence,
      matchReason: typeof match.reason === "string" ? match.reason : "Semantic match",
    };
  } catch {
    return { product: null, confidence: "low", matchReason: "Gemini unavailable" };
  }
}
