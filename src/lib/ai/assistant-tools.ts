/**
 * VoiceBook — Gemini Business Assistant tools.
 *
 * Narrowly scoped read + confirmed-write tools that Gemini can select from.
 * Gemini never gets direct database access — it picks a tool name and
 * arguments, and this module executes them server-side.
 *
 * All tools are shop-scoped via getShopContext(). No arbitrary SQL.
 * Write operations require explicit confirmation before execution.
 */

import { getShopContext } from "@/lib/shop";
import { createServerSupabase } from "@/lib/supabase/server";
import { istRange, formatMoney } from "@/lib/money";
import type { Product } from "@/lib/types";

/* ------------------------------------------------------------------ */
/* Tool result types                                                  */
/* ------------------------------------------------------------------ */

export type ToolResult =
  | { ok: true; text: string; data?: unknown }
  | { ok: false; error: string }
  | {
      ok: true;
      text: string;
      data: {
        needsConfirmation: true;
        actionType: "edit_product_price" | "adjust_product_stock";
        actionData: Record<string, unknown>;
      };
    };

type ToolHandler = (args: Record<string, unknown>) => Promise<ToolResult>;

/* ------------------------------------------------------------------ */
/* Tool definitions (what Gemini can call)                            */
/* ------------------------------------------------------------------ */

export const ASSISTANT_TOOLS = [
  {
    name: "get_sales_summary",
    description: "Get sales totals for a date range (today, yesterday, last 7 days, last 30 days, this month, last month, or custom range).",
    parameters: {
      type: "object",
      properties: {
        range: {
          type: "string",
          enum: ["today", "yesterday", "last7", "last30", "thisMonth", "lastMonth", "custom"],
          description: "Which date range to query.",
        },
        from: { type: "string", description: "Start date YYYY-MM-DD (for custom range)." },
        to: { type: "string", description: "End date YYYY-MM-DD (for custom range)." },
      },
      required: ["range"],
    },
  },
  {
    name: "get_daily_sales",
    description: "Get daily sales breakdown for a date range.",
    parameters: {
      type: "object",
      properties: {
        range: {
          type: "string",
          enum: ["last7", "last30", "thisMonth", "lastMonth", "custom"],
          description: "Which date range to query.",
        },
        from: { type: "string", description: "Start date YYYY-MM-DD (for custom range)." },
        to: { type: "string", description: "End date YYYY-MM-DD (for custom range)." },
      },
      required: ["range"],
    },
  },
  {
    name: "get_top_products",
    description: "Get best-selling products for a date range.",
    parameters: {
      type: "object",
      properties: {
        range: {
          type: "string",
          enum: ["last7", "last30", "thisMonth", "lastMonth", "custom"],
          description: "Which date range to query.",
        },
        from: { type: "string", description: "Start date YYYY-MM-DD (for custom range)." },
        to: { type: "string", description: "End date YYYY-MM-DD (for custom range)." },
        limit: { type: "number", description: "Max number of products (default 10)." },
      },
      required: ["range"],
    },
  },
  {
    name: "get_payment_summary",
    description: "Get payment method breakdown (cash/UPI/card/credit) for a date range.",
    parameters: {
      type: "object",
      properties: {
        range: {
          type: "string",
          enum: ["today", "yesterday", "last7", "last30", "thisMonth", "lastMonth", "custom"],
          description: "Which date range to query.",
        },
        from: { type: "string", description: "Start date YYYY-MM-DD (for custom range)." },
        to: { type: "string", description: "End date YYYY-MM-DD (for custom range)." },
      },
      required: ["range"],
    },
  },
  {
    name: "get_product_stock",
    description: "Get current stock for a specific product by name.",
    parameters: {
      type: "object",
      properties: {
        product_name: { type: "string", description: "Product name (partial match OK)." },
      },
      required: ["product_name"],
    },
  },
  {
    name: "get_low_stock",
    description: "Get products running at or below low-stock threshold.",
    parameters: {
      type: "object",
      properties: {},
      required: [],
    },
  },
  {
    name: "get_out_of_stock",
    description: "Get products with zero stock.",
    parameters: {
      type: "object",
      properties: {},
      required: [],
    },
  },
  {
    name: "get_profit_summary",
    description: "Get gross profit for a date range. Warns if cost data is missing.",
    parameters: {
      type: "object",
      properties: {
        range: {
          type: "string",
          enum: ["today", "yesterday", "last7", "last30", "thisMonth", "lastMonth", "custom"],
          description: "Which date range to query.",
        },
        from: { type: "string", description: "Start date YYYY-MM-DD (for custom range)." },
        to: { type: "string", description: "End date YYYY-MM-DD (for custom range)." },
      },
      required: ["range"],
    },
  },
  {
    name: "get_customer_credit",
    description: "Get outstanding credit balances for customers.",
    parameters: {
      type: "object",
      properties: {},
      required: [],
    },
  },
  {
    name: "export_sales_csv",
    description: "Generate a CSV export of sales for a date range. Returns a download URL.",
    parameters: {
      type: "object",
      properties: {
        range: {
          type: "string",
          enum: ["today", "yesterday", "last7", "last30", "thisMonth", "lastMonth", "custom"],
          description: "Which date range to export.",
        },
        from: { type: "string", description: "Start date YYYY-MM-DD (for custom range)." },
        to: { type: "string", description: "End date YYYY-MM-DD (for custom range)." },
      },
      required: ["range"],
    },
  },
  {
    name: "edit_product_price",
    description: "Change a product's selling price. Requires confirmation.",
    parameters: {
      type: "object",
      properties: {
        product_name: { type: "string", description: "Product name (partial match OK)." },
        new_price_paise: { type: "number", description: "New selling price in paise." },
      },
      required: ["product_name", "new_price_paise"],
    },
  },
  {
    name: "adjust_product_stock",
    description: "Adjust product stock quantity (add or remove). Requires confirmation.",
    parameters: {
      type: "object",
      properties: {
        product_name: { type: "string", description: "Product name (partial match OK)." },
        delta_qty: { type: "number", description: "Quantity to add (positive) or remove (negative)." },
        reason: { type: "string", description: "Reason for the adjustment." },
      },
      required: ["product_name", "delta_qty", "reason"],
    },
  },
] as const;

