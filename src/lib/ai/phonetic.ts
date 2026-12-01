/**
 * VoiceBook — offline phonetic matcher.
 *
 * Gemini is the primary interpreter. This module is the *fallback* used when
 * Gemini is unavailable or its free-tier quota is exhausted. It generalises
 * over pronunciation rather than relying on a product dictionary:
 *
 *   1. Tamil script is transliterated to Latin letters.
 *   2. Both sides are reduced to a coarse phonetic form and a consonant
 *      skeleton (so "Vaazhaipalam", "Valaipalam" and "Aazhaipazham" all
 *      collapse to the same key).
 *   3. Spoken words are scored against every catalogue name using skeleton
 *      equality/containment plus edit-distance and bigram similarity.
 *
 * Product facts (ids, prices, stock) still come only from the catalogue.
 */

import type { Product } from "@/lib/types";
import {
  FILLER_WORDS,
  NUMBER_WORDS,
  TANGLISH_SYNONYMS,
  UNIT_WORDS,
} from "@/lib/ai/lexicon";

const TAMIL_INDEPENDENT: Record<string, string> = {
  அ: "a", ஆ: "aa", இ: "i", ஈ: "ii", உ: "u", ஊ: "uu",
  எ: "e", ஏ: "ee", ஐ: "ai", ஒ: "o", ஓ: "oo", ஔ: "au",
};

const TAMIL_CONSONANTS: Record<string, string> = {
  க: "k", ங: "ng", ச: "s", ஞ: "nj", ட: "t", ண: "n", த: "t", ந: "n",
  ப: "p", ம: "m", ய: "y", ர: "r", ல: "l", வ: "v", ழ: "l", ள: "l",
  ற: "r", ன: "n", ஜ: "j", ஷ: "sh", ஸ: "s", ஹ: "h", ஶ: "sh",
};

const TAMIL_VOWEL_SIGNS: Record<string, string> = {
  "ா": "aa", "ி": "i", "ீ": "ii", "ு": "u", "ூ": "uu",
  "ெ": "e", "ே": "ee", "ை": "ai", "ொ": "o", "ோ": "oo", "ௌ": "au",
};

const TAMIL_DIGITS: Record<string, string> = {
  "௦": "0", "௧": "1", "௨": "2", "௩": "3", "௪": "4",
  "௫": "5", "௬": "6", "௭": "7", "௮": "8", "௯": "9",
};

const VIRAMA = "்";

/** Transliterate Tamil script into a rough Latin form (other characters pass through). */
export function tamilToLatin(input: string): string {
  let out = "";
  const chars = Array.from(input);
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i]!;
    if (TAMIL_INDEPENDENT[ch]) {
      out += TAMIL_INDEPENDENT[ch];
      continue;
    }
    const consonant = TAMIL_CONSONANTS[ch];
    if (consonant) {
      let vowel = "a";
      const next = chars[i + 1];
      if (next === VIRAMA) {
        vowel = "";
        i++;
      } else if (next && TAMIL_VOWEL_SIGNS[next]) {
        vowel = TAMIL_VOWEL_SIGNS[next]!;
        i++;
      }
      out += consonant + vowel;
      continue;
    }
    if (TAMIL_VOWEL_SIGNS[ch]) {
      out += TAMIL_VOWEL_SIGNS[ch];
      continue;
    }
    if (ch === VIRAMA) continue;
    out += TAMIL_DIGITS[ch] ?? ch;
  }
  return out;
}

const PHONETIC_RULES: Array<[RegExp, string]> = [
  [/zh/g, "l"],
  [/sh/g, "s"],
  [/ch/g, "s"],
  [/th/g, "t"],
  [/dh/g, "t"],
  [/ph/g, "p"],
  [/bh/g, "b"],
  [/kh/g, "k"],
  [/gh/g, "k"],
  [/ck/g, "k"],
  [/qu/g, "k"],
  [/x/g, "ks"],
  [/z/g, "s"],
  [/w/g, "v"],
  [/q/g, "k"],
  [/c/g, "k"],
  [/aa/g, "a"],
  [/ee/g, "i"],
  [/ii/g, "i"],
  [/oo/g, "u"],
  [/uu/g, "u"],
  [/ei/g, "ai"],
  [/ay/g, "ai"],
  [/ey/g, "ai"],
  [/ou/g, "au"],
];

/** Coarse phonetic spelling: transliterate, fold digraphs/vowel length, collapse doubles. */
export function phoneticFull(input: string): string {
  let text = /[\u0B80-\u0BFF]/.test(input) ? tamilToLatin(input) : input;
  text = text.toLowerCase().replace(/[^a-z]/g, "");
  for (const [re, to] of PHONETIC_RULES) text = text.replace(re, to);
  return text.replace(/(.)\1+/g, "$1");
}

