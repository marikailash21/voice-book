/**
 * VoiceBook — AI-assisted product configuration.
 *
 * Uses the existing Gemini infrastructure (no new provider) to suggest
 * product configuration: category, measurement type, base unit, selling
 * method, selling unit, package variants with names, content quantities
 * and units.
 *
 * CRITICAL: AI suggestions are NEVER saved automatically. The shopkeeper
 * must review and confirm every value. AI never invents actual stock,
 * cost, or selling price — those are always left blank for the shopkeeper
 * to enter.
 */

import { callGemini, AiUnavailable } from "@/lib/ai/gemini";
import type { Product } from "@/lib/types";

/** Schema for AI product configuration suggestions. */
const PRODUCT_SETUP_SCHEMA = {
  type: "OBJECT",
  properties: {
    name: { type: "STRING" },
    name_ta: { type: "STRING", nullable: true },
    category: { type: "STRING" },
    measurement_type: { type: "STRING", enum: ["mass", "volume", "count"] },
    base_unit: { type: "STRING", enum: ["g", "ml", "pcs"] },
    selling_mode: { type: "STRING", enum: ["loose", "packaged", "both"] },
    selling_unit: { type: "STRING" },
    price_per_base_unit_suggestion: { type: "STRING", nullable: true },
    stock_entry_prompt: { type: "STRING" },
    variants: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          package_name: { type: "STRING" },
          content_qty: { type: "NUMBER" },
          content_unit: { type: "STRING" },
          stock_unit: { type: "STRING" },
          price_paise_suggestion: { type: "STRING", nullable: true },
        },
        required: ["package_name", "content_qty", "content_unit", "stock_unit"],
      },
    },
  },
  required: ["name", "category", "measurement_type", "base_unit", "selling_mode", "selling_unit", "variants"],
};

const PRODUCT_SETUP_SYSTEM = [
  "You are an AI assistant helping a Tamil Nadu kirana shop owner set up products in their billing app.",
  "Given a product name (in Tamil, English, or Tanglish), suggest a complete product configuration.",
  "",
  "Suggest these fields (all are suggestions only — the shopkeeper confirms or edits each):",
  "- name: canonical product name in English",
  "- name_ta: product name in Tamil script",
  "- category: grocery category (e.g. Rice, Dairy, Oils, Spices, Provisions)",
  "- measurement_type: mass (weight), volume (liquid), or count (pieces)",
  "- base_unit: g for mass, ml for volume, pcs for count",
  "- selling_mode: loose (sell any quantity), packaged (sell only fixed packs), or both",
  "- selling_unit: the unit the owner sells in (kg, litre, pcs, packet, bag, bottle, box, tray, dozen, …)",
  "- variants: suggested package variants with name, content quantity, content unit, stock unit",
  "",
  "Variant examples:",
  "- Rice: { package_name: \"1 kg bag\", content_qty: 1, content_unit: \"kg\", stock_unit: \"bag\" }",
  "- Milk: { package_name: \"500 ml packet\", content_qty: 500, content_unit: \"ml\", stock_unit: \"packet\" }",
  "- Eggs: { package_name: \"6-piece tray\", content_qty: 6, content_unit: \"pcs\", stock_unit: \"tray\" }",
  "- Cooking oil: { package_name: \"1 litre bottle\", content_qty: 1, content_unit: \"litre\", stock_unit: \"bottle\" }",
  "",
  "RULES — NEVER BREAK THESE:",
  "1. Never invent actual stock quantities — leave stock blank for the shopkeeper.",
  "2. Never invent actual selling prices — price_paise_suggestion may be null; the shopkeeper enters prices.",
  "3. Never invent actual costs — cost is always blank.",
  "4. content_unit must match measurement_type: mass→g/kg, volume→ml/litre, count→pcs/dozen.",
  "5. If selling_mode is \"loose\", variants may be empty.",
  "6. If selling_mode is \"packaged\" or \"both\", provide at least one variant.",
  "7. Do not duplicate variant names.",
  "8. Reply in the same language as the product name.",
].join("\n");

export type AIProductSuggestion = {
  name: string;
  name_ta: string | null;
  category: string;
  measurement_type: "mass" | "volume" | "count";
  base_unit: "g" | "ml" | "pcs";
  selling_mode: "loose" | "packaged" | "both";
  selling_unit: string;
  price_per_base_unit_suggestion: string | null;
  stock_entry_prompt: string;
  variants: Array<{
    package_name: string;
    content_qty: number;
    content_unit: string;
    stock_unit: string;
    price_paise_suggestion: string | null;
  }>;
};

/**
 * Generate AI-assisted product configuration suggestions.
 * Returns suggestions only — nothing is saved automatically.
 * Throws AiUnavailable if Gemini is not configured.
 */
export async function suggestProductConfiguration(
  productName: string,
  lang: "ta" | "en" = "en",
): Promise<AIProductSuggestion> {
  if (typeof window === "undefined") {
    throw new AiUnavailable("unavailable", "Server-side AI product setup not supported");
  }

  const user = JSON.stringify({
    product_name: productName,
    lang,
  });

  const text = await callGemini({
    systemInstruction: { parts: [{ text: PRODUCT_SETUP_SYSTEM }] },
    contents: [{ role: "user", parts: [{ text: user }] }],
    generationConfig: {
      temperature: 0.2,
      maxOutputTokens: 2048,
      responseMimeType: "application/json",
      responseSchema: PRODUCT_SETUP_SCHEMA,
    },
  });

  let parsed: any;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new AiUnavailable("unavailable", "Invalid AI response");
  }

  return {
    name: String(parsed.name ?? productName),
    name_ta: typeof parsed.name_ta === "string" ? parsed.name_ta : null,
    category: String(parsed.category ?? "General"),
    measurement_type: ["mass", "volume", "count"].includes(parsed.measurement_type)
      ? parsed.measurement_type
      : "count",
    base_unit: ["g", "ml", "pcs"].includes(parsed.base_unit) ? parsed.base_unit : "pcs",
    selling_mode: ["loose", "packaged", "both"].includes(parsed.selling_mode)
      ? parsed.selling_mode
      : "both",
    selling_unit: String(parsed.selling_unit ?? "pcs"),
    price_per_base_unit_suggestion:
      typeof parsed.price_per_base_unit_suggestion === "string"
        ? parsed.price_per_base_unit_suggestion
        : null,
    stock_entry_prompt: String(parsed.stock_entry_prompt ?? "Please enter current stock."),
    variants: Array.isArray(parsed.variants)
      ? parsed.variants.map((v: any) => ({
          package_name: String(v.package_name ?? "Variant"),
          content_qty: Number.isFinite(Number(v.content_qty)) && Number(v.content_qty) > 0
            ? Number(v.content_qty)
            : 1,
          content_unit: String(v.content_unit ?? "pcs"),
          stock_unit: String(v.stock_unit ?? "packet"),
          price_paise_suggestion:
            typeof v.price_paise_suggestion === "string"
              ? v.price_paise_suggestion
              : null,
        }))
      : [],
  };
}
