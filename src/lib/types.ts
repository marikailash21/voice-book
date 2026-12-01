export type Lang = "ta" | "en";

export type Shop = {
  id: string;
  name: string;
  name_ta: string | null;
  address: string | null;
  is_demo: boolean;
  created_at: string;
};

export type MeasurementType = "mass" | "volume" | "count";
export type BaseUnit = "g" | "ml" | "pcs" | "packet";

export type SellingMode = "loose" | "packaged" | "both";

export type ProductPackageVariant = {
  id: string;
  product_id: string;
  shop_id: string;
  package_name: string;
  content_qty: number;
  content_unit: string;
  price_paise: number;
  stock_qty: number;
  stock_unit: string | null;
  low_stock_threshold: number;
  is_active: boolean;
  created_at: string;
};

export type Product = {
  id: string;
  shop_id: string;
  name: string;
  name_ta: string | null;
  category: string | null;
  unit: string;
  expiry_date: string | null;
  price_paise: number;
  cost_paise: number;
  stock_qty: number;
  low_stock_qty: number;
  is_active: boolean;
  /** Physical quantity inside one selling unit (e.g. 100 for a 100g butter packet). */
  content_qty?: number | null;
  /** Unit of the package content (e.g. "g", "ml", "kg", "litre", "pcs"). */
  content_unit?: string | null;
  /** Unit stock is stored in (defaults to the selling unit for legacy rows). */
  stock_unit?: string | null;
  /** Database flag: package-like product missing its physical contents. */
  needs_measurement?: boolean | null;
  /** Physical dimension: mass (weight), volume, or count (pieces). */
  measurement_type?: MeasurementType | null;
  /** Primary pricing basis: g (mass), ml (volume), pcs (count). */
  base_unit?: BaseUnit | null;
  /** Primary price per base unit (g for mass, ml for volume, pcs for count). */
  base_price_paise?: number | null;
  /** Whether the product can be sold loose, in packages, or both. */
  selling_mode?: SellingMode | null;
};

export type Customer = {
  id: string;
  shop_id: string;
  name: string;
  phone: string | null;
  created_at: string;
};

export type SaleRow = {
  id: string;
  total_paise: number;
  payment_method: "cash" | "upi" | "card" | "credit";
  note: string | null;
  source: string;
  created_at: string;
  customer_id: string | null;
  customers?: { name: string } | null;
  session_id: string | null;
  sale_items?: Array<{
    id: string;
    name_snapshot: string;
    qty: number;
    unit: string | null;
    unit_price_paise: number;
    line_total_paise: number;
  }>;
};

export type PurchaseRow = {
  id: string;
  supplier: string | null;
  total_paise: number;
  payment_method: string;
  created_at: string;
};

export type ExpenseRow = {
  id: string;
  category: string;
  amount_paise: number;
  note: string | null;
  created_at: string;
};

export type KhataEntry = {
  id: string;
  customer_id: string;
  kind: "credit" | "payment";
  amount_paise: number;
  note: string | null;
  created_at: string;
};

export type DraftItem = {
  product_id: string | null;
  name: string;
  name_ta?: string | null;
  /** The exact phrase the owner spoke for this line (for the conversation panel). */
  spoken?: string;
  /** Quantity as requested by the customer (e.g. 100). */
  qty: number;
  /** Unit as requested by the customer (e.g. "g"). */
  unit: string;
  /** Price per base unit in paise for this item (e.g. 10 paise per g). */
  unit_price_paise: number;
  cancelled?: boolean;
  /** When true, the item needs owner clarification before it can be saved. */
  clarificationNeeded?: boolean;
  /** Human-readable reason for the clarification (e.g. "not_in_catalogue", "incompatible_unit"). */
  clarificationReason?: string;
  /** Match confidence: high / medium / low */
  confidence?: "high" | "medium" | "low";
  /** How the product was matched: exact / semantic / phonetic / gemini / none */
  matchedVia?: "exact" | "semantic" | "phonetic" | "gemini" | "none";
  /** Normalised quantity in selling units (used for stock deduction and storage). */
  normalizedQty?: number;
  /** Normalised unit in selling units (used for stock deduction and storage). */
  normalizedUnit?: string;
  /** Human-readable conversion explanation (e.g. "100 g = 2 pieces × 50 g each"). */
  conversionExplanation?: string;
  /** Selected package variant ID when selling a packaged item. */
  variant_id?: string | null;
  /** Variant content quantity at time of sale (for audit). */
  variant_content_qty?: number | null;
  /** Variant content unit at time of sale (for audit). */
  variant_content_unit?: string | null;
};

export type Draft = {
  items: DraftItem[];
  payment_method: "cash" | "upi" | "card" | "credit";
  customer_id: string | null;
  note: string;
  transcript?: string;
  source: "manual" | "voice" | "demo";
  engine?: "live" | "simulated" | "typed";
};

export type ReportSummary = {
  sales_total: number;
  sale_count: number;
  cash_total: number;
  upi_total: number;
  credit_total: number;
  expenses_total: number;
  purchases_total: number;
  gross_margin: number;
  cost_missing: boolean;
  khata_outstanding: number;
  daily: { day: string; total_paise: number }[];
  top_products: { name: string; qty: number; revenue: number }[];
};

export type SalesSession = {
  id: string;
  session_no: number;
  customer_label: string;
  customer_id: string | null;
  status: "active" | "paused" | "queued" | "completed";
  total_paise: number;
  payment_method: string | null;
  payment_status: "pending" | "paid" | "failed";
  created_at: string;
  updated_at: string;
};

export type DraftItemWithStatus = DraftItem & {
  cancelled: boolean;
};
