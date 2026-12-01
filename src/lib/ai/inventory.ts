/**
 * VoiceBook — product measurement, stock and proportional pricing model.
 *
 * This module is the single source of truth for the relationship between:
 *   - the selling unit (packet, bottle, bag, dozen, kg, litre, pcs ...)
 *   - the physical contents of one selling unit (100 g, 500 ml, 12 pcs ...)
 *   - the unit stock is stored in (`stock_unit`, defaulting to the selling unit)
 *   - the base unit used to derive proportional prices (g, ml, pcs ...)
 *
 * All money stays in integer paise. Quantities may be fractional (0.25 kg,
 * 150 ml), but line totals are always rounded to the nearest paise.
 *
 * Every product has a `measurement_type` (mass/volume/count) and `base_unit`
 * (g/ml/pcs) that defines its primary pricing basis. This prevents mass/volume
 * confusion and enables universal proportional pricing.
 *
 * Existing products are preserved: a product without `stock_unit` is treated
 * as having stock in its selling unit, exactly as before this module existed.
 */

import type { Product, MeasurementType, BaseUnit } from "@/lib/types";
import { convertUnit, getUnitInfo, unitsAreCompatible } from "@/lib/ai/units";

/**
 * The product fields needed for measurement, pricing and stock maths.
 * Full `Product` rows are assignable to this type.
 */
export type ProductMeasurement = Pick<
  Product,
  | "unit"
  | "stock_qty"
  | "price_paise"
  | "base_price_paise"
  | "content_qty"
  | "content_unit"
  | "stock_unit"
  | "measurement_type"
  | "base_unit"
  | "selling_mode"
>;

/** Result of a line-item price calculation. */
export interface LinePriceResult {
  /** Price per base unit in paise (may be fractional, e.g. ₹0.07/ml = 7). */
  unitPricePerBaseUnitPaise: number;
  /** Quantity expressed in the pricing base unit (e.g. 150 ml, 16 g). */
  quantityInBaseUnit: number;
  /** Base unit used for the calculation (e.g. "g", "ml", "pcs"). */
  baseUnit: string;
  /** Line total in paise, rounded to nearest paise. */
  lineTotalPaise: number;
  /** Whether the calculation used a unit conversion. */
  converted: boolean;
}

export interface ProductPricing {
  sellingUnit: string;
  pricePerSellingUnitPaise: number;
  /** Physical base unit used for proportional pricing. */
  baseUnit: string;
  /** How many base units are inside one selling unit. */
  baseUnitsPerSellingUnit: number;
  /** Derived price for one base unit in paise. */
  pricePerBaseUnitPaise: number;
  packaged: boolean;
  contentQty: number | null;
  contentUnit: string | null;
  stockUnit: string;
  needsMeasurement: boolean;
}

export interface StockSnapshot {
  /** Stock expressed in the product's selling unit. */
  sellingQty: number;
  sellingUnit: string;
  /** Raw stored stock in the product's stock unit. */
  stockQty: number;
  stockUnit: string;
  /** Stock expressed in the physical content/display unit. */
  physicalQty: number;
  physicalUnit: string;
  /** Whole selling units available (packets, bags, etc.). */
  packages: number;
}

export interface NormalizedSaleLine {
  /** Quantity in the product's selling unit (what is billed and stored). */
  qty: number;
  unit: string;
  /** Quantity to deduct from stock, expressed in the product's stock unit. */
  stockQty: number;
  stockUnit: string;
}

const PACKAGE_LIKE_UNITS = new Set([
  "packet",
  "packets",
  "pkt",
  "pkts",
  "bottle",
  "bottles",
  "box",
  "boxes",
  "bag",
  "bags",
  "sachet",
  "sachets",
  "cover",
  "covers",
  "tin",
  "tins",
  "jar",
  "jars",
]);

const EPSILON = 1e-9;

function roundQty(qty: number): number {
  return Math.round(qty * 1000) / 1000;
}

export { roundQty };

