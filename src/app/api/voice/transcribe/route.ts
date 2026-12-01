import { NextResponse } from "next/server";
import { getShopContext } from "@/lib/shop";
import { sarvamConfigured } from "@/lib/env";
import { transcribe, SpeechUnavailable } from "@/lib/ai/sarvam";
import { quotaAllows, recordUsage, tripBreaker } from "@/lib/ai/quota";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 10 * 1024 * 1024; // 10MB for WAV

export async function POST(req: Request) {
  const ctx = await getShopContext();
  if (!ctx) return NextResponse.json({ ok: false, code: "unauthorized" }, { status: 401 });

  // Diagnostics: check if Sarvam API key is configured (without logging the key)
  const sarvamKeyPresent = sarvamConfigured();
  console.log("[VoiceBook/transcribe] Request started", {
    shopId: ctx.shopId,
    sarvamConfigured: sarvamConfigured,
    timestamp: new Date().toISOString(),
  });

  if (!sarvamConfigured()) {
    return NextResponse.json({ ok: false, code: "not_configured" }, { status: 503 });
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ ok: false, code: "bad_request" }, { status: 400 });
  }

  const audio = form.get("audio");
  if (!(audio instanceof Blob) || audio.size === 0) {
    return NextResponse.json({ ok: false, code: "bad_request" }, { status: 400 });
  }
  if (audio.size > MAX_BYTES) {
    return NextResponse.json({ ok: false, code: "too_large" }, { status: 413 });
  }

  const voiceLang = form.get("lang") === "en-IN" ? "en-IN" : "ta-IN";

  // Diagnostic: log audio metadata (not the audio itself)
  console.log("[VoiceBook/transcribe] Audio received", {
    shopId: ctx.shopId,
    audioType: audio.type,
    audioSize: audio.size,
    lang: voiceLang,
  });

  try {
    const result = await transcribe(audio, voiceLang);
    await recordUsage("sarvam", "stt", 1, 50, ctx.shopId);
    console.log("[VoiceBook/transcribe] Success", {
      shopId: ctx.shopId,
      transcriptLength: result.transcript?.length || 0,
    });
    return NextResponse.json({ ok: true, transcript: result.transcript, engine: "live" });
  } catch (err) {
    const code = err instanceof SpeechUnavailable ? err.code : "unavailable";
    const message = err instanceof SpeechUnavailable ? err.message : String(err);
    if (code === "quota" || code === "unavailable") tripBreaker("sarvam");
    
    console.error("[VoiceBook/transcribe] Error", {
      shopId: ctx.shopId,
      code,
      message,
    });
    
    return NextResponse.json({ ok: false, code, message }, { status: code === "quota" ? 429 : 503 });
  }
}
