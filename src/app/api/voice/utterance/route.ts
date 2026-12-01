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
    conversation_id,
    input_type,
    original_transcription,
    language,
    audio_reference,
    processing_status,
  } = body as {
    conversation_id: string;
    input_type: string;
    original_transcription: string;
    language?: string;
    audio_reference?: string;
    processing_status?: string;
  };

  if (!conversation_id || !input_type || !original_transcription) {
    return NextResponse.json({ ok: false, code: "bad_request" }, { status: 400 });
  }

  const { data, error } = await ctx.supabase
    .from("sale_utterances")
    .insert({
      conversation_id,
      shop_id: ctx.shopId,
      input_type,
      original_transcription,
      language: language || "en",
      audio_reference,
      processing_status: processing_status || "pending",
    })
    .select("id")
    .single();

  if (error) return NextResponse.json({ ok: false, code: "db_error", message: error.message }, { status: 500 });

  return NextResponse.json({ ok: true, id: data?.id });
}
