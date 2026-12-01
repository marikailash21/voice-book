import { NextResponse } from "next/server";
import { serverEnv, supabaseConfigured } from "@/lib/env";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Health + keep-alive endpoint.
 * A Vercel cron hits this once a day so the Supabase free project never
 * reaches its 7-day inactivity pause.
 */
export async function GET() {
  let db: "up" | "down" | "unconfigured" = "unconfigured";

  if (supabaseConfigured()) {
    try {
      const res = await fetch(`${serverEnv.supabaseUrl}/auth/v1/health`, {
        headers: { apikey: serverEnv.supabaseAnonKey },
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });
      db = res.ok ? "up" : "down";
    } catch {
      db = "down";
    }
  }

  return NextResponse.json(
    {
      ok: db !== "down",
      service: "voicebook",
      db,
      time: new Date().toISOString(),
    },
    { status: db === "down" ? 503 : 200 },
  );
}
