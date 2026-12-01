import { redirect } from "next/navigation";
import { Shell } from "@/components/Shell";
import { getShopContext } from "@/lib/shop";
import { supabaseConfigured } from "@/lib/env";
import { createServerSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  if (!supabaseConfigured()) redirect("/");

  const ctx = await getShopContext();
  if (!ctx) redirect("/");

  let email: string | null = null;
  if (!ctx.isDemo) {
    try {
      const supabase = await createServerSupabase();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      email = user?.email ?? null;
    } catch {
      email = null;
    }
  }

  const shopName =
    ctx.lang === "ta" ? ctx.shop.name_ta || ctx.shop.name : ctx.shop.name || ctx.shop.name_ta || "";

  return (
    <Shell lang={ctx.lang} shopName={shopName} isDemo={ctx.isDemo} email={email}>
      {children}
    </Shell>
  );
}
