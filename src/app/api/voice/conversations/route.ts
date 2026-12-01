import { NextResponse } from "next/server";
import { getShopContext } from "@/lib/shop";

export async function GET(req: Request) {
  const ctx = await getShopContext();
  if (!ctx) return NextResponse.json({ ok: false, code: "unauthorized" }, { status: 401 });

  const url = new URL(req.url);
  const sale_session_id = url.searchParams.get("sale_session_id") || undefined;
  const sale_id = url.searchParams.get("sale_id") || undefined;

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

  if (sale_session_id) {
    query = query.eq("sale_session_id", sale_session_id);
  }
  if (sale_id) {
    query = query.eq("sale_id", sale_id);
  }

  const { data, error } = await query;

  if (error) return NextResponse.json({ ok: false, code: "db_error", message: error.message }, { status: 500 });

  return NextResponse.json({ ok: true, data: data ?? [] });
}
