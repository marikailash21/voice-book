import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import {
  getStockQtyForSellingQty,
  getStockInSellingUnits,
  normalizeSaleLine,
  isPackagedProduct,
  type ProductMeasurement,
} from "@/lib/ai/inventory";

/**
 * Regression tests for Fix 2: Inventory Transaction Safety.
 *
 * These tests validate:
 * 1. The migration SQL contains `SELECT ... FOR UPDATE` on variant rows.
 * 2. The migration SQL adds a CHECK constraint `stock_qty >= 0` on variants.
 * 3. The migration SQL adds a negative-stock trigger on variants.
 * 4. The `create_sale` RPC locks variant rows before checking stock.
 *
 * NOTE: Concurrency against a real Supabase database cannot be tested in this
 * environment (no live Postgres instance). These tests validate the migration
 * SQL statically and the pure TypeScript inventory functions (already covered
 * by inventory.test.ts). True concurrency testing requires a live database.
 */

function migrationSql(filename: string): string {
  const filepath = path.join(
    __dirname,
    "..",
    "supabase",
    "migrations",
    filename,
  );
  return fs.readFileSync(filepath, "utf8");
}

describe("Migration 0018 — variant row locking and negative stock prevention", () => {
  const sql = migrationSql("0018_prevent_negative_variant_stock.sql");

  it("adds CHECK constraint stock_qty >= 0 on product_package_variants", () => {
    expect(sql).toContain("check (stock_qty >= 0)");
    expect(sql).toContain(
      "product_package_variants_stock_qty_non_negative",
    );
  });

  it("adds a trigger function prevent_negative_variant_stock", () => {
    expect(sql).toContain("create or replace function public.prevent_negative_variant_stock()");
    expect(sql).toContain("if new.stock_qty < 0 then");
    expect(sql).toContain("raise exception 'insufficient stock for package variant %'");
  });

  it("creates trigger product_package_variants_no_negative_stock", () => {
    expect(sql).toContain(
      "create trigger product_package_variants_no_negative_stock",
    );
    expect(sql).toContain(
      "before update of stock_qty on public.product_package_variants",
    );
  });

  it("uses SELECT ... FOR UPDATE when locking variant rows (first pass)", () => {
    // The first-pass variant SELECT should lock the row
    const variantSelectForUpdate = sql.match(
      /select \* into v_variant from public\.product_package_variants[\s\S]*?where id = v_variant_id and shop_id = p_shop_id\s+for update;/,
    );
    expect(variantSelectForUpdate).not.toBeNull();
  });

  it("does NOT silently allow negative variant stock", () => {
    // The CHECK constraint and trigger both prevent negative stock
    expect(sql).toContain("check (stock_qty >= 0)");
    expect(sql).toContain("if new.stock_qty < 0 then");
  });

  it("preserves idempotency key check in create_sale", () => {
    expect(sql).toContain("idempotency_key = p_idempotency_key");
    expect(sql).toContain("return jsonb_build_object('sale_id', v_existing, 'duplicate', true)");
  });

  it("raises 'insufficient variant stock' when variant stock is too low", () => {
    expect(sql).toContain("raise exception 'insufficient variant stock'");
  });

  it("validates variant belongs to the specified product", () => {
    expect(sql).toContain("raise exception 'package variant does not belong to product'");
  });

  it("validates variant exists and is active", () => {
    expect(sql).toContain("raise exception 'package variant not found in shop'");
    expect(sql).toContain("raise exception 'package variant is not active'");
  });
});

describe("Migration 0015 — original variant deduction behavior preserved", () => {
  const sql = migrationSql("0015_variant_stock_deduction.sql");

  it("deducts from variant stock only (not main product stock) for variant sales", () => {
    expect(/update public\.product_package_variants\s+set stock_qty = stock_qty - v_qty/.test(sql)).toBe(true);
  });

  it("deducts from main product stock for loose sales", () => {
    expect(/update public\.products\s+set stock_qty = stock_qty - v_qty/.test(sql)).toBe(true);
  });

  it("inserts stock_movements for variant sales", () => {
    expect(sql).toContain("'sale_variant'");
  });

  it("inserts stock_movements for loose sales", () => {
    expect(sql).toContain("'sale'");
  });
});

describe("Pure inventory functions — regression safety net", () => {

  function product(overrides: Partial<ProductMeasurement> = {}): ProductMeasurement {
    return {
      unit: "packet",
      stock_qty: 10,
      price_paise: 10000,
      content_qty: 100,
      content_unit: "g",
      stock_unit: "packet",
      measurement_type: "mass",
      base_unit: "g",
      ...overrides,
    };
  }

  it("variant-equivalent: 2 packets of 100g deducts 200g from stock", () => {
    const p = product({
      unit: "packet",
      stock_qty: 1000, // 1000 g
      stock_unit: "g",
      content_qty: 100,
      content_unit: "g",
    });
    const n = normalizeSaleLine(p, 2, "packet");
    expect(n).not.toBeNull();
    expect(n!.stockQty).toBe(200); // 2 packets × 100 g
    expect(n!.stockUnit).toBe("g");
  });

  it("loose sale: 1 kg deducts 1 kg from main product stock", () => {
    const p = product({ unit: "kg", stock_qty: 10, stock_unit: "kg" });
    const n = normalizeSaleLine(p, 1, "kg");
    expect(n).not.toBeNull();
    expect(n!.stockQty).toBe(1);
    expect(n!.stockUnit).toBe("kg");
  });

  it("stock check: 5 packets available when stock is 5", () => {
    const p = product({ unit: "packet", stock_qty: 5 });
    expect(getStockInSellingUnits(p)).toBe(5);
  });

  it("stock check: 0 packets when out of stock", () => {
    const p = product({ unit: "packet", stock_qty: 0 });
    expect(getStockInSellingUnits(p)).toBe(0);
  });
});
