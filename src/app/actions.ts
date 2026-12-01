"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { z } from "zod";
import { getShopContext, DEMO_COOKIE, LANG_COOKIE } from "@/lib/shop";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";
import { demoConfigured, supabaseConfigured } from "@/lib/env";
import {
  getProductPricing,
  normalizeSaleLine,
  type ProductMeasurement,
} from "@/lib/ai/inventory";
import type { Lang } from "@/lib/i18n";

export type ActionResult =
  | { ok: true; message?: string; id?: string; total?: number; createdAt?: string }
  | { ok: false; error: string; detail?: string };

function fail(error: string, detail?: string): ActionResult {
  return { ok: false, error, detail };
}

function dbMessage(message: string): string {
  const normalized = message.toLowerCase();
  if (normalized.includes("not a member") || normalized.includes("row-level security")) return "forbidden";
  if (normalized.includes("credit sale requires")) return "sales.creditNeedsCustomer";
  if (normalized.includes("insufficient stock")) return "sales.insufficientStock";
  if (normalized.includes("product not found")) return "sales.notInCatalogue";
  if (normalized.includes("unit mismatch")) return "sales.unitMismatch";
  if (message.includes("no items")) return "sales.needItems";
  if (normalized.includes("invalid")) return "errors.generic";
  return "errors.db";
}

const paise = z.number().int().min(0).max(1_000_000_000);
const unitPrice = z.number().nonnegative().max(1_000_000_000); // allows fractional paise
const qty = z.number().positive().max(1_000_000);

const saleItemSchema = z.object({
  product_id: z.string().uuid(),
  name: z.string().min(1).max(120),
  qty: qty,
  unit_price_paise: unitPrice,
  unit: z.string().min(1).max(20).default("pcs"),
});

const saleSchema = z.object({
  items: z.array(saleItemSchema).min(1).max(60),
  payment_method: z.literal("cash").default("cash"),
  customer_name: z.string().max(120).default(""),
  note: z.string().max(300).default(""),
  idempotency_key: z.string().min(8).max(80),
  source: z.enum(["manual", "voice", "demo"]).default("manual"),
});

export async function saveSale(input: unknown): Promise<ActionResult> {
  const ctx = await getShopContext();
  if (!ctx) return fail("errors.unauthorized");

  const parsed = saleSchema.safeParse(input);
  if (!parsed.success) return fail("errors.generic");
  const data = parsed.data;

  let customerId: string | null = null;
  if (data.customer_name.trim()) {
    const { data: customer } = await ctx.supabase
      .from("customers")
      .select("id")
      .eq("shop_id", ctx.shopId)
      .ilike("name", data.customer_name.trim())
      .limit(1)
      .maybeSingle();
    customerId = customer?.id ?? null;
  }
  // Server-side validation: products must belong to this shop.
  const productIds = [...new Set(data.items.map((i) => i.product_id).filter(Boolean))] as string[];
  const productsById = new Map<string, ProductMeasurement & { id: string; name: string }>();
  if (productIds.length > 0) {
    const { data: rows, error: lookupError } = await ctx.supabase
      .from("products")
      .select("id, name, unit, stock_qty, stock_unit, content_qty, content_unit, price_paise, base_price_paise, measurement_type, base_unit, selling_mode")
      .eq("shop_id", ctx.shopId)
      .in("id", productIds);
    if (lookupError) return fail("errors.db");
    for (const row of rows ?? []) {
      productsById.set(row.id as string, {
        id: row.id as string,
        name: row.name as string,
        unit: row.unit as string,
        stock_qty: Number(row.stock_qty),
        stock_unit: row.stock_unit ?? null,
        content_qty: row.content_qty ?? null,
        content_unit: row.content_unit ?? null,
        price_paise: Number(row.price_paise),
        base_price_paise: row.base_price_paise == null ? null : Number(row.base_price_paise),
        measurement_type: row.measurement_type ?? null,
        base_unit: row.base_unit ?? null,
        selling_mode: row.selling_mode ?? null,
      });
    }
  }

  const normalizedItems: Array<(typeof data.items)[number] & { stock_qty: number; stock_unit: string }> = [];
  for (const item of data.items) {
    const product = productsById.get(item.product_id);
    if (!product) return fail("sales.notInCatalogue");

    const normalized = normalizeSaleLine(product, item.qty, item.unit);
    if (!normalized) return fail("sales.unitMismatch");
    const pricing = getProductPricing(product);
    const serverUnitPricePaise = pricing?.pricePerSellingUnitPaise ?? product.price_paise;
    if (!Number.isFinite(serverUnitPricePaise) || serverUnitPricePaise < 0) return fail("errors.generic");

    normalizedItems.push({
      ...item,
      name: product.name,
      qty: normalized.qty,
      unit: normalized.unit,
      unit_price_paise: serverUnitPricePaise,
      stock_qty: normalized.stockQty,
      stock_unit: normalized.stockUnit,
    });
  }

  const { data: result, error } = await ctx.supabase.rpc("create_sale", {
    p_shop_id: ctx.shopId,
    p_items: normalizedItems,
    p_payment_method: data.payment_method,
    p_customer_id: customerId,
    p_note: [data.customer_name.trim() ? `Customer: ${data.customer_name.trim()}` : "", data.note].filter(Boolean).join(" · ").slice(0, 300),
    p_idempotency_key: data.idempotency_key,
    p_source: data.source,
  });

  if (error) {
    console.error("[saveSale] create_sale rejected the transaction", { code: error.code, message: error.message });
    return fail(dbMessage(error.message), process.env.NODE_ENV === "development" ? error.message.slice(0, 240) : undefined);
  }

  revalidatePath("/sales");
  revalidatePath("/products");
  revalidatePath("/dashboard");
  revalidatePath("/reports");

  const payload = result as { sale_id?: string; total_paise?: number; duplicate?: boolean; created_at?: string } | null;

  return { ok: true, message: "sales.saved", id: payload?.sale_id, total: payload?.total_paise, createdAt: payload?.created_at };
}

