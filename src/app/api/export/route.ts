import { getShopContext } from "@/lib/shop";
import { istRange } from "@/lib/money";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? "" : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

function csv(rows: unknown[][]): string {
  return "\uFEFF" + rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
}

export async function GET(req: Request) {
  const ctx = await getShopContext();
  if (!ctx) return new Response("Unauthorized", { status: 401 });

  const url = new URL(req.url);
  const type = url.searchParams.get("type") ?? "sales";
  const days = Math.min(Math.max(Number(url.searchParams.get("days") ?? 30), 1), 365);
  const { from, to } = istRange(days);

  let rows: unknown[][] = [];
  let filename = "voicebook";

  if (type === "sales") {
    const { data } = await ctx.supabase
      .from("sales")
      .select("created_at, payment_method, total_paise, customers(name)")
      .eq("shop_id", ctx.shopId)
      .gte("created_at", from.toISOString())
      .lt("created_at", to.toISOString())
      .order("created_at", { ascending: false })
      .limit(5000);

    rows = [["Date", "Time", "Payment", "Customer", "Total (INR)"]];
    for (const s of data ?? []) {
      const row = s as unknown as {
        created_at: string;
        payment_method: string;
        total_paise: number;
        customers: { name: string } | null;
      };
      const d = new Date(row.created_at);
      rows.push([
        d.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" }),
        d.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" }),
        row.payment_method,
        row.customers?.name ?? "",
        (row.total_paise / 100).toFixed(2),
      ]);
    }
    filename = `voicebook-sales-${days}d`;
  } else if (type === "expenses") {
    const { data } = await ctx.supabase
      .from("expenses")
      .select("created_at, category, amount_paise, note")
      .eq("shop_id", ctx.shopId)
      .gte("created_at", from.toISOString())
      .lt("created_at", to.toISOString())
      .order("created_at", { ascending: false })
      .limit(5000);

    rows = [["Date", "Category", "Note", "Amount (INR)"]];
    for (const e of data ?? []) {
      const row = e as unknown as {
        created_at: string;
        category: string;
        amount_paise: number;
        note: string | null;
      };
      rows.push([
        new Date(row.created_at).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" }),
        row.category,
        row.note ?? "",
        (row.amount_paise / 100).toFixed(2),
      ]);
    }
    filename = `voicebook-expenses-${days}d`;
  } else {
    const { data } = await ctx.supabase
      .from("products")
      .select("name, name_ta, category, unit, stock_qty, cost_paise, price_paise, expiry_date")
      .eq("shop_id", ctx.shopId)
      .eq("is_active", true)
      .order("name")
      .limit(5000);

    rows = [["Name", "Tamil name", "Category", "Unit", "Stock", "Cost (INR)", "Price (INR)", "Expiry"]];
    for (const p of data ?? []) {
      const row = p as unknown as {
        name: string;
        name_ta: string | null;
        category: string | null;
        unit: string;
        stock_qty: number;
        cost_paise: number;
        price_paise: number;
        expiry_date: string | null;
      };
      rows.push([
        row.name,
        row.name_ta ?? "",
        row.category ?? "",
        row.unit,
        row.stock_qty,
        (row.cost_paise / 100).toFixed(2),
        (row.price_paise / 100).toFixed(2),
        row.expiry_date ?? "",
      ]);
    }
    filename = "voicebook-inventory";
  }

  return new Response(csv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
