import { NextResponse } from "next/server";
import { getShopContext } from "@/lib/shop";
import { sarvamConfigured } from "@/lib/env";
import { speak, SpeechUnavailable } from "@/lib/ai/sarvam";
import { quotaAllows, recordUsage, tripBreaker } from "@/lib/ai/quota";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const ctx = await getShopContext();
  if (!ctx) return NextResponse.json({ ok: false, code: "unauthorized" }, { status: 401 });

  if (!sarvamConfigured()) {
    return NextResponse.json({ ok: false, code: "not_configured" }, { status: 503 });
  }

  let body: { text?: unknown; lang?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, code: "bad_request" }, { status: 400 });
  }

  // Narration is sent in <=280-character sentence chunks by the client, so a
  // full bill is never truncated. Keep this aligned with the provider cap.
  const text = typeof body.text === "string" ? body.text.trim().slice(0, 400) : "";
  if (!text) return NextResponse.json({ ok: false, code: "bad_request" }, { status: 400 });

  if (!(await quotaAllows("sarvam"))) {
    return NextResponse.json({ ok: false, code: "quota" }, { status: 429 });
  }

  const lang = body.lang === "ta-IN" ? "ta" : "en";
  const langCode = body.lang === "ta-IN" ? "ta-IN" : "en-IN";

  try {
    const audio = await speak(text, langCode, lang);
    await recordUsage("sarvam", "tts", text.length / 1000, Math.ceil(text.length * 0.3), ctx.shopId);
    return NextResponse.json({ ok: true, audio });
  } catch (err) {
    const code = err instanceof SpeechUnavailable ? err.code : "unavailable";
    tripBreaker("sarvam");
    return NextResponse.json({ ok: false, code }, { status: code === "quota" ? 429 : 503 });
  }
}