const purchaseItemSchema = z.object({
  product_id: z.string().uuid(),
  qty,
  unit_cost_paise: paise,
});

const purchaseSchema = z.object({
  items: z.array(purchaseItemSchema).min(1).max(60),
  supplier: z.string().max(120).default(""),
  payment_method: z.enum(["cash", "upi", "credit"]).default("cash"),
  note: z.string().max(300).default(""),
  idempotency_key: z.string().min(8).max(80),
});

export async function savePurchase(input: unknown): Promise<ActionResult> {
  const ctx = await getShopContext();
  if (!ctx) return fail("errors.unauthorized");

  const parsed = purchaseSchema.safeParse(input);
  if (!parsed.success) return fail("errors.generic");
  const data = parsed.data;

  // Convert purchase quantities to the product's stock unit so that stock_qty
  // stays consistent (e.g. buying packets while stock is tracked in grams).
  const productIds = [...new Set(data.items.map((i) => i.product_id))];
  const productsById = new Map<
    string,
    ProductMeasurement & { id: string; price_paise: number }
  >();
  if (productIds.length > 0) {
    const { data: rows, error: lookupError } = await ctx.supabase
      .from("products")
      .select("id, unit, stock_qty, stock_unit, content_qty, content_unit, price_paise, base_price_paise, measurement_type, base_unit, selling_mode")
      .eq("shop_id", ctx.shopId)
      .in("id", productIds);
    if (lookupError) return fail("errors.db");
    for (const row of rows ?? []) {
      productsById.set(row.id as string, {
        id: row.id as string,
        unit: row.unit as string,
        stock_qty: Number(row.stock_qty),
        stock_unit: row.stock_unit ?? null,
        content_qty: row.content_qty ?? null,
        content_unit: row.content_unit ?? null,
        price_paise: Number(row.price_paise),
        base_price_paise: row.base_price_paise ?? null,
        measurement_type: row.measurement_type ?? null,
        base_unit: row.base_unit ?? null,
        selling_mode: row.selling_mode ?? null,
      });
    }
  }

  const normalizedItems = data.items.map((item) => {
    const product = productsById.get(item.product_id);
    if (!product) return { ...item };
    const normalized = normalizeSaleLine(product, item.qty, product.unit);
    return {
      ...item,
      qty: normalized ? normalized.stockQty : item.qty,
    };
  });

  const { data: result, error } = await ctx.supabase.rpc("create_purchase", {
    p_shop_id: ctx.shopId,
    p_items: normalizedItems,
    p_supplier: data.supplier || null,
    p_payment_method: data.payment_method,
    p_note: data.note,
    p_idempotency_key: data.idempotency_key,
  });

  if (error) return fail(dbMessage(error.message));

  revalidatePath("/dashboard");
  revalidatePath("/purchases");
  revalidatePath("/products");
  revalidatePath("/reports");

  const payload = result as { purchase_id?: string } | null;
  return { ok: true, message: "purchases.saved", id: payload?.purchase_id };
}

const expenseSchema = z.object({
  amount_paise: z.number().int().positive().max(1_000_000_000),
  category: z.string().min(1).max(40),
  note: z.string().max(300).default(""),
  idempotency_key: z.string().min(8).max(80),
});

export async function saveExpense(input: unknown): Promise<ActionResult> {
  const ctx = await getShopContext();
  if (!ctx) return fail("errors.unauthorized");

  const parsed = expenseSchema.safeParse(input);
  if (!parsed.success) return fail("errors.generic");
  const data = parsed.data;

  const { error } = await ctx.supabase.rpc("create_expense", {
    p_shop_id: ctx.shopId,
    p_amount_paise: data.amount_paise,
    p_category: data.category,
    p_note: data.note,
    p_idempotency_key: data.idempotency_key,
  });

  if (error) return fail(dbMessage(error.message));

  revalidatePath("/dashboard");
  revalidatePath("/expenses");
  revalidatePath("/reports");
  return { ok: true, message: "expenses.saved" };
}

const editExpenseSchema = z.object({
  expense_id: z.string().uuid(),
  amount_paise: z.number().int().positive().max(1_000_000_000),
  category: z.string().min(1).max(40),
  note: z.string().max(300).default(""),
});

export async function editExpense(input: unknown): Promise<ActionResult> {
  const ctx = await getShopContext();
  if (!ctx) return fail("errors.unauthorized");

  const parsed = editExpenseSchema.safeParse(input);
  if (!parsed.success) return fail("errors.generic");
  const data = parsed.data;

  const { error } = await ctx.supabase.rpc("edit_expense", {
    p_shop_id: ctx.shopId,
    p_expense_id: data.expense_id,
    p_amount_paise: data.amount_paise,
    p_category: data.category,
    p_note: data.note,
  });

  if (error) return fail(dbMessage(error.message));

  revalidatePath("/dashboard");
  revalidatePath("/expenses");
  revalidatePath("/reports");
  return { ok: true, message: "expenses.edited" };
}

