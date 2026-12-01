import { NextResponse } from "next/server";
import { getShopContext } from "@/lib/shop";
import { geminiConfigured } from "@/lib/env";
import { answerWithGemini } from "@/lib/ai/gemini";
import { quotaAllows, recordUsage } from "@/lib/ai/quota";
import { istRange, formatMoney } from "@/lib/money";
import type { ReportSummary } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function answerFromFacts(
  question: string,
  facts: {
    today: ReportSummary;
    month: ReportSummary;
    low_stock: { name: string; stock_qty: number; unit: string }[];
    expiring: { name: string; expiry_date: string }[];
  },
  lang: "ta" | "en",
): string {
  const q = question.toLowerCase();
  const ta = lang === "ta";
  const noAnswer = ta ? "உங்கள் பதிவுகளில் அதற்கான தகவல் கிடைக்கவில்லை." : "I could not find that in your records.";

  if (/(expir|காலாவதி)/.test(q)) {
    if (facts.expiring.length === 0) return ta ? "விரைவில் காலாவதியாகும் பொருள் இல்லை." : "Nothing is expiring soon.";
    return (
      (ta ? "காலாவதியாகும் பொருட்கள்: " : "Approaching expiry: ") +
      facts.expiring.map((p) => `${p.name} (${p.expiry_date})`).join(", ")
    );
  }

  if (/(low|stock|இருப்பு|குறை)/.test(q)) {
    if (facts.low_stock.length === 0) return ta ? "எல்லா இருப்புகளும் சரியாக உள்ளன." : "All stock levels look fine.";
    const p = facts.low_stock[0];
    return ta
      ? `${p.name} இருப்பு மிகக் குறைவு — ${p.stock_qty} ${p.unit} மட்டுமே.`
      : `${p.name} has the lowest stock — only ${p.stock_qty} ${p.unit}.`;
  }

  if (/(credit|outstanding|கடன்|நிலுவை)/.test(q)) {
    return ta
      ? `மொத்த கடன் நிலுவை ${formatMoney(facts.month.khata_outstanding)}.`
      : `Outstanding credit is ${formatMoney(facts.month.khata_outstanding)}.`;
  }

  if (/(expense|செலவு)/.test(q)) {
    return ta
      ? `கடந்த 30 நாட்களில் செலவு ${formatMoney(facts.month.expenses_total)}.`
      : `Expenses over the last 30 days total ${formatMoney(facts.month.expenses_total)}.`;
  }

  if (/(purchase|கொள்முதல்)/.test(q)) {
    return ta
      ? `கடந்த 30 நாட்களில் கொள்முதல் ${formatMoney(facts.month.purchases_total)}.`
      : `Purchases over the last 30 days total ${formatMoney(facts.month.purchases_total)}.`;
  }

  if (/(profit|margin|லாபம்)/.test(q)) {
    if (facts.month.cost_missing) {
      return ta
        ? "சில விற்பனைப் பொருட்களுக்கு அடக்க விலை இல்லை, எனவே லாபத்தை உறுதியாகச் சொல்ல முடியாது."
        : "Cost price is missing for some sold items, so I cannot state a confirmed profit.";
    }
    return ta
      ? `கடந்த 30 நாட்களின் மதிப்பிடப்பட்ட மொத்த லாபம் ${formatMoney(facts.month.gross_margin)}. இது முழு லாபம் அல்ல.`
      : `Estimated gross margin for the last 30 days is ${formatMoney(facts.month.gross_margin)}. That is not a full profit figure.`;
  }

  if (/(top|most|best|அதிக)/.test(q)) {
    if (facts.month.top_products.length === 0) return ta ? "விற்பனை தரவு இல்லை." : "No sales data yet.";
    return (
      (ta ? "அதிகம் விற்பனையானவை: " : "Top sellers: ") +
      facts.month.top_products
        .slice(0, 3)
        .map((p) => `${p.name} (${formatMoney(p.revenue)})`)
        .join(", ")
    );
  }

  if (/(today|sales|விற்பனை|இன்று)/.test(q)) {
    return ta
      ? `இன்று விற்பனை ${formatMoney(facts.today.sales_total)} (${facts.today.sale_count} பில்), செலவு ${formatMoney(facts.today.expenses_total)}.`
      : `Today's sales are ${formatMoney(facts.today.sales_total)} across ${facts.today.sale_count} bills, with ${formatMoney(facts.today.expenses_total)} in expenses.`;
  }

  return noAnswer;
}

