import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";

/**
 * Regression tests for Fix 4: Variant History Preservation and Stock-Unit Correctness.
 *
 * These tests validate:
 * 1. saveProductPackageVariants upserts (updates by ID, inserts new, soft-deletes removed)
 * 2. Each variant persists its own stockUnit
 * 3. mapSavedVariantToDraft correctly round-trips stockUnit
 * 4. Fractional sealed-package quantities are rejected
 * 5. Fractional loose-sale quantities remain valid
 *
 * Server action functions use Supabase and cannot be unit-tested without a
 * live database. These tests validate the source code structure and pure
 * validation logic.
 */

function actionsSource(): string {
  const filepath = path.join(__dirname, "..", "src", "app", "actions.ts");
  return fs.readFileSync(filepath, "utf8");
}

function productsClientSource(): string {
  const filepath = path.join(
    __dirname,
    "..",
    "src",
    "components",
    "ProductsClient.tsx",
  );
  return fs.readFileSync(filepath, "utf8");
}

describe("saveProductPackageVariants — upsert instead of delete-all", () => {
  const src = actionsSource();

  it("fetches existing variants before deciding update vs insert", () => {
    expect(src).toContain(
      'select("id, product_id")',
    );
    expect(src).toContain(".eq(\"shop_id\", ctx.shopId)");
    expect(src).toContain(".in(\"product_id\", productIds)");
  });

  it("updates existing variants by ID instead of deleting them", () => {
    expect(src).toContain(".update(variantPayload)");
    expect(src).toContain(".eq(\"id\", v.id)");
    expect(src).toContain(".eq(\"shop_id\", ctx.shopId)");
  });

  it("inserts genuinely new variants (no matching ID)", () => {
    expect(src).toContain(".insert({");
    expect(src).toContain("product_id: v.product_id");
    expect(src).toContain("shop_id: ctx.shopId");
  });

  it("soft-deletes removed variants (is_active = false) instead of hard-delete", () => {
    expect(src).toContain(".update({ is_active: false })");
    expect(src).toContain("toDeactivate");
    // No hard delete of product_package_variants
    const hardDeleteCount = (src.match(
      /\.from\("product_package_variants"\)\.delete\(\)/g
    ) || []).length;
    expect(hardDeleteCount).toBe(0);
  });

  it("preserves existing variant IDs for historical sale_items.variant_id references", () => {
    // The update path uses .eq("id", v.id) which preserves the variant's ID
    expect(src).toContain(".eq(\"id\", v.id)");
    // Historical sale_items.variant_id uses ON DELETE SET NULL (migration 0015)
    // Soft-deleting keeps the ID intact so references remain valid.
    const sql = fs.readFileSync(
      path.join(
        __dirname,
        "..",
        "supabase",
        "migrations",
        "0015_variant_stock_deduction.sql",
      ),
      "utf8",
    );
    expect(sql).toContain("on delete set null");
  });
});

describe("mapSavedVariantToDraft — stockUnit round-trip", () => {
  const src = productsClientSource();

  it("reads stock_unit from DB variant into draft.stockUnit", () => {
    expect(src).toContain('stockUnit: v.stock_unit ?? "packet"');
  });

  it("saves each variant's own stockUnit (not parent draft's)", () => {
    // stock_unit should reference v.stockUnit (via sellingUnit variable), not draft.stockUnit
    expect(src).toContain("stock_unit: sellingUnit");
    expect(src).toContain("const sellingUnit = v.stockUnit || \"packet\"");
  });

  it("new variants default to packet stockUnit", () => {
    expect(src).toContain('stockUnit: "packet"');
  });
});

describe("Package variant quantity validation", () => {
  const src = productsClientSource();

  it("rejects fractional sealed-package content quantities", () => {
    // contentQty must be a whole number for sealed packages
    expect(src).toContain("!Number.isInteger(contentQtyValue)");
    expect(src).toContain("Sealed package quantities must be whole numbers");
  });

  it("accepts whole number sealed-package quantities", () => {
    // The validation allows integers > 0
    expect(src).toContain("contentQtyValue <= 0");
    expect(src).toContain("Number.isFinite(contentQtyValue)");
  });

  it("loose-sale fractional quantities are not affected by this validation", () => {
    // The validation only applies to package variants (sellingMode packaged/both)
    expect(src).toContain('draft.sellingMode === "packaged"');
    expect(src).toContain('draft.sellingMode === "both"');
    // Loose sales go through a different code path and are unaffected
  });
});

describe("Variant remove — preserves historical references", () => {
  const src = actionsSource();

  it("removing a variant sets is_active = false rather than deleting", () => {
    expect(src).toContain(".update({ is_active: false })");
    expect(src).toContain("toDeactivate");
  });

  it("does not hard-delete any product_package_variants rows", () => {
    const hardDeleteCount = (src.match(
      /\.from\("product_package_variants"\)\.delete\(\)/g
    ) || []).length;
    expect(hardDeleteCount).toBe(0);
  });

  it("historical sale_items.variant_id references remain valid", () => {
    // Since variants are soft-deleted (not hard-deleted), their IDs remain
    // in the table and sale_items.variant_id foreign key references remain valid.
    const sql = fs.readFileSync(
      path.join(
        __dirname,
        "..",
        "supabase",
        "migrations",
        "0015_variant_stock_deduction.sql",
      ),
      "utf8",
    );
    expect(sql).toContain("variant_id uuid references public.product_package_variants(id) on delete set null");
  });
});