const productSchema = z
  .object({
    id: z.string().uuid().optional(),
    name: z.string().min(1).max(120),
    name_ta: z.string().max(120).optional().default(""),
    unit: z.string().min(1).max(20).default("pcs"),
    category: z.string().max(40).optional().default(""),
    price_paise: paise.optional(),
    cost_paise: paise,
    stock_qty: z.number().min(0).max(1_000_000).default(0),
    low_stock_qty: z.number().min(0).max(1_000_000).default(5),
    expiry_date: z.string().max(10).nullable().optional(),
    /** Physical quantity inside one selling unit (e.g. 100 for a 100g butter packet). */
    content_qty: z.number().gt(0).max(1_000_000).nullable().optional(),
    /** Physical unit of the contents: g, kg, ml, litre or pcs. */
    content_unit: z.enum(["g", "kg", "ml", "litre", "pcs", "dozen"]).nullable().optional(),
    /** Unit in which stock is tracked. Defaults to selling unit. */
    stock_unit: z.enum(["g", "kg", "ml", "litre", "pcs", "dozen", "packet", "bottle", "box", "bag", "sachet", "cover", "tin", "jar"]).nullable().optional(),
    /** Physical dimension: mass, volume, or count. */
    measurement_type: z.enum(["mass", "volume", "count"]).nullable().optional(),
    /** Primary pricing basis: g (mass), ml (volume), pcs (count), packet (count). */
    base_unit: z.enum(["g", "ml", "pcs", "packet"]).nullable().optional(),
    /** Primary price per base unit (g for mass, ml for volume, pcs for count). */
    base_price_paise: paise.optional(),
    /** Whether the product can be sold loose, in packages, or both. */
    selling_mode: z.enum(["loose", "packaged", "both"]).nullable().optional(),
  })
  .refine(
    (data) =>
      (data.content_qty === undefined || data.content_qty === null) ===
      (data.content_unit === undefined || data.content_unit === null),
    { message: "content_qty and content_unit must be provided together" },
  )
  .refine(
    (data) => {
      // At least one of price_paise or base_price_paise must be provided
      const hasPrice = data.price_paise !== undefined && data.price_paise !== null;
      const hasBasePrice = data.base_price_paise !== undefined && data.base_price_paise !== null;
      if (!hasPrice && !hasBasePrice) return false;
      return true;
    },
    { message: "Either price per selling unit or price per base unit is required", path: ["price_paise"] },
  )
  .refine(
    (data) => {
      // If measurement_type is provided, base_unit must match
      if (data.measurement_type === "mass" && data.base_unit && data.base_unit !== "g") return false;
      if (data.measurement_type === "volume" && data.base_unit && data.base_unit !== "ml") return false;
      if (data.measurement_type === "count" && data.base_unit && !["pcs", "packet"].includes(data.base_unit)) return false;
      return true;
    },
    { message: "base_unit must match measurement_type (mass→g, volume→ml, count→pcs)", path: ["base_unit"] },
  )
  .refine(
    (data) => {
      // content_unit must be compatible with measurement_type
      if (!data.measurement_type || !data.content_unit) return true;
      if (data.measurement_type === "mass" && !["g", "kg"].includes(data.content_unit)) return false;
      if (data.measurement_type === "volume" && !["ml", "litre"].includes(data.content_unit)) return false;
      if (data.measurement_type === "count" && !["pcs", "dozen"].includes(data.content_unit)) return false;
      return true;
    },
    { message: "content_unit must match measurement_type (mass→g/kg, volume→ml/litre, count→pcs/dozen)", path: ["content_unit"] },
  );

export async function saveProduct(input: unknown): Promise<ActionResult> {
  const ctx = await getShopContext();
  if (!ctx) return fail("errors.unauthorized");

  const parsed = productSchema.safeParse(input);
  if (!parsed.success) return fail("errors.generic");
  const data = parsed.data;

  const row = {
    shop_id: ctx.shopId,
    name: data.name.trim(),
    name_ta: data.name_ta?.trim() || null,
    unit: data.unit.trim() || "pcs",
    category: data.category?.trim() || null,
    price_paise: data.price_paise,
    cost_paise: data.cost_paise,
    stock_qty: data.stock_qty,
    low_stock_qty: data.low_stock_qty,
    expiry_date: data.expiry_date || null,
    content_qty: data.content_qty ?? null,
    content_unit: data.content_unit ?? null,
    stock_unit: data.stock_unit ?? null,
    measurement_type: data.measurement_type ?? null,
    base_unit: data.base_unit ?? null,
    base_price_paise: data.base_price_paise ?? null,
    selling_mode: data.selling_mode ?? null,
  };

  if (data.id) {
    const { error } = await ctx.supabase
      .from("products")
      .update(row)
      .eq("id", data.id)
      .eq("shop_id", ctx.shopId);
    if (error) return fail(dbMessage(error.message));
  } else {
    const { error } = await ctx.supabase.from("products").insert(row);
    if (error) return fail(dbMessage(error.message));
  }

  revalidatePath("/products");
  revalidatePath("/dashboard");
  return { ok: true, message: "products.saved" };
}

// ---------------------------------------------------------------------------
// Product package variants
// ---------------------------------------------------------------------------

const packageVariantSchema = z.object({
  id: z.string().uuid().optional(),
  product_id: z.string().uuid(),
  package_name: z.string().min(1).max(80),
  content_qty: z.number().gt(0).max(1_000_000),
  content_unit: z.enum(["g", "kg", "ml", "litre", "pcs", "dozen"]),
  price_paise: paise,
  stock_qty: z.number().min(0).max(1_000_000).default(0),
  stock_unit: z.string().min(1).max(20).optional(),
  low_stock_threshold: z.number().min(0).max(1_000_000).default(5),
  is_active: z.boolean().default(true),
});

