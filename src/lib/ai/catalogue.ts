import type { Product } from "@/lib/types";

/** The ten featured demo products; full stock remains visible on Inventory. */
export const SALES_CATALOGUE_NAMES = [
  "Ponni Rice",
  "Wheat Flour (Atta)",
  "Black Pepper",
  "Butter",
  "Coconut Oil",
  "Coffee Powder",
  "Cooking Oil (Sunflower)",
  "Eggs",
  "Bananas",
  "Biscuits",
] as const;

export function filterSalesCatalogue(products: Product[]): Product[] {
  const rank = new Map<string, number>(SALES_CATALOGUE_NAMES.map((name, index) => [name, index]));
  return products
    .filter((product) => rank.has(product.name))
    .sort((a, b) => rank.get(a.name)! - rank.get(b.name)!);
}

/**
 * Fixed prototype catalogue — server-authoritative source of truth for sale prices.
 * Do not read DB price_paise or base_price_paise as authoritative prices.
 */
export const PROTOTYPE_CATALOGUE: Product[] = [
  {
    id: "bananas",
    shop_id: "prototype",
    name: "Bananas",
    name_ta: "வாழைப்பழம்",
    category: "Count",
    unit: "piece",
    expiry_date: null,
    price_paise: 500, // ₹5 per piece
    cost_paise: 0,
    stock_qty: 0,
    low_stock_qty: 0,
    is_active: true,
    stock_unit: "piece",
    measurement_type: "count",
    base_unit: "pcs",
    base_price_paise: 500,
    selling_mode: "loose",
    content_qty: null,
    content_unit: null,
  },
  {
    id: "biscuits",
    shop_id: "prototype",
    name: "Biscuits",
    name_ta: "பிஸ்கட்",
    category: "Snacks",
    unit: "packet",
    expiry_date: null,
    price_paise: 2000, // ₹20 per packet
    cost_paise: 0,
    stock_qty: 0,
    low_stock_qty: 0,
    is_active: true,
    stock_unit: "packet",
    measurement_type: "count",
    base_unit: "packet",
    base_price_paise: 2000,
    selling_mode: "packaged",
    content_qty: null,
    content_unit: null,
  },
  {
    id: "black-pepper",
    shop_id: "prototype",
    name: "Black Pepper",
    name_ta: "மிளகு",
    category: "Spices",
    unit: "g",
    expiry_date: null,
    price_paise: 89, // ₹0.89 per gram
    cost_paise: 0,
    stock_qty: 0,
    low_stock_qty: 0,
    is_active: true,
    stock_unit: "g",
    measurement_type: "mass",
    base_unit: "g",
    base_price_paise: 89,
    selling_mode: "loose",
    content_qty: null,
    content_unit: null,
  },
  {
    id: "butter",
    shop_id: "prototype",
    name: "Butter",
    name_ta: "வெண்ணெய்",
    category: "Dairy",
    unit: "piece",
    expiry_date: null,
    price_paise: 5800, // ₹58 per piece
    cost_paise: 0,
    stock_qty: 0,
    low_stock_qty: 0,
    is_active: true,
    stock_unit: "piece",
    measurement_type: "count",
    base_unit: "pcs",
    base_price_paise: 5800,
    selling_mode: "packaged",
    content_qty: 50,
    content_unit: "g",
  },
  {
    id: "atta",
    shop_id: "prototype",
    name: "Wheat Flour (Atta)",
    name_ta: "அட்டை மாவு",
    category: "Grains",
    unit: "g",
    expiry_date: null,
    price_paise: 0, // placeholder — actual rate is ₹0.042/g handled via CATALOGUE_RUPEE_RATES
    cost_paise: 0,
    stock_qty: 0,
    low_stock_qty: 0,
    is_active: true,
    stock_unit: "g",
    measurement_type: "mass",
    base_unit: "g",
    base_price_paise: 0, // placeholder — actual rate is ₹0.042/g
    selling_mode: "loose",
    content_qty: null,
    content_unit: null,
  },
  {
    id: "coconut-oil",
    shop_id: "prototype",
    name: "Coconut Oil",
    name_ta: "தேங்காய் எண்ணெய்",
    category: "Oils",
    unit: "ml",
    expiry_date: null,
    price_paise: 38, // ₹0.38 per ml = 38 paise/ml
    cost_paise: 0,
    stock_qty: 0,
    low_stock_qty: 0,
    is_active: true,
    stock_unit: "ml",
    measurement_type: "volume",
    base_unit: "ml",
    base_price_paise: 38,
    selling_mode: "loose",
    content_qty: null,
    content_unit: null,
  },
  {
    id: "coffee-powder",
    shop_id: "prototype",
    name: "Coffee Powder",
    name_ta: "காப்பு தூள்",
    category: "Beverages",
    unit: "g",
    expiry_date: null,
    price_paise: 80, // ₹0.80 per gram
    cost_paise: 0,
    stock_qty: 0,
    low_stock_qty: 0,
    is_active: true,
    stock_unit: "g",
    measurement_type: "mass",
    base_unit: "g",
    base_price_paise: 80,
    selling_mode: "loose",
    content_qty: null,
    content_unit: null,
  },
  {
    id: "sunflower-oil",
    shop_id: "prototype",
    name: "Sunflower Oil",
    name_ta: "சூரியகாந்தி எண்ணெய்",
    category: "Oils",
    unit: "ml",
    expiry_date: null,
    price_paise: 19, // ₹0.19 per ml
    cost_paise: 0,
    stock_qty: 0,
    low_stock_qty: 0,
    is_active: true,
    stock_unit: "ml",
    measurement_type: "volume",
    base_unit: "ml",
    base_price_paise: 19,
    selling_mode: "loose",
    content_qty: null,
    content_unit: null,
  },
  {
    id: "eggs",
    shop_id: "prototype",
    name: "Eggs",
    name_ta: "முட்டை",
    category: "Count",
    unit: "piece",
    expiry_date: null,
    price_paise: 700, // ₹7 per piece
    cost_paise: 0,
    stock_qty: 0,
    low_stock_qty: 0,
    is_active: true,
    stock_unit: "piece",
    measurement_type: "count",
    base_unit: "pcs",
    base_price_paise: 700,
    selling_mode: "loose",
    content_qty: null,
    content_unit: null,
  },
];