export type AssistantToolName = (typeof ASSISTANT_TOOLS)[number]["name"];

/* ------------------------------------------------------------------ */
/* Tool registry                                                      */
/* ------------------------------------------------------------------ */

const toolHandlers: Record<string, ToolHandler> = {
  get_sales_summary: handleGetSalesSummary,
  get_daily_sales: handleGetDailySales,
  get_top_products: handleGetTopProducts,
  get_payment_summary: handleGetPaymentSummary,
  get_product_stock: handleGetProductStock,
  get_low_stock: handleGetLowStock,
  get_out_of_stock: handleGetOutOfStock,
  get_profit_summary: handleGetProfitSummary,
  get_customer_credit: handleGetCustomerCredit,
  export_sales_csv: handleExportSalesCsv,
  edit_product_price: handleEditProductPrice,
  adjust_product_stock: handleAdjustProductStock,
};

/* ------------------------------------------------------------------ */
/* Date range helpers                                                 */
/* ------------------------------------------------------------------ */

function resolveRange(
  range: string,
  from?: string,
  to?: string,
): { from: Date; to: Date; label: string } {
  const now = new Date();
  now.setHours(0, 0, 0, 0);

  if (range === "custom" && from && to) {
    return {
      from: new Date(from),
      to: new Date(to),
      label: `${from} to ${to}`,
    };
  }

  switch (range) {
    case "today": {
      const d = new Date(now);
      return { from: d, to: new Date(d.getTime() + 86400000 - 1), label: "Today" };
    }
    case "yesterday": {
      const d = new Date(now.getTime() - 86400000);
      return { from: d, to: new Date(d.getTime() + 86400000 - 1), label: "Yesterday" };
    }
    case "last7": {
      const d = new Date(now.getTime() - 6 * 86400000);
      return { from: d, to: new Date(now.getTime() + 86400000 - 1), label: "Last 7 days" };
    }
    case "last30": {
      const d = new Date(now.getTime() - 29 * 86400000);
      return { from: d, to: new Date(now.getTime() + 86400000 - 1), label: "Last 30 days" };
    }
    case "thisMonth": {
      const d = new Date(now.getFullYear(), now.getMonth(), 1);
      return { from: d, to: new Date(now.getTime() + 86400000 - 1), label: "This month" };
    }
    case "lastMonth": {
      const d = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const lastDay = new Date(now.getFullYear(), now.getMonth(), 0);
      return { from: d, to: lastDay, label: "Last month" };
    }
    default:
      return { from: now, to: new Date(now.getTime() + 86400000 - 1), label: "Today" };
  }
}

