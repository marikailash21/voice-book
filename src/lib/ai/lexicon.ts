/**
 * VoiceBook — spoken-language lexicon.
 *
 * These are *language* resources (number words, unit words, colloquial Tamil
 * synonyms), not product data. Product facts always come from the shop
 * catalogue in Supabase.
 */

/** Number words the shopkeeper may speak (Tamil script, Tanglish and English). */
export const NUMBER_WORDS: Record<string, number> = {
  // Tamil script
  "ஒரு": 1, ஒன்று: 1, "ரெண்டு": 2, "இரண்டு": 2, "மூன்று": 3, "மூணு": 3,
  "நாலு": 4, "நான்கு": 4, "ஐந்து": 5, "அஞ்சு": 5, "ஆறு": 6, "ஏழு": 7,
  "எட்டு": 8, "ஒன்பது": 9, "பத்து": 10, "அரை": 0.5, "கால்": 0.25,
  // Tanglish / phonetic Tamil
  oru: 1, onnu: 1, onru: 1, rendu: 2, randu: 2, irandu: 2, moonu: 3,
  munnu: 3, moondu: 3, naalu: 4, nalu: 4, anju: 5, aindhu: 5, ainju: 5,
  aaru: 6, aru: 6, ezhu: 7, elu: 7, ettu: 8, onbadhu: 9, ombodhu: 9,
  pathu: 10, pattu: 10, arai: 0.5, kaal: 0.25,
  // English
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8,
  nine: 9, ten: 10, half: 0.5, quarter: 0.25,
};

/**
 * Unit words recognised in English, Tanglish and Tamil, mapped to a
 * proportional group. `factor` converts the word to the group's base unit.
 */
export const UNIT_WORDS: Record<string, { base: string; factor: number }> = {
  // Kilogram
  kg: { base: "kg", factor: 1 },
  kgs: { base: "kg", factor: 1 },
  kilo: { base: "kg", factor: 1 },
  kilogram: { base: "kg", factor: 1 },
  kilograms: { base: "kg", factor: 1 },
  கிலோ: { base: "kg", factor: 1 },
  கிலோகிராம்: { base: "kg", factor: 1 },
  // Gram (subunit of kg)
  g: { base: "kg", factor: 0.001 },
  gm: { base: "kg", factor: 0.001 },
  gms: { base: "kg", factor: 0.001 },
  gram: { base: "kg", factor: 0.001 },
  grams: { base: "kg", factor: 0.001 },
  கிராம்: { base: "kg", factor: 0.001 },
  // Litre
  litre: { base: "litre", factor: 1 },
  liter: { base: "litre", factor: 1 },
  liters: { base: "litre", factor: 1 },
  litres: { base: "litre", factor: 1 },
  ltr: { base: "litre", factor: 1 },
  ltrs: { base: "litre", factor: 1 },
  l: { base: "litre", factor: 1 },
  லிட்டர்: { base: "litre", factor: 1 },
  // Millilitre (subunit of litre)
  ml: { base: "litre", factor: 0.001 },
  mls: { base: "litre", factor: 0.001 },
  millilitre: { base: "litre", factor: 0.001 },
  milliliter: { base: "litre", factor: 0.001 },
  millilitres: { base: "litre", factor: 0.001 },
  milliliters: { base: "litre", factor: 0.001 },
  மில்லிலிட்டர்: { base: "litre", factor: 0.001 },
  // Packet
  packet: { base: "packet", factor: 1 },
  packets: { base: "packet", factor: 1 },
  pkt: { base: "packet", factor: 1 },
  pkts: { base: "packet", factor: 1 },
  பாக்கெட்: { base: "packet", factor: 1 },
  // Pieces / PCS
  pcs: { base: "pcs", factor: 1 },
  piece: { base: "pcs", factor: 1 },
  pieces: { base: "pcs", factor: 1 },
  pc: { base: "pcs", factor: 1 },
  nos: { base: "pcs", factor: 1 },
  பீஸ்: { base: "pcs", factor: 1 },
  // Dozen — a dozen is twelve pieces, so it converts within the piece group.
  dozen: { base: "pcs", factor: 12 },
  dozens: { base: "pcs", factor: 12 },
  டஜன்: { base: "pcs", factor: 12 },
  // Containers. These are NOT interchangeable with each other or with pcs;
  // a product-specific package content (e.g. 1 packet = 100 g) is required
  // before a container can be converted to a physical measurement.
  bottle: { base: "bottle", factor: 1 },
  bottles: { base: "bottle", factor: 1 },
  பாட்டில்: { base: "bottle", factor: 1 },
  box: { base: "box", factor: 1 },
  boxes: { base: "box", factor: 1 },
  பாக்ஸ்: { base: "box", factor: 1 },
  bag: { base: "bag", factor: 1 },
  bags: { base: "bag", factor: 1 },
  பை: { base: "bag", factor: 1 },
  sachet: { base: "sachet", factor: 1 },
  sachets: { base: "sachet", factor: 1 },
  cover: { base: "cover", factor: 1 },
  covers: { base: "cover", factor: 1 },
  tin: { base: "tin", factor: 1 },
  tins: { base: "tin", factor: 1 },
  jar: { base: "jar", factor: 1 },
  jars: { base: "jar", factor: 1 },
};

