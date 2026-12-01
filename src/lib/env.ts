/**
 * Server-side environment access.
 *
 * Deliberately non-throwing: the welcome screen and the demo must render even
 * when no `.env.local` exists, so that `docker compose up` always shows the app.
 */

export const serverEnv = {
  supabaseUrl: (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim(),
  supabaseAnonKey: (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "").trim(),
  supabaseServiceKey: (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim(),
  sarvamKey: (process.env.SARVAM_API_KEY ?? "").trim(),
  geminiKey: (process.env.GEMINI_API_KEY ?? "").trim(),
  voiceFixture: process.env.VOICE_FIXTURE === "1",
};

export function supabaseConfigured(): boolean {
  return Boolean(serverEnv.supabaseUrl && serverEnv.supabaseAnonKey);
}

export function demoConfigured(): boolean {
  return supabaseConfigured() && Boolean(serverEnv.supabaseServiceKey);
}

export function sarvamConfigured(): boolean {
  return Boolean(serverEnv.sarvamKey);
}

export function geminiConfigured(): boolean {
  return Boolean(serverEnv.geminiKey);
}