export async function saveProductPackageVariants(input: unknown): Promise<ActionResult> {
  const ctx = await getShopContext();
  if (!ctx) return fail("errors.unauthorized");

  const parsed = z.array(packageVariantSchema).safeParse(input);
  if (!parsed.success) return fail("errors.generic");
  const variants = parsed.data;

  // Verify all products belong to this shop
  const productIds = [...new Set(variants.map((v) => v.product_id))];
  const { data: products, error: lookupError } = await ctx.supabase
    .from("products")
    .select("id, measurement_type")
    .eq("shop_id", ctx.shopId)
    .in("id", productIds);
  if (lookupError) return fail("errors.db");
  if (!products || products.length !== productIds.length) {
    return fail("sales.notInCatalogue");
  }

  // Validate content_unit compatibility with measurement_type
  const productMap = new Map(products.map((p) => [p.id, p]));
  for (const v of variants) {
    const product = productMap.get(v.product_id);
    if (!product) continue;
    const mt = product.measurement_type;
    if (mt === "mass" && !["g", "kg"].includes(v.content_unit)) return fail("errors.generic");
    if (mt === "volume" && !["ml", "litre"].includes(v.content_unit)) return fail("errors.generic");
    if (mt === "count" && !["pcs", "dozen"].includes(v.content_unit)) return fail("errors.generic");
  }

  // Upsert variants: update existing by ID, insert new ones, soft-delete removed
  const { data: existingVariants, error: lookupErr } = await ctx.supabase
    .from("product_package_variants")
    .select("id, product_id")
    .eq("shop_id", ctx.shopId)
    .in("product_id", productIds);
  if (lookupErr) return fail(dbMessage(lookupErr.message));

  const existingVariantIds = new Set((existingVariants ?? []).map((v) => v.id));
  const incomingVariantIds = new Set(
    variants.map((v) => v.id).filter((id): id is string => id !== undefined)
  );

  // Soft-delete variants that exist in DB but are no longer in the input.
  // This preserves historical sale_items.variant_id references (ON DELETE SET NULL
  // would break them) and existing stock records.
  const toDeactivate = (existingVariants ?? []).filter(
    (v) => v.id && !incomingVariantIds.has(v.id)
  );
  for (const v of toDeactivate) {
    await ctx.supabase
      .from("product_package_variants")
      .update({ is_active: false })
      .eq("id", v.id)
      .eq("shop_id", ctx.shopId);
  }

  for (const v of variants) {
    const variantPayload = {
      package_name: v.package_name.trim(),
      content_qty: v.content_qty,
      content_unit: v.content_unit,
      price_paise: v.price_paise,
      stock_qty: v.stock_qty,
      stock_unit: v.stock_unit ?? null,
      low_stock_threshold: v.low_stock_threshold ?? 5,
      is_active: v.is_active,
    };

    if (v.id && existingVariantIds.has(v.id)) {
      // Update existing variant in place — preserves its ID so historical
      // sale_items.variant_id references remain valid.
      const { error: updateError } = await ctx.supabase
        .from("product_package_variants")
        .update(variantPayload)
        .eq("id", v.id)
        .eq("shop_id", ctx.shopId);
      if (updateError) return fail(dbMessage(updateError.message));
    } else {
      // Insert genuinely new variant.
      const { error: insertError } = await ctx.supabase
        .from("product_package_variants")
        .insert({
          product_id: v.product_id,
          shop_id: ctx.shopId,
          ...variantPayload,
        });
      if (insertError) return fail(dbMessage(insertError.message));
    }
  }

  revalidatePath("/products");
  return { ok: true, message: "products.saved" };
}

const listPackageVariantsSchema = z.object({
  product_id: z.string().uuid(),
});

export async function listProductPackageVariants(input: unknown): Promise<ActionResult> {
  const ctx = await getShopContext();
  if (!ctx) return fail("errors.unauthorized");

  const parsed = listPackageVariantsSchema.safeParse(input);
  if (!parsed.success) return fail("errors.generic");

  const { data, error } = await ctx.supabase
    .from("product_package_variants")
    .select("*")
    .eq("product_id", parsed.data.product_id)
    .eq("shop_id", ctx.shopId)
    .order("created_at", { ascending: true });

  if (error) return fail(dbMessage(error.message));
  return { ok: true, id: JSON.stringify(data ?? []) };
}

export async function deleteProduct(id: string): Promise<ActionResult> {
  const ctx = await getShopContext();
  if (!ctx) return fail("errors.unauthorized");

  const parsed = z.string().uuid().safeParse(id);
  if (!parsed.success) return fail("errors.generic");

  const { error } = await ctx.supabase
    .from("products")
    .update({ is_active: false })
    .eq("id", id)
    .eq("shop_id", ctx.shopId);

  if (error) return fail(dbMessage(error.message));

  revalidatePath("/products");
  return { ok: true };
}

const stockSchema = z.object({
  product_id: z.string().uuid(),
  delta: z.number().min(-1_000_000).max(1_000_000),
});

export async function adjustStock(input: unknown): Promise<ActionResult> {
  const ctx = await getShopContext();
  if (!ctx) return fail("errors.unauthorized");

  const parsed = stockSchema.safeParse(input);
  if (!parsed.success || parsed.data.delta === 0) return fail("errors.generic");

  const { error } = await ctx.supabase.rpc("adjust_stock", {
    p_shop_id: ctx.shopId,
    p_product_id: parsed.data.product_id,
    p_delta: parsed.data.delta,
    p_reason: "manual",
  });

  if (error) return fail(dbMessage(error.message));

  revalidatePath("/products");
  return { ok: true };
}

const customerSchema = z.object({
  name: z.string().min(1).max(80),
  phone: z.string().max(20).optional().default(""),
});

export async function addCustomer(input: unknown): Promise<ActionResult> {
  const ctx = await getShopContext();
  if (!ctx) return fail("errors.unauthorized");

  const parsed = customerSchema.safeParse(input);
  if (!parsed.success) return fail("errors.generic");

  const { data, error } = await ctx.supabase
    .from("customers")
    .insert({
      shop_id: ctx.shopId,
      name: parsed.data.name.trim(),
      phone: parsed.data.phone?.trim() || null,
    })
    .select("id")
    .single();

  if (error) return fail(dbMessage(error.message));

  revalidatePath("/account");
  return { ok: true, message: "account.customerSaved", id: data?.id };
}

