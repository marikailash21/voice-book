import { NextResponse } from "next/server";
import { getShopContext } from "@/lib/shop";

export async function POST(req: Request) {
  const ctx = await getShopContext();
  if (!ctx) return NextResponse.json({ ok: false, code: "unauthorized" }, { status: 401 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, code: "bad_request" }, { status: 400 });
  }

  const {
    utterance_id,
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
  } = body as {
    utterance_id: string;
    spoken_product?: string;
    spoken_qty?: number;
    spoken_unit?: string;
    matched_product_id?: string | null;
    normalized_qty?: number;
    normalized_unit?: string;
    confidence?: "high" | "medium" | "low" | "ambiguous";
    clarification_needed?: boolean;
    correction_status?: "original" | "corrected" | "rejected" | "cancelled";
    line_total_paise?: number;
    included_in_bill?: boolean;
  };

  if (!utterance_id) {
    return NextResponse.json({ ok: false, code: "bad_request" }, { status: 400 });
  }

  const { data, error } = await ctx.supabase
    .from("sale_extractions")
    .insert({
      utterance_id,
      shop_id: ctx.shopId,
      spoken_product,
      spoken_qty,
      spoken_unit,
      matched_product_id,
      normalized_qty,
      normalized_unit,
      confidence,
      clarification_needed: clarification_needed ?? false,
      correction_status: correction_status || "original",
      line_total_paise,
      included_in_bill: included_in_bill ?? false,
    })
    .select("id")
    .single();

  if (error) return NextResponse.json({ ok: false, code: "db_error", message: error.message }, { status: 500 });

  return NextResponse.json({ ok: true, id: data?.id });
}
