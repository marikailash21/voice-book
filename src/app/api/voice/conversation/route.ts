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

  const { sale_session_id } = body as { sale_session_id?: string };

  const { data, error } = await ctx.supabase
    .from("sale_conversations")
    .insert({
      shop_id: ctx.shopId,
      sale_session_id: sale_session_id ?? null,
    })
    .select("id")
    .single();

  if (error) return NextResponse.json({ ok: false, code: "db_error", message: error.message }, { status: 500 });

  return NextResponse.json({ ok: true, id: data?.id });
}