/**
 * Rupee rates per selling unit for products with fractional paise.
 * price_paise column stores integer paise, so fractional rupee rates
 * (like ₹0.042/g = 4.2 paise/g) cannot be stored directly.
 * Use these exact decimal rates for line calculations.
 */
export const CATALOGUE_RUPEE_RATES: Record<string, number> = {
  bananas: 5.00,      // ₹5.00 per piece
  biscuits: 20.00,    // ₹20.00 per packet
  "black-pepper": 0.89, // ₹0.89 per gram
  butter: 58.00,      // ₹58.00 per piece
  atta: 0.042,        // ₹0.042 per gram
  "coconut-oil": 0.38, // ₹0.38 per ml
  "coffee-powder": 0.80, // ₹0.80 per gram
  "sunflower-oil": 0.19, // ₹0.19 per ml
  eggs: 7.00,         // ₹7.00 per piece
};

/**
 * Catalogue rate keyed by product English name (as returned by voice extraction).
 * parseUtterance matches against DB product names, so we map by name to get rates.
 */
export const CATALOGUE_RATES_BY_NAME: Record<string, number> = {
  Bananas: 5.00,      // ₹5.00 per piece
  Biscuits: 20.00,    // ₹20.00 per packet
  "Black Pepper": 0.89, // ₹0.89 per gram
  Butter: 58.00,      // ₹58.00 per piece
  "Wheat Flour (Atta)": 0.042, // ₹0.042 per gram
  "Coconut Oil": 0.38, // ₹0.38 per ml
  "Coffee Powder": 0.80, // ₹0.80 per gram
  "Sunflower Oil": 0.19, // ₹0.19 per ml
  Eggs: 7.00,         // ₹7.00 per piece
};

/**
 * Get the authoritative rupee rate per selling unit by product English name.
 * parseUtterance returns DB product names (e.g. "Bananas", "Black Pepper"),
 * so we look up by name to get the correct rate.
 */
export function getCatalogueRateByName(productName: string): number | null {
  return CATALOGUE_RATES_BY_NAME[productName] ?? null;
}

/**
 * Get the authoritative rupee rate per selling unit for a catalogue product.
 * Returns exact decimal — convert to paise and round only at line total.
 */
export function getCatalogueRate(productId: string): number | null {
  return CATALOGUE_RUPEE_RATES[productId] ?? null;
}

/**
 * Get a catalogue product by ID. Returns null if not in the prototype catalogue.
 */
export function getCatalogueProduct(productId: string): Product | null {
  return PROTOTYPE_CATALOGUE.find((p) => p.id === productId) ?? null;
}

/**
 * Get all catalogue products.
 */
export function getCatalogueProducts(): Product[] {
  return [...PROTOTYPE_CATALOGUE];
}

/**
 * Check if a product ID belongs to the prototype catalogue.
 */
export function isCatalogueProduct(productId: string): boolean {
  return PROTOTYPE_CATALOGUE.some((p) => p.id === productId);
}

/**
 * Curd is NOT in the catalogue — its authoritative price and unit are unconfirmed.
 * Do not offer it for sale.
 */
export function isCurd(productId: string): boolean {
  return productId === "curd";
}