/**
 * Colloquial Tamil/Tanglish grocery words → the English word a catalogue is
 * likely to use. This is an offline fallback only: Gemini is the primary
 * interpreter. Matching still happens against the real catalogue, so no
 * product, price or stock can be invented here.
 */
export const TANGLISH_SYNONYMS: Record<string, string> = {
  seeni: "sugar",
  cheeni: "sugar",
  sakkarai: "sugar",
  chakkarai: "sugar",
  paal: "milk",
  paalu: "milk",
  paaloo: "milk",
  thayir: "curd",
  vennai: "butter",
  uppu: "salt",
  arisi: "rice",
  paruppu: "dal",
  ennai: "oil",
  thengai: "coconut",
  nallennai: "sesame oil",
  sooriyaganthi: "sunflower",
  thool: "powder",
  thul: "powder",
  podi: "powder",
  malli: "coriander",
  mallithool: "coriander powder",
  milagai: "chilli",
  manjal: "turmeric",
  sambar: "sambar",
  rasam: "rasam",
  theneer: "tea",
  thenni: "tea",
  kaapi: "coffee",
  kapi: "coffee",
  muttai: "egg",
  vaazhaipalam: "banana",
  valaipalam: "banana",
  vazhaipalam: "banana",
  ravai: "rava",
  aval: "poha",
  semiya: "vermicelli",
  idiyappam: "idiyappam",
  biscuit: "biscuits",
  soappu: "soap",
  paste: "toothpaste",
};

/** Words that carry no product identity and are removed before fuzzy matching. */
export const FILLER_WORDS: ReadonlySet<string> = new Set([
  "a", "an", "the", "some", "please", "give", "add", "put", "take", "get",
  "i", "want", "need", "also", "with", "for", "to", "me", "my", "of", "and",
  "pack", "packs", "packet", "packets", "piece", "pieces", "pcs", "pc",
  "kg", "kgs", "kilo", "kilogram", "kilograms", "g", "gm", "gms", "gram",
  "grams", "l", "ltr", "ltrs", "litre", "liter", "litres", "liters", "ml",
  "mls", "dozen", "dozens", "rupees", "rupee", "rs", "only",
  "ஒரு", "கிலோ", "கிராம்", "லிட்டர்", "மில்லிலிட்டர்", "பாக்கெட்", "பீஸ்",
  "டஜன்", "வேண்டும்", "கொடு", "கொடுங்க", "மற்றும்", "சரி",
]);

/** Payment words (kept out of product matching). */
export const PAYMENT_WORDS = {
  cash: ["கேஷ்", "ரொக்கம்", "பணம்", "cash"],
  upi: ["upi", "யுபிஐ", "ஜிபே", "gpay", "phonepe", "ஸ்கேன்"],
  credit: ["கடன்", "கணக்கு", "credit", "khata"],
} as const;
