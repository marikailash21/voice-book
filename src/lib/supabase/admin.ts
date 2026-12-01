import { createClient } from "@supabase/supabase-js";
import { serverEnv } from "@/lib/env";

/**
 * Service-role client. Server-only.
 *
 * Used exclusively by the Guest Demo path, which is scoped to the single
 * demo shop (is_demo = true). It never touches a real shop.
 */
export function createAdminSupabase() {
  if (!serverEnv.supabaseUrl || !serverEnv.supabaseServiceKey) {
    throw new Error("Supabase service credentials are not configured");
  }
  return createClient(serverEnv.supabaseUrl, serverEnv.supabaseServiceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
