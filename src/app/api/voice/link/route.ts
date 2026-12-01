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

  const { conversation_id, sale_id } = body as {
    conversation_id: string;
    sale_id: string;
  };

  if (!conversation_id || !sale_id) {
    return NextResponse.json({ ok: false, code: "bad_request" }, { status: 400 });
  }

  const { error } = await ctx.supabase
    .from("sale_conversations")
    .update({ sale_id })
    .eq("id", conversation_id)
    .eq("shop_id", ctx.shopId);

  if (error) return NextResponse.json({ ok: false, code: "db_error", message: error.message }, { status: 500 });

  return NextResponse.json({ ok: true });
}