/* ------------------------------------------------------------------ */
/* Tool handlers                                                      */
/* ------------------------------------------------------------------ */

async function handleGetSalesSummary(args: Record<string, unknown>): Promise<ToolResult> {
  const ctx = await getShopContext();
  if (!ctx) return { ok: false, error: "unauthorized" };

  const range = String(args.range ?? "today");
  const { from, to, label } = resolveRange(range, args.from as string, args.to as string);

  const { data } = await ctx.supabase.rpc("report_summary", {
    p_shop_id: ctx.shopId,
    p_from: from.toISOString(),
    p_to: to.toISOString(),
  });

  const summary = (data ?? {}) as {
    sales_total?: number;
    sale_count?: number;
    cash_total?: number;
    upi_total?: number;
    credit_total?: number;
    expenses_total?: number;
    purchases_total?: number;
  };

  const salesTotal = Number(summary.sales_total ?? 0);
  const expenseTotal = Number(summary.expenses_total ?? 0);

  return {
    ok: true,
    text: `${label}: Sales ${formatMoney(salesTotal)} across ${Number(summary.sale_count ?? 0)} bills, expenses ${formatMoney(expenseTotal)}.`,
    data: { range: label, salesTotal, saleCount: Number(summary.sale_count ?? 0), expenseTotal },
  };
}

async function handleGetDailySales(args: Record<string, unknown>): Promise<ToolResult> {
  const ctx = await getShopContext();
  if (!ctx) return { ok: false, error: "unauthorized" };

  const range = String(args.range ?? "last7");
  const { from, to, label } = resolveRange(range, args.from as string, args.to as string);

  const { data } = await ctx.supabase.rpc("report_summary", {
    p_shop_id: ctx.shopId,
    p_from: from.toISOString(),
    p_to: to.toISOString(),
  });

  const summary = (data ?? {}) as { daily?: { day: string; total_paise: number }[] };
  const daily = summary.daily ?? [];

  if (daily.length === 0) {
    return { ok: true, text: `${label}: No sales recorded.` };
  }

  const lines = daily.map((d) => `${d.day}: ${formatMoney(d.total_paise)}`).join("\n");
  return { ok: true, text: `${label} daily sales:\n${lines}`, data: { daily } };
}

async function handleGetTopProducts(args: Record<string, unknown>): Promise<ToolResult> {
  const ctx = await getShopContext();
  if (!ctx) return { ok: false, error: "unauthorized" };

  const range = String(args.range ?? "last30");
  const limit = Math.min(Math.max(Number(args.limit ?? 10), 1), 20);
  const { from, to, label } = resolveRange(range, args.from as string, args.to as string);

  const { data } = await ctx.supabase.rpc("report_summary", {
    p_shop_id: ctx.shopId,
    p_from: from.toISOString(),
    p_to: to.toISOString(),
  });

  const summary = (data ?? {}) as { top_products?: { name: string; revenue: number }[] };
  const top = (summary.top_products ?? []).slice(0, limit);

  if (top.length === 0) {
    return { ok: true, text: `${label}: No sales data.` };
  }

  const lines = top.map((p) => `${p.name}: ${formatMoney(p.revenue)}`).join("\n");
  return { ok: true, text: `${label} top products:\n${lines}`, data: { topProducts: top } };
}

