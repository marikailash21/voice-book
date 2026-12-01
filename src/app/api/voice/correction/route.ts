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
    previous_extraction,
    corrected_extraction,
    correction_source,
  } = body as {
    utterance_id: string;
    previous_extraction?: Record<string, unknown>;
    corrected_extraction?: Record<string, unknown>;
    correction_source: "owner" | "system";
  };

  if (!utterance_id || !correction_source) {
    return NextResponse.json({ ok: false, code: "bad_request" }, { status: 400 });
  }

  const { data, error } = await ctx.supabase
    .from("correction_history")
    .insert({
      utterance_id,
      shop_id: ctx.shopId,
      previous_extraction,
      corrected_extraction,
      correction_source,
    })
    .select("id")
    .single();

  if (error) return NextResponse.json({ ok: false, code: "db_error", message: error.message }, { status: 500 });

  return NextResponse.json({ ok: true, id: data?.id });
}