const repaymentSchema = z.object({
  customer_id: z.string().uuid(),
  amount_paise: z.number().int().positive().max(1_000_000_000),
  note: z.string().max(300).default(""),
  idempotency_key: z.string().min(8).max(80),
});

export async function recordRepayment(input: unknown): Promise<ActionResult> {
  const ctx = await getShopContext();
  if (!ctx) return fail("errors.unauthorized");

  const parsed = repaymentSchema.safeParse(input);
  if (!parsed.success) return fail("errors.generic");
  const data = parsed.data;

  const { error } = await ctx.supabase.rpc("record_repayment", {
    p_shop_id: ctx.shopId,
    p_customer_id: data.customer_id,
    p_amount_paise: data.amount_paise,
    p_note: data.note,
    p_idempotency_key: data.idempotency_key,
  });

  if (error) return fail(dbMessage(error.message));

  revalidatePath("/account");
  revalidatePath("/dashboard");
  revalidatePath("/reports");
  return { ok: true, message: "account.paymentSaved" };
}

// ---------------------------------------------------------------------------
// Session / language
// ---------------------------------------------------------------------------

export async function setLanguage(lang: Lang): Promise<ActionResult> {
  const store = await cookies();
  store.set(LANG_COOKIE, lang === "en" ? "en" : "ta", {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });

  if (supabaseConfigured()) {
    try {
      const supabase = await createServerSupabase();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user) {
        await supabase.from("profiles").upsert({ id: user.id, language: lang });
      }
    } catch {
      // Language still persisted in the cookie.
    }
  }

  revalidatePath("/", "layout");
  return { ok: true };
}

