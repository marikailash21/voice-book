import { createAdminSupabase } from "@/lib/supabase/admin";
import { demoConfigured } from "@/lib/env";

export type Provider = "sarvam" | "gemini";

/**
 * Conservative caps, well below the provider's free allowance.
 * Deliberately simple: a daily counter plus a short in-memory breaker.
 */
export const CAPS: Record<Provider, number> = {
  sarvam: Number(process.env.SARVAM_DAILY_CALLS ?? 120),
  gemini: Number(process.env.GEMINI_DAILY_CALLS ?? 120),
};

const openUntil = new Map<Provider, number>();
const BREAKER_MS = 10 * 60 * 1000;

export function breakerOpen(provider: Provider): boolean {
  const until = openUntil.get(provider);
  if (!until) return false;
  if (Date.now() > until) {
    openUntil.delete(provider);
    return false;
  }
  return true;
}

export function tripBreaker(provider: Provider) {
  openUntil.set(provider, Date.now() + BREAKER_MS);
}

export async function usedToday(provider: Provider): Promise<number> {
  if (!demoConfigured()) return 0;
  try {
    const admin = createAdminSupabase();
    const today = new Date(Date.now() + 330 * 60 * 1000).toISOString().slice(0, 10);
    const { count } = await admin
      .from("ai_usage")
      .select("id", { count: "exact", head: true })
      .eq("provider", provider)
      .eq("day", today);
    return count ?? 0;
  } catch {
    return 0;
  }
}

export async function quotaAllows(provider: Provider): Promise<boolean> {
  if (breakerOpen(provider)) return false;
  return (await usedToday(provider)) < CAPS[provider];
}

export async function recordUsage(
  provider: Provider,
  operation: string,
  units: number,
  costPaise: number,
  shopId: string | null,
) {
  if (!demoConfigured()) return;
  try {
    const admin = createAdminSupabase();
    await admin.from("ai_usage").insert({
      provider,
      operation,
      units,
      cost_paise: costPaise,
      shop_id: shopId,
    });
  } catch {
    // Usage telemetry must never break the request.
  }
}