/** Consonant skeleton used for robust cross-script comparison. */
export function phoneticSkeleton(input: string): string {
  return phoneticFull(input).replace(/[aeiou]/g, "");
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      row[j] = Math.min(row[j - 1]! + 1, prev[j]! + 1, prev[j - 1]! + cost);
    }
    prev = row;
  }
  return prev[b.length]!;
}

function bigrams(text: string): string[] {
  const result: string[] = [];
  for (let i = 0; i < text.length - 1; i++) result.push(text.slice(i, i + 2));
  return result;
}

function diceCoefficient(a: string, b: string): number {
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;
  const pool = [...bigrams(b)];
  let hits = 0;
  for (const gram of bigrams(a)) {
    const index = pool.indexOf(gram);
    if (index !== -1) {
      hits++;
      pool.splice(index, 1);
    }
  }
  return (2 * hits) / (a.length - 1 + b.length - 1);
}

/**
 * Similarity between one spoken phrase and one catalogue name, in [0, 1].
 */
export function scoreName(spoken: string, candidate: string): number {
  const s = phoneticFull(spoken);
  const c = phoneticFull(candidate);
  if (!s || !c) return 0;

  if (s === c) return 1;

  const sk = phoneticSkeleton(s);
  const ck = phoneticSkeleton(c);
  if (sk && ck && sk === ck) return 0.98;
  if (sk.length >= 3 && ck.includes(sk)) return 0.92;
  if (ck.length >= 3 && sk.includes(ck)) return 0.9;

  const maxLen = Math.max(s.length, c.length);
  const fullScore = Math.max(diceCoefficient(s, c), 1 - levenshtein(s, c) / maxLen) * 0.88;

  if (!sk || !ck) return fullScore;
  const keyLen = Math.max(sk.length, ck.length);
  const keyScore = Math.max(diceCoefficient(sk, ck), 1 - levenshtein(sk, ck) / keyLen) * 0.94;
  return Math.max(fullScore, keyScore);
}

/** Remove quantity, unit and filler words so only product identity remains. */
export function stripFillers(text: string): string {
  const tokens = text
    .toLowerCase()
    .split(/[^a-z0-9\u0B80-\u0BFF]+/)
    .filter(Boolean);
  const kept = tokens.filter((token) => {
    if (/^\d+(?:\.\d+)?$/.test(token)) return false;
    if (FILLER_WORDS.has(token)) return false;
    if (UNIT_WORDS[token]) return false;
    if (NUMBER_WORDS[token] !== undefined) return false;
    return true;
  });
  return kept.join(" ");
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Expand colloquial words into catalogue-friendly English variants.
 * Returns the original text plus one variant per replaced synonym.
 */
export function synonymVariants(text: string): string[] {
  const variants = new Set<string>([text]);
  let current = ` ${text.toLowerCase()} `;
  for (const [word, replacement] of Object.entries(TANGLISH_SYNONYMS)) {
    if (word.length < 3) continue;
    const re = new RegExp(escapeRegExp(word), "g");
    const replaced = current.replace(re, ` ${replacement} `);
    if (replaced !== current) {
      current = replaced;
      variants.add(current.replace(/\s+/g, " ").trim());
    }
  }
  return [...variants];
}

export type ScoredProduct = { product: Product; score: number };

/** Score every catalogue product against a spoken phrase. */
export function findSemanticProducts(spoken: string, products: Product[]): ScoredProduct[] {
  const cleaned = stripFillers(spoken);
  if (cleaned.length < 2) return [];

  const variants = synonymVariants(cleaned);
  const scored: ScoredProduct[] = [];

  for (const product of products) {
    const candidates = [product.name, product.name_ta].filter(Boolean) as string[];
    let best = 0;
    for (const variant of variants) {
      for (const candidate of candidates) {
        best = Math.max(best, scoreName(variant, candidate));
        const tokens = candidate
          .split(/[^a-zA-Z\u0B80-\u0BFF]+/)
          .filter((token) => token.length >= 3);
        for (const token of tokens) {
          best = Math.max(best, scoreName(variant, token) * 0.97);
        }
      }
    }
    if (best > 0) scored.push({ product, score: best });
  }

  return scored.sort((a, b) => b.score - a.score);
}

/** Minimum score for an automatic match, and for a "please confirm" match. */
export const SEMANTIC_HIGH = 0.86;
export const SEMANTIC_MEDIUM = 0.72;