export async function setTheme(theme: string): Promise<ActionResult> {
  const store = await cookies();
  store.set("vb_theme", theme, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function startDemo(): Promise<void> {
  if (!demoConfigured()) redirect("/?setup=1");
  const store = await cookies();
  store.set(DEMO_COOKIE, "1", { path: "/", maxAge: 60 * 60 * 24, sameSite: "lax" });
  redirect("/dashboard");
}

export async function resetDemo(): Promise<ActionResult> {
  const store = await cookies();
  if (store.get(DEMO_COOKIE)?.value !== "1") return fail("errors.forbidden");
  if (!demoConfigured()) return fail("errors.notConfigured");

  const admin = createAdminSupabase();
  const { error } = await admin.rpc("reset_demo");
  if (error) return fail("errors.db");
  const { error: inventoryError } = await admin.rpc("apply_demo_inventory");
  if (inventoryError) return fail("errors.db");

  revalidatePath("/dashboard");
  revalidatePath("/sales");
  revalidatePath("/products");
  revalidatePath("/purchases");
  revalidatePath("/expenses");
  revalidatePath("/account");
  revalidatePath("/reports");
  return { ok: true, message: "demo.resetDone" };
}

export async function exitDemo(): Promise<void> {
  const store = await cookies();
  store.delete(DEMO_COOKIE);
  redirect("/");
}

export async function signOutAction(): Promise<void> {
  const store = await cookies();
  store.delete(DEMO_COOKIE);
  if (supabaseConfigured()) {
    try {
      const supabase = await createServerSupabase();
      await supabase.auth.signOut();
    } catch {
      // ignore
    }
  }
  redirect("/");
}

// ---------------------------------------------------------------------------
// Owner-only financial data protection
// ---------------------------------------------------------------------------

const ownerPasswordSchema = z.object({
  password: z.string().min(1),
});

export async function verifyOwnerPassword(password: string): Promise<ActionResult> {
  const ctx = await getShopContext();
  if (!ctx) return fail("errors.unauthorized");
  if (ctx.isDemo) return fail("errors.forbidden");

  // Verify the password by attempting to sign in with the current user's email
  const supabase = await createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !user.email) return fail("errors.unauthorized");

  const { error } = await supabase.auth.signInWithPassword({
    email: user.email,
    password,
  });
  if (error) return fail("errors.invalid");

  // Re-sign out after verification (we only wanted to validate the password)
  await supabase.auth.signOut();

  // Set a short-lived flag in a cookie to indicate owner verification
  const store = await cookies();
  store.set("vb_owner_verified", "1", {
    path: "/",
    maxAge: 10 * 60, // 10 minutes
    sameSite: "lax",
  });

  revalidatePath("/dashboard");
  revalidatePath("/reports");
  return { ok: true, message: "settings.ownerVerified" };
}

export async function isOwnerVerified(): Promise<boolean> {
  const store = await cookies();
  return store.get("vb_owner_verified")?.value === "1";
}

// ---------------------------------------------------------------------------
// Sales sessions (multi-customer session management)
// ---------------------------------------------------------------------------

const sessionSchema = z.object({
  customer_label: z.string().max(80).optional().default(""),
  customer_id: z.string().uuid().nullable().optional(),
});

export async function createSalesSession(input: unknown): Promise<ActionResult> {
  const ctx = await getShopContext();
  if (!ctx) return fail("errors.unauthorized");

  const parsed = sessionSchema.safeParse(input);
  if (!parsed.success) return fail("errors.generic");

  const { data: result, error } = await ctx.supabase.rpc("create_sales_session", {
    p_shop_id: ctx.shopId,
    p_customer_label: parsed.data.customer_label || null,
    p_customer_id: parsed.data.customer_id,
  });

  if (error) return fail(dbMessage(error.message));

  revalidatePath("/sales");
  return { ok: true, message: "sales.sessionCreated", id: (result as { session_id?: string })?.session_id };
}

export async function switchSalesSession(sessionId: string): Promise<ActionResult> {
  const ctx = await getShopContext();
  if (!ctx) return fail("errors.unauthorized");

  const parsed = z.string().uuid().safeParse(sessionId);
  if (!parsed.success) return fail("errors.generic");

  const { error } = await ctx.supabase.rpc("switch_sales_session", {
    p_shop_id: ctx.shopId,
    p_session_id: parsed.data,
  });

  if (error) return fail(dbMessage(error.message));

  revalidatePath("/sales");
  return { ok: true, message: "sales.sessionSwitched" };
}

export async function pauseSalesSession(sessionId: string): Promise<ActionResult> {
  const ctx = await getShopContext();
  if (!ctx) return fail("errors.unauthorized");

  const parsed = z.string().uuid().safeParse(sessionId);
  if (!parsed.success) return fail("errors.generic");

  const { error } = await ctx.supabase.rpc("pause_sales_session", {
    p_shop_id: ctx.shopId,
    p_session_id: parsed.data,
  });

  if (error) return fail(dbMessage(error.message));

  revalidatePath("/sales");
  return { ok: true, message: "sales.sessionPaused" };
}

export async function completeSalesSession(sessionId: string): Promise<ActionResult> {
  const ctx = await getShopContext();
  if (!ctx) return fail("errors.unauthorized");

  const parsed = z.string().uuid().safeParse(sessionId);
  if (!parsed.success) return fail("errors.generic");

  const { error } = await ctx.supabase.rpc("complete_sales_session", {
    p_shop_id: ctx.shopId,
    p_session_id: parsed.data,
  });

  if (error) return fail(dbMessage(error.message));

  revalidatePath("/sales");
  revalidatePath("/account");
  return { ok: true, message: "sales.sessionCompleted" };
}

export async function confirmPayment(sessionId: string): Promise<ActionResult> {
  const ctx = await getShopContext();
  if (!ctx) return fail("errors.unauthorized");

  const parsed = z.string().uuid().safeParse(sessionId);
  if (!parsed.success) return fail("errors.generic");

  const { error } = await ctx.supabase.rpc("confirm_sale_payment", {
    p_shop_id: ctx.shopId,
    p_session_id: parsed.data,
  });

  if (error) return fail(dbMessage(error.message));

  revalidatePath("/sales");
  return { ok: true, message: "sales.paymentConfirmed" };
}

export async function listSalesSessions(): Promise<ActionResult> {
  const ctx = await getShopContext();
  if (!ctx) return fail("errors.unauthorized");

  const { data, error } = await ctx.supabase.rpc("list_sales_sessions", {
    p_shop_id: ctx.shopId,
  });

  if (error) return fail(dbMessage(error.message));

  return { ok: true, id: JSON.stringify(data ?? []) };
}

const conversationSchema = z.object({
  shop_id: z.string().uuid(),
  sale_session_id: z.string().uuid().optional(),
});

export async function createConversation(input: unknown): Promise<ActionResult> {
  const ctx = await getShopContext();
  if (!ctx) return fail("errors.unauthorized");

  const parsed = conversationSchema.safeParse(input);
  if (!parsed.success) return fail("errors.generic");

  const { data: result, error } = await ctx.supabase
    .from("sale_conversations")
    .insert({
      shop_id: ctx.shopId,
      sale_session_id: parsed.data.sale_session_id ?? null,
    })
    .select("id")
    .single();

  if (error) return fail(dbMessage(error.message));

  return { ok: true, id: result?.id };
}

const utteranceSchema = z.object({
  conversation_id: z.string().uuid(),
  shop_id: z.string().uuid(),
  input_type: z.enum(["voice", "text"]),
  original_transcription: z.string().min(1).max(1000),
  language: z.string().default("en"),
  audio_reference: z.string().optional(),
  processing_status: z.string().default("pending"),
});

export async function saveUtterance(input: unknown): Promise<ActionResult> {
  const ctx = await getShopContext();
  if (!ctx) return fail("errors.unauthorized");

  const parsed = utteranceSchema.safeParse(input);
  if (!parsed.success) return fail("errors.generic");

  const { data: result, error } = await ctx.supabase
    .from("sale_utterances")
    .insert({
      conversation_id: parsed.data.conversation_id,
      shop_id: ctx.shopId,
      input_type: parsed.data.input_type,
      original_transcription: parsed.data.original_transcription,
      language: parsed.data.language,
      audio_reference: parsed.data.audio_reference,
      processing_status: parsed.data.processing_status,
    })
    .select("id")
    .single();

  if (error) return fail(dbMessage(error.message));

  return { ok: true, id: result?.id };
}

const extractionSchema = z.object({
  utterance_id: z.string().uuid(),
  shop_id: z.string().uuid(),
  spoken_product: z.string().optional(),
  spoken_qty: z.number().optional(),
  spoken_unit: z.string().optional(),
  matched_product_id: z.string().uuid().optional().nullable(),
  normalized_qty: z.number().optional(),
  normalized_unit: z.string().optional(),
  confidence: z.enum(["high", "medium", "low", "ambiguous"]).optional(),
  clarification_needed: z.boolean().default(false),
  correction_status: z.enum(["original", "corrected", "rejected", "cancelled"]).default("original"),
  line_total_paise: z.number().int().min(0).optional(),
  included_in_bill: z.boolean().default(false),
});

export async function saveExtraction(input: unknown): Promise<ActionResult> {
  const ctx = await getShopContext();
  if (!ctx) return fail("errors.unauthorized");

  const parsed = extractionSchema.safeParse(input);
  if (!parsed.success) return fail("errors.generic");

  const { data: result, error } = await ctx.supabase
    .from("sale_extractions")
    .insert({
      utterance_id: parsed.data.utterance_id,
      shop_id: ctx.shopId,
      spoken_product: parsed.data.spoken_product,
      spoken_qty: parsed.data.spoken_qty,
      spoken_unit: parsed.data.spoken_unit,
      matched_product_id: parsed.data.matched_product_id,
      normalized_qty: parsed.data.normalized_qty,
      normalized_unit: parsed.data.normalized_unit,
      confidence: parsed.data.confidence,
      clarification_needed: parsed.data.clarification_needed,
      correction_status: parsed.data.correction_status,
      line_total_paise: parsed.data.line_total_paise,
      included_in_bill: parsed.data.included_in_bill,
    })
    .select("id")
    .single();

  if (error) return fail(dbMessage(error.message));

  return { ok: true, id: result?.id };
}

const correctionSchema = z.object({
  utterance_id: z.string().uuid(),
  shop_id: z.string().uuid(),
  previous_extraction: z.record(z.string(), z.any()).optional(),
  corrected_extraction: z.record(z.string(), z.any()).optional(),
  correction_source: z.enum(["owner", "system"]),
});

export async function saveCorrection(input: unknown): Promise<ActionResult> {
  const ctx = await getShopContext();
  if (!ctx) return fail("errors.unauthorized");

  const parsed = correctionSchema.safeParse(input);
  if (!parsed.success) return fail("errors.generic");

  const { data: result, error } = await ctx.supabase
    .from("correction_history")
    .insert({
      utterance_id: parsed.data.utterance_id,
      shop_id: ctx.shopId,
      previous_extraction: parsed.data.previous_extraction,
      corrected_extraction: parsed.data.corrected_extraction,
      correction_source: parsed.data.correction_source,
    })
    .select("id")
    .single();

  if (error) return fail(dbMessage(error.message));

  return { ok: true, id: result?.id };
}

const linkSaleSchema = z.object({
  conversation_id: z.string().uuid(),
  sale_id: z.string().uuid(),
});

export async function linkConversationToSale(input: unknown): Promise<ActionResult> {
  const ctx = await getShopContext();
  if (!ctx) return fail("errors.unauthorized");

  const parsed = linkSaleSchema.safeParse(input);
  if (!parsed.success) return fail("errors.generic");

  const { error } = await ctx.supabase
    .from("sale_conversations")
    .update({ sale_id: parsed.data.sale_id })
    .eq("id", parsed.data.conversation_id)
    .eq("shop_id", ctx.shopId);

  if (error) return fail(dbMessage(error.message));

  revalidatePath("/sales");
  return { ok: true, message: "sales.conversationLinked" };
}

// ---------------------------------------------------------------------------
// Persistent draft sale items (conversation recovery)
// ---------------------------------------------------------------------------

const saveDraftItemSchema = z.object({
  conversation_id: z.string().uuid(),
  product_id: z.string().uuid().nullable(),
  name_snapshot: z.string().min(1).max(120),
  name_ta: z.string().max(120).optional().default(""),
  spoken: z.string().optional(),
  qty: z.number().positive().max(1_000_000),
  unit: z.string().min(1).max(20),
  unit_price_paise: paise,
  normalized_qty: z.number().positive().max(1_000_000).optional(),
  normalized_unit: z.string().min(1).max(20).optional(),
  conversion_explanation: z.string().optional(),
  clarification_needed: z.boolean().default(false),
  clarification_reason: z.string().optional(),
  confidence: z.string().optional(),
  matched_via: z.string().optional(),
  line_total_paise: paise,
  /** Selected package variant ID when selling a packaged item. */
  variant_id: z.string().uuid().nullable().optional(),
  /** Variant content quantity at time of sale (for audit). */
  variant_content_qty: z.number().min(0).max(1_000_000).nullable().optional(),
  /** Variant content unit at time of sale (for audit). */
  variant_content_unit: z.string().min(1).max(20).nullable().optional(),
});

export async function saveDraftSaleItem(input: unknown): Promise<ActionResult> {
  const ctx = await getShopContext();
  if (!ctx) return fail("errors.unauthorized");

  const parsed = saveDraftItemSchema.safeParse(input);
  if (!parsed.success) return fail("errors.generic");
  const data = parsed.data;

  // Verify conversation belongs to this shop
  const { data: conv, error: convError } = await ctx.supabase
    .from("sale_conversations")
    .select("id, shop_id")
    .eq("id", data.conversation_id)
    .single();
  if (convError || !conv) return fail("errors.generic");

  const { error } = await ctx.supabase.from("sale_draft_items").insert({
    conversation_id: data.conversation_id,
    shop_id: conv.shop_id,
    product_id: data.product_id,
    name_snapshot: data.name_snapshot,
    name_ta: data.name_ta || null,
    spoken: data.spoken || null,
    qty: data.qty,
    unit: data.unit,
    unit_price_paise: data.unit_price_paise,
    normalized_qty: data.normalized_qty || null,
    normalized_unit: data.normalized_unit || null,
    conversion_explanation: data.conversion_explanation || null,
    clarification_needed: data.clarification_needed,
    clarification_reason: data.clarification_reason || null,
    confidence: data.confidence || null,
    matched_via: data.matched_via || null,
    line_total_paise: data.line_total_paise,
    variant_id: data.variant_id || null,
    variant_content_qty: data.variant_content_qty || null,
    variant_content_unit: data.variant_content_unit || null,
  });

  if (error) return fail(dbMessage(error.message));
  return { ok: true };
}

const loadDraftSaleItemsSchema = z.object({
  conversation_id: z.string().uuid(),
});

export async function loadDraftSaleItems(input: unknown): Promise<ActionResult> {
  const ctx = await getShopContext();
  if (!ctx) return fail("errors.unauthorized");

  const parsed = loadDraftSaleItemsSchema.safeParse(input);
  if (!parsed.success) return fail("errors.generic");

  const { data, error } = await ctx.supabase
    .from("sale_draft_items")
    .select("*")
    .eq("conversation_id", parsed.data.conversation_id)
    .eq("shop_id", ctx.shopId)
    .order("created_at", { ascending: true });

  if (error) return fail(dbMessage(error.message));
  return { ok: true, id: JSON.stringify(data ?? []) };
}

const clearDraftSaleItemsSchema = z.object({
  conversation_id: z.string().uuid(),
});

export async function clearDraftSaleItems(input: unknown): Promise<ActionResult> {
  const ctx = await getShopContext();
  if (!ctx) return fail("errors.unauthorized");

  const parsed = clearDraftSaleItemsSchema.safeParse(input);
  if (!parsed.success) return fail("errors.generic");

  const { error } = await ctx.supabase
    .from("sale_draft_items")
    .delete()
    .eq("conversation_id", parsed.data.conversation_id)
    .eq("shop_id", ctx.shopId);

  if (error) return fail(dbMessage(error.message));
  return { ok: true };
}

const listConversationsSchema = z.object({
  shop_id: z.string().uuid(),
  sale_session_id: z.string().uuid().optional(),
  sale_id: z.string().uuid().optional(),
});

export async function listConversations(input: unknown): Promise<ActionResult> {
  const ctx = await getShopContext();
  if (!ctx) return fail("errors.unauthorized");

  const parsed = listConversationsSchema.safeParse(input);
  if (!parsed.success) return fail("errors.generic");

  let query = ctx.supabase
    .from("sale_conversations")
    .select(`
      id,
      sale_session_id,
      sale_id,
      created_at,
      updated_at,
      sale_utterances (
        id,
        input_type,
        original_transcription,
        language,
        processing_status,
        created_at,
        sale_extractions (
          id,
          spoken_product,
          spoken_qty,
          spoken_unit,
          matched_product_id,
          normalized_qty,
          normalized_unit,
          confidence,
          clarification_needed,
          correction_status,
          line_total_paise,
          included_in_bill,
          created_at,
          updated_at,
          products (
            id,
            name,
            name_ta,
            unit,
            price_paise
          )
        )
      )
    `)
    .eq("shop_id", ctx.shopId)
    .order("created_at", { ascending: false });

  if (parsed.data.sale_session_id) {
    query = query.eq("sale_session_id", parsed.data.sale_session_id);
  }
  if (parsed.data.sale_id) {
    query = query.eq("sale_id", parsed.data.sale_id);
  }

  const { data, error } = await query;

  if (error) return fail(dbMessage(error.message));

  return { ok: true, id: JSON.stringify(data ?? []) };
}

const saleItemIdSchema = z.object({
  sale_item_id: z.string().uuid(),
});

export async function cancelSaleItemAction(saleItemId: string): Promise<ActionResult> {
  const ctx = await getShopContext();
  if (!ctx) return fail("errors.unauthorized");

  const parsed = saleItemIdSchema.safeParse({ sale_item_id: saleItemId });
  if (!parsed.success) return fail("errors.generic");

  const { error } = await ctx.supabase.rpc("cancel_sale_item", {
    p_shop_id: ctx.shopId,
    p_sale_item_id: parsed.data.sale_item_id,
  });

  if (error) return fail(dbMessage(error.message));

  revalidatePath("/sales");
  return { ok: true, message: "sales.itemCancelled" };
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

const credentialsSchema = z.object({
  email: z.string().email().max(200),
  password: z.string().min(6).max(200),
});

export async function signInAction(_prev: string | null, formData: FormData): Promise<string | null> {
  if (!supabaseConfigured()) return "errors.noDatabase";

  const parsed = credentialsSchema.safeParse({
    email: String(formData.get("email") ?? "").trim(),
    password: String(formData.get("password") ?? ""),
  });
  if (!parsed.success) return "auth.invalid";

  const supabase = await createServerSupabase();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return "auth.invalid";

  const store = await cookies();
  store.delete(DEMO_COOKIE);
  redirect("/dashboard");
}

const signUpSchema = credentialsSchema.extend({
  shopName: z.string().min(1).max(120),
  shopNameTa: z.string().max(120).optional().default(""),
});

export async function signUpAction(_prev: string | null, formData: FormData): Promise<string | null> {
  if (!supabaseConfigured()) return "errors.noDatabase";
  if (!demoConfigured()) return "errors.notConfigured";

  const parsed = signUpSchema.safeParse({
    email: String(formData.get("email") ?? "").trim(),
    password: String(formData.get("password") ?? ""),
    shopName: String(formData.get("shopName") ?? "").trim(),
    shopNameTa: String(formData.get("shopNameTa") ?? "").trim(),
  });
  if (!parsed.success) {
    const issue = parsed.error.issues[0]?.path?.[0];
    if (issue === "email") return "auth.emailInvalid";
    if (issue === "password") return "auth.passwordShort";
    if (issue === "shopName") return "auth.nameRequired";
    return "errors.generic";
  }

  const admin = createAdminSupabase();

  // Prototype trade-off: Supabase free SMTP is rate-limited, so new accounts
  // are confirmed immediately by the server instead of by email.
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email: parsed.data.email,
    password: parsed.data.password,
    email_confirm: true,
  });

  if (createError || !created.user) {
    const message = createError?.message ?? "";
    if (/already|exists|registered/i.test(message)) return "auth.exists";
    return "errors.generic";
  }

  const userId = created.user.id;
  const { data: shop, error: shopError } = await admin
    .from("shops")
    .insert({
      owner_id: userId,
      name: parsed.data.shopName,
      name_ta: parsed.data.shopNameTa || null,
    })
    .select("id")
    .single();

  if (shopError || !shop) return "errors.db";

  const { error: memberError } = await admin
    .from("shop_members")
    .insert({ shop_id: shop.id, user_id: userId, role: "owner" });

  if (memberError) return "errors.db";

  await admin.from("profiles").upsert({ id: userId, language: "ta" });

  const supabase = await createServerSupabase();
  const { error: signInError } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });
  if (signInError) return "auth.invalid";

  const store = await cookies();
  store.delete(DEMO_COOKIE);
  redirect("/dashboard");
}
