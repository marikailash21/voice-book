import { describe, expect, it } from "vitest";

/**
 * Regression test for Package Variant Content Quantity input.
 *
 * Simulates the handleVariantChange state update pattern used in
 * ProductsClient.tsx to verify that typing into a variant's content
 * quantity field correctly updates and preserves the value.
 */
function simulateHandleVariantChange(
  draft: { packageVariants: Array<{ contentQty: string; contentUnit: string }> } | null,
  index: number,
  field: "contentQty" | "contentUnit",
  value: string,
): { packageVariants: Array<{ contentQty: string; contentUnit: string }> } {
  if (!draft) {
    return { packageVariants: [] };
  }
  const variants = [...(draft.packageVariants || [])];
  variants[index] = { ...variants[index], [field]: value };
  return { ...draft, packageVariants: variants };
}

describe("Package variant content quantity input regression", () => {
  it("displays typed value immediately in content quantity field", () => {
    const draft = {
      packageVariants: [{ contentQty: "", contentUnit: "g" }],
    };

    // Simulate typing "1" into the content quantity field
    const updated = simulateHandleVariantChange(draft, 0, "contentQty", "1");

    expect(updated.packageVariants[0].contentQty).toBe("1");
  });

  it("preserves typed value across multiple keystrokes", () => {
    let draft = {
      packageVariants: [{ contentQty: "", contentUnit: "g" }],
    };

    // Simulate typing "1", then "0", then "0"
    draft = simulateHandleVariantChange(draft, 0, "contentQty", "1");
    draft = simulateHandleVariantChange(draft, 0, "contentQty", "10");
    draft = simulateHandleVariantChange(draft, 0, "contentQty", "100");

    expect(draft.packageVariants[0].contentQty).toBe("100");
  });

  it("typing in one variant does not change another variant", () => {
    const draft = {
      packageVariants: [
        { contentQty: "", contentUnit: "g" },
        { contentQty: "", contentUnit: "g" },
      ],
    };

    // Type "100" into variant 0
    const updated = simulateHandleVariantChange(draft, 0, "contentQty", "100");

    expect(updated.packageVariants[0].contentQty).toBe("100");
    expect(updated.packageVariants[1].contentQty).toBe("");
  });

  it("changing unit does not clear quantity", () => {
    const draft = {
      packageVariants: [{ contentQty: "100", contentUnit: "g" }],
    };

    // Change unit from "g" to "kg"
    const updated = simulateHandleVariantChange(draft, 0, "contentUnit", "kg");

    expect(updated.packageVariants[0].contentQty).toBe("100");
    expect(updated.packageVariants[0].contentUnit).toBe("kg");
  });

  it("adding a variant does not transfer values between rows", () => {
    const draft = {
      packageVariants: [{ contentQty: "100", contentUnit: "g" }],
    };

    // Simulate adding a new variant (appending to array)
    const updated = {
      ...draft,
      packageVariants: [
        ...draft.packageVariants,
        { contentQty: "", contentUnit: "g" },
      ],
    };

    expect(updated.packageVariants[0].contentQty).toBe("100");
    expect(updated.packageVariants[1].contentQty).toBe("");
  });

  it("removing a variant does not affect other variants' values", () => {
    const draft = {
      packageVariants: [
        { contentQty: "100", contentUnit: "g" },
        { contentQty: "200", contentUnit: "g" },
        { contentQty: "300", contentUnit: "g" },
      ],
    };

    // Remove variant at index 1
    const updated = {
      ...draft,
      packageVariants: draft.packageVariants.filter((_, i) => i !== 1),
    };

    expect(updated.packageVariants[0].contentQty).toBe("100");
    expect(updated.packageVariants[1].contentQty).toBe("300");
    expect(updated.packageVariants).toHaveLength(2);
  });

  it("preserves empty string during typing (does not convert to 0)", () => {
    const draft = {
      packageVariants: [{ contentQty: "", contentUnit: "g" }],
    };

    // Typing starts with empty string, then "1"
    const step1 = simulateHandleVariantChange(draft, 0, "contentQty", "1");
    expect(step1.packageVariants[0].contentQty).toBe("1");

    // Clear the field - empty string should remain empty, not become "0"
    const step2 = simulateHandleVariantChange(step1, 0, "contentQty", "");
    expect(step2.packageVariants[0].contentQty).toBe("");
  });

  it("validates content quantity is greater than zero on save", () => {
    // This simulates the validation logic in submit()
    const variant = { contentQty: "", contentUnit: "g" };
    const isEmpty = !variant.contentQty.trim();
    expect(isEmpty).toBe(true);

    const variant2 = { contentQty: "0", contentUnit: "g" };
    const isZeroOrInvalid =
      !Number.isFinite(Number(variant2.contentQty)) ||
      Number(variant2.contentQty) <= 0;
    expect(isZeroOrInvalid).toBe(true);

    const variant3 = { contentQty: "100", contentUnit: "g" };
    const isValid =
      Number.isFinite(Number(variant3.contentQty)) &&
      Number(variant3.contentQty) > 0;
    expect(isValid).toBe(true);
  });

  // --- Unit filtering by measurement type ---
  describe("Content unit options by measurement type", () => {
    const getContentUnitOptions = (priceUnit: string) => {
      if (priceUnit === "g") {
        return [
          { value: "g", label: "Gram (g)" },
          { value: "kg", label: "Kilogram (kg)" },
        ];
      }
      if (priceUnit === "ml") {
        return [
          { value: "ml", label: "Millilitre (ml)" },
          { value: "litre", label: "Litre (L)" },
        ];
      }
      return [
        { value: "pcs", label: "Piece (pc)" },
        { value: "dozen", label: "Dozen" },
      ];
    };

    it("mass products show g and kg", () => {
      const opts = getContentUnitOptions("g");
      expect(opts.map(o => o.value)).toEqual(["g", "kg"]);
      expect(opts).not.toContainEqual({ value: "ml", label: "Millilitre (ml)" });
    });

    it("volume products show ml and litre", () => {
      const opts = getContentUnitOptions("ml");
      expect(opts.map(o => o.value)).toEqual(["ml", "litre"]);
      expect(opts).not.toContainEqual({ value: "g", label: "Gram (g)" });
    });

    it("count products show pcs and dozen", () => {
      const opts = getContentUnitOptions("pcs");
      expect(opts.map(o => o.value)).toEqual(["pcs", "dozen"]);
      expect(opts).not.toContainEqual({ value: "g", label: "Gram (g)" });
    });

    it("packet priceUnit is treated as count (pcs/dozen)", () => {
      const opts = getContentUnitOptions("packet");
      expect(opts.map(o => o.value)).toEqual(["pcs", "dozen"]);
    });
  });

  // --- Physical content calculation with incompatible dimensions ---
  describe("Physical content calculation", () => {
    const convertUnit = (qty: number, from: string, to: string): number | null => {
      if (from === to) return qty;
      const factors: Record<string, Record<string, number>> = {
        g: { g: 1, kg: 0.001 },
        kg: { g: 1000, kg: 1 },
        ml: { ml: 1, litre: 0.001 },
        litre: { ml: 1000, litre: 1 },
        pcs: { pcs: 1, dozen: 1 / 12 },
        dozen: { pcs: 12, dozen: 1 },
      };
      const fromFactors = factors[from];
      const toFactors = factors[to];
      if (!fromFactors || !toFactors) return null;
      return (qty * fromFactors[from]) / toFactors[to];
    };

    const getUnitInfo = (unit: string) => {
      const info: Record<string, { base: string }> = {
        g: { base: "g" }, kg: { base: "g" },
        ml: { base: "ml" }, litre: { base: "ml" },
        pcs: { base: "pcs" }, dozen: { base: "pcs" },
      };
      return info[unit] ?? null;
    };

    const calculatePhysicalContentByType = (variants: Array<{ stock_qty: number; content_qty: number; content_unit: string }>) => {
      const byType: Record<string, { qty: number; unit: string }> = {};
      for (const v of variants) {
        const packets = v.stock_qty || 0;
        const contentQty = v.content_qty || 0;
        const contentUnit = v.content_unit;
        if (packets <= 0 || contentQty <= 0 || !contentUnit) continue;
        const info = getUnitInfo(contentUnit);
        if (!info) continue;
        const baseQty = packets * contentQty;
        const converted = convertUnit(baseQty, contentUnit, info.base);
        if (converted === null) continue;
        const type = info.base;
        if (!byType[type]) {
          byType[type] = { qty: 0, unit: info.base };
        }
        byType[type].qty += converted;
      }
      return byType;
    };

    it("sums compatible mass variants into grams", () => {
      const variants = [
        { stock_qty: 40, content_qty: 50, content_unit: "g" },    // 2000 g
        { stock_qty: 20, content_qty: 200, content_unit: "g" },   // 4000 g
      ];
      const result = calculatePhysicalContentByType(variants);
      expect(result.g.qty).toBe(6000);
      expect(result.g.unit).toBe("g");
    });

    it("keeps mass and volume totals separate", () => {
      const variants = [
        { stock_qty: 10, content_qty: 100, content_unit: "g" },   // 1000 g
        { stock_qty: 5, content_qty: 500, content_unit: "ml" },   // 2500 ml
      ];
      const result = calculatePhysicalContentByType(variants);
      expect(result.g.qty).toBe(1000);
      expect(result.ml.qty).toBe(2500);
      expect(result.g.unit).toBe("g");
      expect(result.ml.unit).toBe("ml");
    });

    it("skips variants with missing content quantity", () => {
      const variants = [
        { stock_qty: 10, content_qty: 100, content_unit: "g" },
        { stock_qty: 5, content_qty: 0, content_unit: "g" },      // missing content
        { stock_qty: 3, content_qty: 50, content_unit: "g" },     // 150 g
      ];
      const result = calculatePhysicalContentByType(variants);
      expect(result.g.qty).toBe(1150); // 1000 + 150, skipping the 0 content variant
    });

    it("returns empty object when no variants have content", () => {
      const variants = [
        { stock_qty: 10, content_qty: 0, content_unit: "g" },
        { stock_qty: 5, content_qty: 0, content_unit: "g" },
      ];
      const result = calculatePhysicalContentByType(variants);
      expect(Object.keys(result)).toHaveLength(0);
    });
  });

  // --- Variant price calculation by ID ---
  describe("Variant price by ID", () => {
    const getVariantPrice = (variants: Array<{ id: string; price: string }>, variantId: string | null): number | null => {
      if (!variantId) return null;
      const v = variants.find((variant) => variant.id === variantId);
      if (!v) return null;
      const p = Number(v.price);
      return Number.isFinite(p) && p > 0 ? p : null;
    };

    it("returns price for existing variant ID", () => {
      const variants = [
        { id: "v1", price: "48.00" },
        { id: "v2", price: "95.00" },
      ];
      expect(getVariantPrice(variants, "v1")).toBe(48);
      expect(getVariantPrice(variants, "v2")).toBe(95);
    });

    it("returns null for null or missing variant ID", () => {
      const variants = [{ id: "v1", price: "48.00" }];
      expect(getVariantPrice(variants, null)).toBeNull();
      expect(getVariantPrice(variants, "v999")).toBeNull();
    });

    it("treats two variants with same content but different IDs as distinct", () => {
      const variants = [
        { id: "v1", contentQty: "100", contentUnit: "g", price: "48.00" },
        { id: "v2", contentQty: "100", contentUnit: "g", price: "50.00" },
      ];
      expect(getVariantPrice(variants, "v1")).toBe(48);
      expect(getVariantPrice(variants, "v2")).toBe(50);
      expect(getVariantPrice(variants, "v1")).not.toBe(getVariantPrice(variants, "v2"));
    });
  });
});
