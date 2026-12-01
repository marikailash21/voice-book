import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { serverEnv, supabaseConfigured } from "@/lib/env";

export async function createServerSupabase() {
  if (!supabaseConfigured()) {
    throw new Error("Supabase is not configured");
  }
  const cookieStore = await cookies();

  return createServerClient(serverEnv.supabaseUrl, serverEnv.supabaseAnonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(list) {
        try {
          for (const { name, value, options } of list) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Called from a Server Component render — the middleware refreshes
          // the session cookie instead.
        }
      },
    },
  });
}