export async function POST(req: Request) {
  const ctx = await getShopContext();
  if (!ctx) return NextResponse.json({ ok: false, code: "unauthorized" }, { status: 401 });

  let body: { question?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, code: "bad_request" }, { status: 400 });
  }

  const question = typeof body.question === "string" ? body.question.trim() : "";
  if (!question || question.length > 300) {
    return NextResponse.json({ ok: false, code: "bad_request" }, { status: 400 });
  }

  const today = istRange(1);
  const month = istRange(30);

  const [todayRes, monthRes, productsRes] = await Promise.all([
    ctx.supabase.rpc("report_summary", {
      p_shop_id: ctx.shopId,
      p_from: today.from.toISOString(),
      p_to: today.to.toISOString(),
    }),
    ctx.supabase.rpc("report_summary", {
      p_shop_id: ctx.shopId,
      p_from: month.from.toISOString(),
      p_to: month.to.toISOString(),
    }),
    ctx.supabase
      .from("products")
      .select("name, stock_qty, unit, low_stock_qty, expiry_date")
      .eq("shop_id", ctx.shopId)
      .eq("is_active", true)
      .limit(500),
  ]);

  const todaySummary = (todayRes.data ?? {}) as ReportSummary;
  const monthSummary = (monthRes.data ?? {}) as ReportSummary;
  const products = (productsRes.data ?? []) as {
    name: string;
    stock_qty: number;
    unit: string;
    low_stock_qty: number;
    expiry_date: string | null;
  }[];

  const low_stock = products
    .filter((p) => Number(p.stock_qty) <= Number(p.low_stock_qty))
    .sort((a, b) => Number(a.stock_qty) - Number(b.stock_qty))
    .slice(0, 5)
    .map((p) => ({ name: p.name, stock_qty: Number(p.stock_qty), unit: p.unit }));

  const soon = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const expiring = products
    .filter((p) => p.expiry_date && p.expiry_date <= soon)
    .map((p) => ({ name: p.name, expiry_date: p.expiry_date as string }));

  const facts = { today: todaySummary, month: monthSummary, low_stock, expiring };

  if (geminiConfigured() && (await quotaAllows("gemini"))) {
    try {
      const answer = await answerWithGemini(question, {
        today_sales: todaySummary.sales_total ?? 0,
        today_expenses: todaySummary.expenses_total ?? 0,
        today_bills: todaySummary.sale_count ?? 0,
        month_sales: monthSummary.sales_total ?? 0,
        month_expenses: monthSummary.expenses_total ?? 0,
        month_purchases: monthSummary.purchases_total ?? 0,
        outstanding_credit: monthSummary.khata_outstanding ?? 0,
        top_products: monthSummary.top_products ?? [],
        gross_margin: monthSummary.gross_margin ?? 0,
        cost_missing: monthSummary.cost_missing ?? false,
        low_stock,
        expiring,
        currency: "INR, amounts in paise (divide by 100)",
      });
      await recordUsage("gemini", "assistant", 1, 0, ctx.shopId);
      return NextResponse.json({ ok: true, answer, engine: "live" });
    } catch {
      // fall through to deterministic answer
    }
  }

  return NextResponse.json({
    ok: true,
    answer: answerFromFacts(question, facts, ctx.lang),
    engine: "rule",
  });
}