async function handleGetPaymentSummary(args: Record<string, unknown>): Promise<ToolResult> {
  const ctx = await getShopContext();
  if (!ctx) return { ok: false, error: "unauthorized" };

  const range = String(args.range ?? "today");
  const { from, to, label } = resolveRange(range, args.from as string, args.to as string);

  const { data } = await ctx.supabase.rpc("report_summary", {
    p_shop_id: ctx.shopId,
    p_from: from.toISOString(),
    p_to: to.toISOString(),
  });

  const summary = (data ?? {}) as {
    cash_total?: number;
    upi_total?: number;
    credit_total?: number;
  };

  const cash = Number(summary.cash_total ?? 0);
  const upi = Number(summary.upi_total ?? 0);
  const card = 0; // Not tracked separately in demo
  const credit = Number(summary.credit_total ?? 0);

  return {
    ok: true,
    text: `${label} payments: Cash ${formatMoney(cash)}, UPI ${formatMoney(upi)}, Credit ${formatMoney(credit)}.`,
    data: { cash, upi, card, credit },
  };
}

async function handleGetProductStock(args: Record<string, unknown>): Promise<ToolResult> {
  const ctx = await getShopContext();
  if (!ctx) return { ok: false, error: "unauthorized" };

  const productName = String(args.product_name ?? "").trim();
  if (!productName) return { ok: false, error: "product_name required" };

  const { data } = await ctx.supabase
    .from("products")
    .select("id, name, name_ta, stock_qty, unit, stock_unit, low_stock_qty, price_paise, selling_mode")
    .eq("shop_id", ctx.shopId)
    .eq("is_active", true)
    .ilike("name", `%${productName}%`)
    .limit(5);

  const products = (data ?? []) as Product[];

  if (products.length === 0) {
    return { ok: false, error: `No product found matching "${productName}".` };
  }

  if (products.length > 1) {
    const names = products.map((p) => p.name).join(", ");
    return {
      ok: false,
      error: `Multiple products match "${productName}": ${names}. Please be more specific.`,
    };
  }

  const p = products[0];
  const stock = Number(p.stock_qty);
  const unit = p.stock_unit ?? p.unit;
  const low = stock <= Number(p.low_stock_qty);

  return {
    ok: true,
    text: `${p.name}: ${stock} ${unit} in stock${low ? " (LOW STOCK)" : ""}. Selling price: ${formatMoney(p.price_paise)}.`,
    data: { product: p, stock, unit, low },
  };
}

async function handleGetLowStock(): Promise<ToolResult> {
  const ctx = await getShopContext();
  if (!ctx) return { ok: false, error: "unauthorized" };

  const { data } = await ctx.supabase
    .from("products")
    .select("name, name_ta, stock_qty, unit, stock_unit, low_stock_qty, price_paise")
    .eq("shop_id", ctx.shopId)
    .eq("is_active", true)
    .order("stock_qty", { ascending: true })
    .limit(20);

  const products = (data ?? []) as Product[];
  const low = products.filter((p) => Number(p.stock_qty) <= Number(p.low_stock_qty));

  if (low.length === 0) {
    return { ok: true, text: "All products have sufficient stock." };
  }

  const lines = low
    .map((p) => `${p.name}: ${p.stock_qty} ${p.stock_unit ?? p.unit} (threshold ${p.low_stock_qty})`)
    .join("\n");
  return { ok: true, text: `Low stock products:\n${lines}`, data: { lowStock: low } };
}

