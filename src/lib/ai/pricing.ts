/**
 * VoiceBook — Centralized Proportional Pricing Engine
 *
 * Single source of truth for all price calculations across the application.
 * Every component (manual entry, voice entry, draft, bill review, receipt,
 * confirmation, reports, exports) must use this module to ensure consistent
 * proportional pricing for weight- and volume-based products.
 *
 * All calculations use integer paise to avoid floating-point errors.
 * The final line amount is rounded to the nearest paise.
 */

import type { Product } from "@/lib/types";
import { formatQty } from "@/lib/money";
import { convertQtyToBaseUnit, getUnitInfo, unitsAreCompatible } from "@/lib/ai/units";
import {
  calculateProductLinePrice,
  getAvailablePackages,
  getProductBaseUnit,
  getStockInSellingUnits,
  getStockSnapshot,
  isPackagedProduct,
  requestedToContentQty,
  type LinePriceResult,
  type NormalizedSaleLine,
  type ProductPricing,
  type StockSnapshot,
} from "@/lib/ai/inventory";

// Unit recognition and the product measurement model live in one place so the
// voice parser, inventory, sales, receipts and stock deduction cannot disagree.
export {
  calculateProductLinePrice,
  convertQtyToBaseUnit,
  getAvailablePackages,
  getProductBaseUnit,
  getStockInSellingUnits,
  getStockSnapshot,
  isPackagedProduct,
  requestedToContentQty,
  unitsAreCompatible,
};
export type { LinePriceResult, NormalizedSaleLine, ProductPricing, StockSnapshot };

/**
 * Supported unit groups for proportional pricing live in `units.ts`.
 * Within a group, units convert proportionally; across groups conversion is
 * NOT allowed (no standard weight/volume for packets, pieces, dozens, etc.).
 */

/**
 * Calculate the line price for a sale item.
 *
 * @param pricePerBaseUnitPaise - Catalogue price per base unit in paise
 * @param qty - Quantity as spoken/entered
 * @param unit - Unit as spoken/entered (e.g. "g", "kg", "ml", "litre", "pcs")
 * @param baseUnit - Product's configured base selling unit (e.g. "kg", "litre")
 *
 * Returns null if the unit is incompatible with the product's base unit.
 */
export function calculateLinePrice(
  pricePerBaseUnitPaise: number,
  qty: number,
  unit: string,
  baseUnit: string,
): LinePriceResult | null {
  if (!Number.isFinite(pricePerBaseUnitPaise) || pricePerBaseUnitPaise < 0) {
    return null;
  }
  if (!Number.isFinite(qty) || qty <= 0) {
    return null;
  }

  const unitInfo = getUnitInfo(unit);
  const baseInfo = getUnitInfo(baseUnit);

  // Same unit — no conversion needed
  if (unit === baseUnit) {
    const lineTotalPaise = Math.round(pricePerBaseUnitPaise * qty);
    return {
      unitPricePerBaseUnitPaise: pricePerBaseUnitPaise,
      quantityInBaseUnit: qty,
      baseUnit,
      lineTotalPaise,
      converted: false,
    };
  }

  // Different unit — try proportional conversion within the same group
  if (unitInfo && baseInfo && unitInfo.base === baseInfo.base) {
    const quantityInBaseUnit = convertQtyToBaseUnit(qty, unit, baseUnit)!;
    const lineTotalPaise = Math.round(pricePerBaseUnitPaise * quantityInBaseUnit);
    return {
      unitPricePerBaseUnitPaise: pricePerBaseUnitPaise,
      quantityInBaseUnit,
      baseUnit,
      lineTotalPaise,
      converted: true,
    };
  }

  // Incompatible units — cannot calculate
  return null;
}

/**
 * Package pricing result.
 */
export interface PackagePriceResult {
  /** Number of packages to sell */
  packageCount: number;
  /** Physical quantity per package in base units (e.g. 100 g per packet) */
  contentQtyPerPackage: number;
  /** Content unit (e.g. "g", "ml") */
  contentUnit: string;
  /** Total physical quantity (packageCount × contentQtyPerPackage) */
  totalPhysicalQty: number;
  /** Price per package in paise */
  pricePerPackagePaise: number;
  /** Total price in paise */
  totalPricePaise: number;
  /** Whether the requested quantity was exactly matched */
  exactMatch: boolean;
  /** The physical quantity the owner asked for, in content units. */
  requestedQty?: number;
  /** Unit of the requested quantity (content unit). */
  requestedUnit?: string;
  /** Suggestion message for the owner */
  suggestion?: string;
}

/**
 * Calculate package-based pricing.
 *
 * For packaged products (e.g. butter sold as "packet" where 1 packet = 100g):
 * - price_paise is the price per packet
 * - content_qty is the physical quantity per packet (e.g. 100 g)
 * - content_unit is the physical unit (e.g. "g")
 *
 * @param product - The product with package content info
 * @param requestedQty - The physical quantity the customer wants (in content units)
 * @returns Package pricing result with suggestion
 */
