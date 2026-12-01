import { cookies } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createServerSupabase } from "@/lib/supabase/server";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { demoConfigured, supabaseConfigured } from "@/lib/env";
import { normalizeLang, type Lang } from "@/lib/i18n";
import type { Shop } from "@/lib/types";

export const DEMO_COOKIE = "vb_demo";
export const LANG_COOKIE = "vb_lang";
export const SESSION_COOKIE = "vb_session";

export type ShopContext = {
  shop: Shop;
  shopId: string;
  isDemo: boolean;
  supabase: SupabaseClient;
  userId: string | null;
  lang: Lang;
};

export async function getLang(): Promise<Lang> {
  const store = await cookies();
  return normalizeLang(store.get(LANG_COOKIE)?.value);
}

export async function isDemoMode(): Promise<boolean> {
  const store = await cookies();
  return store.get(DEMO_COOKIE)?.value === "1";
}

export async function getSessionCookie(): Promise<string | null> {
  const store = await cookies();
  return store.get(SESSION_COOKIE)?.value ?? null;
}

export async function setSessionCookie(sessionId: string): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE, sessionId, {
    path: "/",
    maxAge: 60 * 60 * 24 * 7, // 7 days
    sameSite: "lax",
  });
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
}

/**
 * Resolve the shop the current request acts on.
 *
 * Demo mode -> service-role client scoped to the single `is_demo` shop.
 * Real mode -> the signed-in user's own shop, through RLS.
 */
export async function getShopContext(): Promise<ShopContext | null> {
  const lang = await getLang();

  if (await isDemoMode()) {
    if (!demoConfigured()) return null;
    const admin = createAdminSupabase();
    const { data: shop } = await admin
      .from("shops")
      .select("*")
      .eq("is_demo", true)
      .limit(1)
      .maybeSingle();

    if (!shop) return null;
    return {
      shop: shop as Shop,
      shopId: shop.id,
      isDemo: true,
      supabase: admin,
      userId: null,
      lang,
    };
  }

  if (!supabaseConfigured()) return null;

  const supabase = await createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: member } = await supabase
    .from("shop_members")
    .select("shop_id, role, shops(id,name,name_ta,address,is_demo,created_at)")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();

  const shop = (member?.shops ?? null) as unknown as Shop | null;
  if (!member || !shop) return null;

  return {
    shop,
    shopId: shop.id,
    isDemo: false,
    supabase,
    userId: user.id,
    lang,
  };
}

export function getDemoClient() {
  return createAdminSupabase();
}