async function handleGetOutOfStock(): Promise<ToolResult> {
  const ctx = await getShopContext();
  if (!ctx) return { ok: false, error: "unauthorized" };

  const { data } = await ctx.supabase
    .from("products")
    .select("name, name_ta, stock_qty, unit, stock_unit, price_paise")
    .eq("shop_id", ctx.shopId)
    .eq("is_active", true)
    .order("name", { ascending: true });

  const products = (data ?? []) as Product[];
  const out = products.filter((p) => Number(p.stock_qty) <= 0);

  if (out.length === 0) {
    return { ok: true, text: "No products are out of stock." };
  }

  const lines = out.map((p) => `${p.name}: 0 ${p.stock_unit ?? p.unit}`).join("\n");
  return { ok: true, text: `Out of stock products:\n${lines}`, data: { outOfStock: out } };
}

async function handleGetProfitSummary(args: Record<string, unknown>): Promise<ToolResult> {
  const ctx = await getShopContext();
  if (!ctx) return { ok: false, error: "unauthorized" };

  const range = String(args.range ?? "last30");
  const { from, to, label } = resolveRange(range, args.from as string, args.to as string);

  const { data } = await ctx.supabase.rpc("report_summary", {
    p_shop_id: ctx.shopId,
    p_from: from.toISOString(),
    p_to: to.toISOString(),
  });

  const summary = (data ?? {}) as {
    sales_total?: number;
    purchases_total?: number;
    gross_margin?: number;
    cost_missing?: boolean;
  };

  const salesTotal = Number(summary.sales_total ?? 0);
  const grossMargin = Number(summary.gross_margin ?? 0);
  const costMissing = Boolean(summary.cost_missing);

  if (costMissing) {
    return {
      ok: true,
      text: `${label}: Sales ${formatMoney(salesTotal)}. Cost data is incomplete for some products, so profit cannot be calculated reliably.`,
      data: { range: label, salesTotal, costMissing: true },
    };
  }

  return {
    ok: true,
    text: `${label}: Sales ${formatMoney(salesTotal)}, estimated gross margin ${formatMoney(grossMargin)}. This excludes other operating expenses.`,
    data: { range: label, salesTotal, grossMargin, costMissing: false },
  };
}

async function handleGetCustomerCredit(): Promise<ToolResult> {
  const ctx = await getShopContext();
  if (!ctx) return { ok: false, error: "unauthorized" };

  const { data } = await ctx.supabase.rpc("report_summary", {
    p_shop_id: ctx.shopId,
    p_from: new Date(0).toISOString(),
    p_to: new Date().toISOString(),
  });

  const summary = (data ?? {}) as { khata_outstanding?: number };
  const outstanding = Number(summary.khata_outstanding ?? 0);

  return {
    ok: true,
    text: `Outstanding customer credit: ${formatMoney(outstanding)}.`,
    data: { outstanding },
  };
}