export function calculatePackagePrice(
  product: Product,
  requestedQty: number,
  requestedUnit?: string,
): PackagePriceResult | null {
  if (!isPackagedProduct(product)) return null;
  if (!Number.isFinite(requestedQty) || requestedQty <= 0) return null;

  const contentQty = Number(product.content_qty);
  const contentUnit = product.content_unit!;
  const pricePerPackagePaise = product.price_paise;

  // Normalise the request to content units. When no requestedUnit is given,
  // the quantity is already in content units (backward compatible). When a
  // unit is given (e.g. "1 kg" for a 100 g packet), convert through the
  // inventory engine.
  const requestedInContentUnit = requestedUnit
    ? requestedToContentQty(product, requestedQty, requestedUnit)
    : requestedQty;
  if (requestedInContentUnit === null || !Number.isFinite(requestedInContentUnit)) return null;
  if (requestedInContentUnit <= 0) return null;

  // Calculate how many packages are needed
  const exactPackages = requestedInContentUnit / contentQty;
  const packageCount = Math.ceil(exactPackages);
  const totalPhysicalQty = packageCount * contentQty;
  const totalPricePaise = packageCount * pricePerPackagePaise;
  const exactMatch = Math.abs(exactPackages - packageCount) < 1e-9;

  let suggestion: string | undefined;
  if (!exactMatch) {
    suggestion = `We have ${formatQty(contentQty)} ${contentUnit} per ${product.unit}. ` +
      `${formatQty(requestedInContentUnit)} ${contentUnit} is not an exact package multiple. ` +
      `Suggest ${packageCount} ${product.unit}(${formatQty(totalPhysicalQty)} ${contentUnit}).`;
  }

  return {
    packageCount,
    contentQtyPerPackage: contentQty,
    contentUnit,
    totalPhysicalQty,
    pricePerPackagePaise,
    totalPricePaise,
    exactMatch,
    requestedQty: requestedInContentUnit,
    requestedUnit: contentUnit,
    suggestion,
  };
}

/**
 * Suggest package combinations for a requested physical quantity.
 * Used when a customer requests a quantity that doesn't match package contents exactly.
 *
 * @param product - The product with package content info
 * @param requestedQty - The physical quantity the customer wants
 * @returns Array of package suggestions, sorted by closeness to requested quantity
 */
export function suggestPackageCombinations(
  product: Product,
  requestedQty: number,
  requestedUnit?: string,
): PackagePriceResult[] {
  if (!isPackagedProduct(product)) return [];

  const contentQty = Number(product.content_qty);
  const pricePerPackagePaise = product.price_paise;
  const contentUnit = product.content_unit!;

  const requestedInContentUnit = requestedUnit
    ? requestedToContentQty(product, requestedQty, requestedUnit)
    : requestedQty;
  if (requestedInContentUnit === null || !Number.isFinite(requestedInContentUnit)) return [];
  if (requestedInContentUnit <= 0) return [];

  // Never suggest more packages than the shop actually has in stock, but do
  // cover the requested quantity (e.g. 1 kg of 100 g packets needs 10).
  const availablePackages = getAvailablePackages(product);
  if (availablePackages === 0) return [];

  const neededPackages = Math.ceil(requestedInContentUnit / contentQty);
  const maxPackages = Math.min(Math.max(5, neededPackages), availablePackages);
  const suggestions: PackagePriceResult[] = [];

  // Suggest 1 to 5 packages
  for (let packageCount = 1; packageCount <= maxPackages; packageCount++) {
    const totalPhysicalQty = packageCount * contentQty;
    const totalPricePaise = packageCount * pricePerPackagePaise;
    const exactMatch = Math.abs(totalPhysicalQty - requestedInContentUnit) < 1e-9;

    suggestions.push({
      packageCount,
      contentQtyPerPackage: contentQty,
      contentUnit,
      totalPhysicalQty,
      pricePerPackagePaise,
      totalPricePaise,
      exactMatch,
      requestedQty: requestedInContentUnit,
      requestedUnit: contentUnit,
    });
  }

  // Sort by closeness to requested quantity, then by package count
  suggestions.sort((a, b) => {
    const diffA = Math.abs(a.totalPhysicalQty - requestedInContentUnit);
    const diffB = Math.abs(b.totalPhysicalQty - requestedInContentUnit);
    if (diffA !== diffB) return diffA - diffB;
    return a.packageCount - b.packageCount;
  });

  return suggestions;
}


/**
 * Calculate the total for multiple line items.
 * All prices must be in paise.
 */
export function calculateTotal(items: LinePriceResult[]): number {
  return items.reduce((sum, item) => sum + item.lineTotalPaise, 0);
}