function finitePositive(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

/** True when a unit names a container rather than a physical measurement. */
export function isPackageLikeUnit(unit: string): boolean {
  return PACKAGE_LIKE_UNITS.has(String(unit ?? "").toLowerCase());
}

/**
 * A product is packaged only when BOTH a positive content quantity and a
 * recognised content unit are present. Missing package information is never
 * guessed.
 */
export function isPackagedProduct(product: ProductMeasurement): boolean {
  const qty = Number(product.content_qty);
  return Boolean(
    product.content_unit &&
      getUnitInfo(product.content_unit) &&
      Number.isFinite(qty) &&
      qty > 0,
  );
}

/** The unit stock is stored in. Legacy rows default to their selling unit. */
export function getStockUnit(product: ProductMeasurement): string {
  return product.stock_unit || product.unit;
}

/**
 * The physical display unit for a loose product: grams for mass, millilitres
 * for volume, pieces for counts. Container units stay as they are.
 */
function getDisplayBaseUnit(unit: string): string {
  const info = getUnitInfo(unit);
  if (!info) return unit;
  if (info.base === "kg") return "g";
  if (info.base === "litre") return "ml";
  if (info.base === "pcs") return "pcs";
  return unit;
}

/** Backwards-compatible helper: content unit for packaged, selling unit otherwise. */
export function getProductBaseUnit(product: ProductMeasurement): string {
  if (isPackagedProduct(product)) return product.content_unit!;
  return product.unit;
}

/**
 * Describe how a product is priced.
 *
 * The base unit is ALWAYS the product's base_unit (g, ml, or pcs) as defined by
 * its measurement_type. This is the universal pricing basis.
 *
 * The owner enters price per base unit (g/ml/pcs) as the primary value.
 * price_per_selling_unit is derived: base_price × base_units_per_selling_unit.
 *
 * Packaged product (e.g. ₹0.35/ml base, 200 ml packet):
 *   - Base price: 35 paise per ml
 *   - Content: 200 ml per packet
 *   - Base unit: ml
 *   - Price per packet: 35 × 200 = 7000 paise = ₹70
 *
 * Loose product (e.g. ₹0.10/g base):
 *   - Base price: 10 paise per g
 *   - Selling unit: kg = 1000 g
 *   - Price per kg: 10 × 1000 = 10000 paise = ₹100
 */
export function getProductPricing(product: ProductMeasurement): ProductPricing | null {
  // base_price_paise now stores RUPEES per base unit (numeric), not integer paise.
  // Convert rupees to paise by multiplying by 100.
  const basePrice = Number(product.base_price_paise) * 100;
  const sellingPrice = Number(product.price_paise);

  const sellingUnit = product.unit;
  const stockUnit = getStockUnit(product);

  // Determine the base unit (g, ml, or pcs). For legacy products without
  // base_unit, fall back to the selling unit itself (per-selling-unit pricing).
  let baseUnit: string | null = (product.base_unit as BaseUnit) || inferBaseUnit(sellingUnit, product.content_unit ?? null);
  if (!baseUnit || !getUnitInfo(baseUnit)) {
    if (!getUnitInfo(sellingUnit)) return null;
    baseUnit = sellingUnit;
  }

  if (isPackagedProduct(product)) {
    const contentQty = Number(product.content_qty);
    const contentUnit = product.content_unit!;
    if (!finitePositive(contentQty) || !getUnitInfo(contentUnit)) return null;

    // Verify content_unit is compatible with base_unit (mass/volume/count)
    if (!unitsAreCompatible(contentUnit, baseUnit)) return null;

    // Convert content to base unit to find how many base units per selling unit
    const contentInBaseUnit = convertUnit(contentQty, contentUnit, baseUnit);
    if (contentInBaseUnit === null || !finitePositive(contentInBaseUnit)) return null;

    // Use base_price_paise if available (primary), otherwise derive from selling price
    let pricePerBaseUnitPaise: number;
    let pricePerSellingUnitPaise: number;

    if (finitePositive(basePrice)) {
      pricePerBaseUnitPaise = basePrice;
      pricePerSellingUnitPaise = Math.round(basePrice * contentInBaseUnit);
    } else if (finitePositive(sellingPrice)) {
      pricePerBaseUnitPaise = sellingPrice / contentInBaseUnit;
      pricePerSellingUnitPaise = sellingPrice;
    } else {
      return null;
    }

    return {
      sellingUnit,
      pricePerSellingUnitPaise,
      baseUnit,
      baseUnitsPerSellingUnit: contentInBaseUnit,
      pricePerBaseUnitPaise,
      packaged: true,
      contentQty,
      contentUnit,
      stockUnit,
      needsMeasurement: false,
    };
  }

  // Loose product: selling unit needs to be converted to base unit
  const sellingInBaseUnit = convertUnit(1, sellingUnit, baseUnit);
  if (sellingInBaseUnit === null || !finitePositive(sellingInBaseUnit)) {
    // Fallback: selling unit IS the base unit (1:1 conversion)
    if (sellingUnit === baseUnit) {
      // Per-selling-unit pricing
      let pricePerBaseUnitPaise: number;
      let pricePerSellingUnitPaise: number;
      if (finitePositive(basePrice)) {
        pricePerBaseUnitPaise = basePrice;
        pricePerSellingUnitPaise = basePrice;
      } else if (finitePositive(sellingPrice)) {
        pricePerBaseUnitPaise = sellingPrice;
        pricePerSellingUnitPaise = sellingPrice;
      } else {
        return null;
      }
      return {
        sellingUnit,
        pricePerSellingUnitPaise,
        baseUnit,
        baseUnitsPerSellingUnit: 1,
        pricePerBaseUnitPaise,
        packaged: false,
        contentQty: null,
        contentUnit: null,
        stockUnit,
        needsMeasurement: needsMeasurementInfo(product),
      };
    }
    return null;
  }

  let pricePerBaseUnitPaise: number;
  let pricePerSellingUnitPaise: number;

  if (finitePositive(basePrice)) {
    pricePerBaseUnitPaise = basePrice;
    pricePerSellingUnitPaise = Math.round(basePrice * sellingInBaseUnit);
  } else if (finitePositive(sellingPrice)) {
    pricePerBaseUnitPaise = sellingPrice / sellingInBaseUnit;
    pricePerSellingUnitPaise = sellingPrice;
  } else {
    return null;
  }

  return {
    sellingUnit,
    pricePerSellingUnitPaise,
    baseUnit,
    baseUnitsPerSellingUnit: sellingInBaseUnit,
    pricePerBaseUnitPaise,
    packaged: false,
    contentQty: null,
    contentUnit: null,
    stockUnit,
    needsMeasurement: needsMeasurementInfo(product),
  };
}

/**
 * Infer base unit from selling unit (fallback for legacy products without base_unit).
 * For container units, tries to infer from content_unit if available.
 * This is only used when product.base_unit is not set.
 */
function inferBaseUnit(unit: string, contentUnit?: string | null): BaseUnit | null {
  // If content_unit is available, use it to infer base unit
  if (contentUnit) {
    const contentInfo = getUnitInfo(contentUnit);
    if (contentInfo) {
      if (contentInfo.base === "kg") return "g";
      if (contentInfo.base === "litre") return "ml";
      if (contentInfo.base === "pcs") return "pcs";
    }
  }

  const info = getUnitInfo(unit);
  if (!info) return null;
  if (info.base === "kg") return "g";
  if (info.base === "litre") return "ml";
  if (info.base === "pcs") return "pcs";
  // Container units (packet, bottle, etc.) cannot infer base unit without content info
  return null;
}

/**
 * Price any requested quantity using the product's own measurement.
 * Returns null when the request cannot be converted without inventing a
 * product-specific conversion (e.g. grams of a packet whose contents are
 * unknown).
 */
export function calculateProductLinePrice(
  product: ProductMeasurement,
  qty: number,
  requestedUnit: string,
): LinePriceResult | null {
  if (!finitePositive(qty)) return null;
  const pricing = getProductPricing(product);
  if (!pricing) return null;

  const unit = requestedUnit || pricing.sellingUnit;
  let quantityInBaseUnit: number | null = null;

  if (unit === pricing.sellingUnit) {
    quantityInBaseUnit = qty * pricing.baseUnitsPerSellingUnit;
  } else if (unitsAreCompatible(unit, pricing.baseUnit)) {
    quantityInBaseUnit = convertUnit(qty, unit, pricing.baseUnit);
  } else if (unitsAreCompatible(unit, pricing.sellingUnit)) {
    const inSelling = convertUnit(qty, unit, pricing.sellingUnit);
    quantityInBaseUnit =
      inSelling === null ? null : inSelling * pricing.baseUnitsPerSellingUnit;
  }

  if (
    quantityInBaseUnit === null ||
    !Number.isFinite(quantityInBaseUnit) ||
    quantityInBaseUnit <= 0
  ) {
    return null;
  }

  // Integer paise: round only the final line amount.
  // Use base price per base unit directly (primary pricing basis).
  const lineTotalPaise = Math.round(quantityInBaseUnit * pricing.pricePerBaseUnitPaise);

  return {
    unitPricePerBaseUnitPaise: pricing.pricePerBaseUnitPaise,
    quantityInBaseUnit: roundQty(quantityInBaseUnit),
    baseUnit: pricing.baseUnit,
    lineTotalPaise,
    converted: unit !== pricing.baseUnit,
  };
}

/**
 * Convert a requested physical quantity into the product's content unit.
 * Returns null for loose products or incompatible requests.
 */
export function requestedToContentQty(
  product: ProductMeasurement,
  qty: number,
  unit?: string,
): number | null {
  if (!isPackagedProduct(product) || !finitePositive(qty)) return null;
  const contentQty = Number(product.content_qty);
  const contentUnit = product.content_unit!;
  const requestedUnit = unit || product.unit;

  if (requestedUnit === product.unit || unitsAreCompatible(requestedUnit, product.unit)) {
    const inSelling = convertUnit(qty, requestedUnit, product.unit);
    return inSelling === null ? null : inSelling * contentQty;
  }
  if (unitsAreCompatible(requestedUnit, contentUnit)) {
    return convertUnit(qty, requestedUnit, contentUnit);
  }
  return null;
}

/**
 * Stock in selling units. This is the bridge between the owner's stock unit
 * (which may be grams, kg or the selling unit) and what can be sold.
 */
export function getStockInSellingUnits(product: ProductMeasurement): number | null {
  const stockQty = Number(product.stock_qty);
  if (!Number.isFinite(stockQty)) return null;

  const stockUnit = getStockUnit(product);
  const sellingUnit = product.unit;

  if (stockUnit === sellingUnit) return stockQty;
  if (unitsAreCompatible(stockUnit, sellingUnit)) {
    return convertUnit(stockQty, stockUnit, sellingUnit);
  }

  if (isPackagedProduct(product)) {
    const contentQty = Number(product.content_qty);
    const contentUnit = product.content_unit!;
    if (unitsAreCompatible(stockUnit, contentUnit)) {
      const inContent = convertUnit(stockQty, stockUnit, contentUnit);
      return inContent === null ? null : inContent / contentQty;
    }
  }

  return null;
}

/**
 * How much to deduct from `stock_qty` when selling `sellingQty` selling units.
 */
export function getStockQtyForSellingQty(
  product: ProductMeasurement,
  sellingQty: number,
): number | null {
  if (!Number.isFinite(sellingQty)) return null;
  const stockUnit = getStockUnit(product);
  const sellingUnit = product.unit;

  if (stockUnit === sellingUnit) return sellingQty;
  if (unitsAreCompatible(stockUnit, sellingUnit)) {
    return convertUnit(sellingQty, sellingUnit, stockUnit);
  }

  if (isPackagedProduct(product)) {
    const contentQty = Number(product.content_qty);
    const contentUnit = product.content_unit!;
    if (unitsAreCompatible(stockUnit, contentUnit)) {
      const contentTotal = sellingQty * contentQty;
      return convertUnit(contentTotal, contentUnit, stockUnit);
    }
  }

  return null;
}

/** Physical stock for display: converts stock_qty from stock_unit to base_unit (g/ml/pcs). */
export function getPhysicalStock(product: ProductMeasurement): { qty: number; unit: string } | null {
  const stockQty = Number(product.stock_qty);
  if (!Number.isFinite(stockQty)) return null;

  const stockUnit = getStockUnit(product);

  // Always convert stock to the base unit (g/ml/pcs) for display.
  // Never multiply stock by package content - that confuses stock count with content size.
  const baseUnit = (product.base_unit as BaseUnit) || inferBaseUnit(product.unit, product.content_unit ?? null);
  if (!baseUnit || !getUnitInfo(baseUnit)) return null;

  // Step 1: Try direct conversion from stock_unit to base_unit.
  // This handles cases like stock in litres → base in ml (compatible volume units).
  const direct = convertUnit(stockQty, stockUnit, baseUnit);
  if (direct !== null && Number.isFinite(direct)) {
    return { qty: roundQty(direct), unit: baseUnit };
  }

  // Step 2: If direct conversion fails (e.g., stock_unit="packet", base_unit="g"),
  // go through selling units → content units → base units for packaged products.
  if (isPackagedProduct(product)) {
    const contentQty = Number(product.content_qty);
    const contentUnit = product.content_unit!;

    // Convert stock from stock_unit to selling_unit
    let sellingQty: number;
    if (stockUnit === product.unit) {
      sellingQty = stockQty;
    } else if (unitsAreCompatible(stockUnit, product.unit)) {
      const converted = convertUnit(stockQty, stockUnit, product.unit);
      if (converted === null) return null;
      sellingQty = converted;
    } else {
      return null;
    }

    // Convert selling units to content units, then to base unit
    const contentTotal = sellingQty * contentQty;
    const converted2 = convertUnit(contentTotal, contentUnit, baseUnit);
    if (converted2 !== null && Number.isFinite(converted2)) {
      return { qty: roundQty(converted2), unit: baseUnit };
    }

    return { qty: roundQty(contentTotal), unit: contentUnit };
  }

  // Loose product: direct conversion already attempted above, fall through to fallback
  return { qty: roundQty(stockQty), unit: stockUnit };
}

/** Whole selling units available, never negative. */
export function getAvailablePackages(product: ProductMeasurement): number {
  const selling = getStockInSellingUnits(product);
  if (selling === null) return 0;
  return Math.max(0, Math.floor(selling + EPSILON));
}

/** True when a package-like product has no physical content defined. */
export function needsMeasurementInfo(product: ProductMeasurement): boolean {
  if (isPackagedProduct(product)) return false;
  return isPackageLikeUnit(product.unit);
}

/** Full stock snapshot used by inventory and sales screens. */
export function getStockSnapshot(product: ProductMeasurement): StockSnapshot | null {
  const sellingQty = getStockInSellingUnits(product);
  const physical = getPhysicalStock(product);
  if (sellingQty === null || physical === null) return null;
  return {
    sellingQty: roundQty(sellingQty),
    sellingUnit: product.unit,
    stockQty: roundQty(Number(product.stock_qty)),
    stockUnit: getStockUnit(product),
    physicalQty: physical.qty,
    physicalUnit: physical.unit,
    packages: getAvailablePackages(product),
  };
}

/**
 * Normalise a requested sale line to the product's selling unit and the
 * quantity that must be deducted from stock.
 *
 * A content-unit request (e.g. 200 g of a 100 g packet) is converted to whole
 * or fractional selling units. Callers that only sell fixed packages must use
 * `packageApprovalRequired` before accepting a partial package.
 */
export function normalizeSaleLine(
  product: ProductMeasurement,
  qty: number,
  unit: string,
): NormalizedSaleLine | null {
  if (!finitePositive(qty)) return null;
  const requestedUnit = unit || product.unit;
  let sellingQty: number | null = null;

  if (requestedUnit === product.unit || unitsAreCompatible(requestedUnit, product.unit)) {
    sellingQty =
      requestedUnit === product.unit
        ? qty
        : convertUnit(qty, requestedUnit, product.unit);
  } else if (
    isPackagedProduct(product) &&
    unitsAreCompatible(requestedUnit, product.content_unit!)
  ) {
    const contentQty = Number(product.content_qty);
    const inContent = convertUnit(qty, requestedUnit, product.content_unit!);
    sellingQty = inContent === null ? null : inContent / contentQty;
  }

  if (sellingQty === null || !Number.isFinite(sellingQty) || sellingQty <= 0) {
    return null;
  }

  const stockQty = getStockQtyForSellingQty(product, sellingQty);
  if (stockQty === null || !Number.isFinite(stockQty) || stockQty < 0) return null;

  return {
    qty: roundQty(sellingQty),
    unit: product.unit,
    stockQty: roundQty(stockQty),
    stockUnit: getStockUnit(product),
  };
}

/**
 * True when a request is in physical content units but does not correspond to
 * a whole number of fixed packages. The owner must approve a package option.
 */
export function packageApprovalRequired(
  product: ProductMeasurement,
  qty: number,
  unit: string,
): boolean {
  if (!isPackagedProduct(product) || !finitePositive(qty)) return false;
  if (unit === product.unit || unitsAreCompatible(unit, product.unit)) return false;
  if (!unitsAreCompatible(unit, product.content_unit!)) return false;

  const contentQty = Number(product.content_qty);
  const inContent = convertUnit(qty, unit, product.content_unit!);
  if (inContent === null) return false;
  const packages = inContent / contentQty;
  return Math.abs(packages - Math.round(packages)) > 1e-6;
}

/** How much stock is missing for a request, or null when stock is invalid. */
export function getStockShortfall(
  product: ProductMeasurement,
  requestedSellingQty: number,
): number | null {
  const available = getStockInSellingUnits(product);
  if (available === null) return null;
  return Math.max(0, requestedSellingQty - available);
}