async function handleExportSalesCsv(args: Record<string, unknown>): Promise<ToolResult> {
  const ctx = await getShopContext();
  if (!ctx) return { ok: false, error: "unauthorized" };

  const range = String(args.range ?? "last30");
  const { from, to, label } = resolveRange(range, args.from as string, args.to as string);

  // Build CSV from sales data
  const { data } = await ctx.supabase
    .from("sales")
    .select("id, total_paise, payment_method, note, created_at, customers(name)")
    .eq("shop_id", ctx.shopId)
    .gte("created_at", from.toISOString())
    .lte("created_at", to.toISOString())
    .order("created_at", { ascending: false });

  const sales = (data ?? []) as Array<{
    id: string;
    total_paise: number;
    payment_method: string;
    note: string | null;
    created_at: string;
    customers?: Array<{ name: string }> | null;
  }>;

  const rows = ["date,total,method,customer,note"];
  for (const s of sales) {
    const date = new Date(s.created_at).toISOString().slice(0, 10);
    const total = formatMoney(s.total_paise);
    const customer = s.customers?.[0]?.name ?? "Walk-in";
    const note = (s.note ?? "").replace(/,/g, " ").replace(/"/g, '""');
    rows.push(`${date},${total},${s.payment_method},"${customer}","${note}"`);
  }

  const csvContent = rows.join("\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);

  return {
    ok: true,
    text: `${label} sales CSV ready for download (${sales.length} records).`,
    data: { csvUrl: url, recordCount: sales.length, label },
  };
}

async function handleEditProductPrice(args: Record<string, unknown>): Promise<ToolResult> {
  const ctx = await getShopContext();
  if (!ctx) return { ok: false, error: "unauthorized" };

  const productName = String(args.product_name ?? "").trim();
  const newPrice = Number(args.new_price_paise);

  if (!productName) return { ok: false, error: "product_name required" };
  if (!Number.isFinite(newPrice) || newPrice < 0) return { ok: false, error: "Invalid price" };

  const { data } = await ctx.supabase
    .from("products")
    .select("id, name, price_paise")
    .eq("shop_id", ctx.shopId)
    .eq("is_active", true)
    .ilike("name", `%${productName}%`)
    .limit(5);

  const products = (data ?? []) as { id: string; name: string; price_paise: number }[];

  if (products.length === 0) {
    return { ok: false, error: `No product found matching "${productName}".` };
  }

  if (products.length > 1) {
    const names = products.map((p) => p.name).join(", ");
    return {
      ok: false,
      error: `Multiple products match "${productName}": ${names}. Please be more specific.`,
    };
  }

  const p = products[0];
  const oldPrice = Number(p.price_paise);

  // Return pending confirmation — do not execute the update yet
  return {
    ok: true,
    text: `I found "${p.name}" priced at ${formatMoney(oldPrice)}. Change the price to ${formatMoney(newPrice)}?`,
    data: {
      needsConfirmation: true,
      actionType: "edit_product_price",
      actionData: {
        productId: p.id,
        productName: p.name,
        oldPrice,
        newPrice,
      },
    },
  };
}

async function handleAdjustProductStock(args: Record<string, unknown>): Promise<ToolResult> {
  const ctx = await getShopContext();
  if (!ctx) return { ok: false, error: "unauthorized" };

  const productName = String(args.product_name ?? "").trim();
  const delta = Number(args.delta_qty);
  const reason = String(args.reason ?? "Adjustment via assistant");

  if (!productName) return { ok: false, error: "product_name required" };
  if (!Number.isFinite(delta) || delta === 0) return { ok: false, error: "Invalid quantity" };

  const { data } = await ctx.supabase
    .from("products")
    .select("id, name, stock_qty, unit, stock_unit")
    .eq("shop_id", ctx.shopId)
    .eq("is_active", true)
    .ilike("name", `%${productName}%`)
    .limit(5);

  const products = (data ?? []) as { id: string; name: string; stock_qty: number; unit: string; stock_unit?: string }[];

  if (products.length === 0) {
    return { ok: false, error: `No product found matching "${productName}".` };
  }

  if (products.length > 1) {
    const names = products.map((p) => p.name).join(", ");
    return {
      ok: false,
      error: `Multiple products match "${productName}": ${names}. Please be more specific.`,
    };
  }

  const p = products[0];
  const oldStock = Number(p.stock_qty);
  const newStock = oldStock + delta;

  // Return pending confirmation — do not execute the update yet
  const unit = p.stock_unit ?? p.unit;
  const action = delta > 0 ? "added" : "removed";
  return {
    ok: true,
    text: `${p.name}: ${action} ${Math.abs(delta)} ${unit}. Stock was ${oldStock}, would become ${newStock}. Confirm?`,
    data: {
      needsConfirmation: true,
      actionType: "adjust_product_stock",
      actionData: {
        productId: p.id,
        productName: p.name,
        oldStock,
        newStock,
        delta,
        unit,
        reason,
      },
    },
  };
}

/* ------------------------------------------------------------------ */
/* Main entry point                                                   */
/* ------------------------------------------------------------------ */

export async function callAssistantTool(
  name: string,
  args: Record<string, unknown>,
): Promise<ToolResult> {
  const handler = toolHandlers[name];
  if (!handler) {
    return { ok: false, error: `Unknown tool: ${name}` };
  }
  try {
    return await handler(args);
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Tool execution failed",
    };
  }
}

export function getAssistantToolDefinitions() {
  return ASSISTANT_TOOLS;
}
