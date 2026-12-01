/**
 * VoiceBook — unit recognition and proportional conversion.
 *
 * Single source of truth for unit words. `detectUnit` matches whole tokens
 * only: the old substring check treated the letter "l" inside "valaipalam"
 * as "litre", which silently corrupted quantities.
 */

import { UNIT_WORDS } from "@/lib/ai/lexicon";

export function getUnitInfo(unit: string): { base: string; factor: number } | null {
  return UNIT_WORDS[unit] ?? null;
}

/**
 * Convert a quantity from one unit to another within the same group.
 * Returns null when the units belong to different groups.
 */
export function convertUnit(qty: number, fromUnit: string, toUnit: string): number | null {
  if (fromUnit === toUnit) return qty;
  const from = getUnitInfo(fromUnit);
  const to = getUnitInfo(toUnit);
  if (!from || !to) return null;
  if (from.base !== to.base) return null;
  return (qty * from.factor) / to.factor;
}

/** True when two units belong to the same proportional group. */
export function unitsAreCompatible(unitA: string, unitB: string): boolean {
  const a = getUnitInfo(unitA);
  const b = getUnitInfo(unitB);
  return Boolean(a && b && a.base === b.base);
}

/**
 * Convert a quantity to the group's base unit (kg, litre, pcs, packet, dozen).
 * Kept for callers that only need the base quantity.
 */
export function convertQtyToBaseUnit(
  qty: number,
  fromUnit: string,
  baseUnit: string,
): number | null {
  const from = getUnitInfo(fromUnit);
  const base = getUnitInfo(baseUnit);
  if (!from || !base) return null;
  if (from.base !== base.base) return null;
  // qty → group base (kg/litre) → requested base unit.
  return (qty * from.factor) / base.factor;
}

const UNIT_TOKEN_RE = /[a-zA-Z\u0B80-\u0BFF]+/g;

function tokenize(text: string): string[] {
  return text.toLowerCase().match(UNIT_TOKEN_RE) ?? [];
}

/**
 * Detect a unit word in a text segment using whole-token matching.
 * Returns the canonical unit key (e.g. "kg", "g", "dozen") or null.
 *
 * Handles attached forms such as "500g", "2kg", "250ml" because the tokenizer
 * extracts the alphabetic part of the token.
 */
export function detectUnit(text: string): string | null {
  const tokens = tokenize(text);
  const found = tokens.filter((token) => Boolean(UNIT_WORDS[token]));
  if (found.length === 0) return null;
  // Prefer the longest unit word ("kilograms" over "kg").
  return found.sort((a, b) => b.length - a.length)[0] ?? null;
}
