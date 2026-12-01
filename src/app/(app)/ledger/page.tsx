import { getShopContext } from "@/lib/shop";
import LedgerClient from "@/app/(app)/ledger/client";

export const dynamic = "force-dynamic";

export default async function LedgerPage() {
  const ctx = await getShopContext();
  if (!ctx) return null;
  const { lang, supabase, shopId } = ctx;

  const [salesRes, expensesRes, customersRes, khataRes] = await Promise.all([
    supabase
      .from("sales")
      .select("id,total_paise,payment_method,note,source,created_at,customer_id,customers(name)")
      .eq("shop_id", shopId)
      .order("created_at", { ascending: false })
      .limit(500),
    supabase
      .from("expenses")
      .select("id,category,amount_paise,note,created_at")
      .eq("shop_id", shopId)
      .order("created_at", { ascending: false })
      .limit(500),
    supabase.from("customers").select("*").eq("shop_id", shopId).order("name").limit(300),
    supabase
      .from("khata_entries")
      .select("id,customer_id,kind,amount_paise,note,created_at,customers(name)")
      .eq("shop_id", shopId)
      .order("created_at", { ascending: false })
      .limit(500),
  ]);

  return (
    <LedgerClient
      sales={salesRes.data ?? []}
      expenses={expensesRes.data ?? []}
      customers={customersRes.data ?? []}
      khataEntries={khataRes.data ?? []}
      lang={lang}
    />
  );
}
