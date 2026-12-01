import { getShopContext } from "@/lib/shop";
import { t } from "@/lib/i18n";
import { formatMoney, formatDate } from "@/lib/money";
import type { Product, PurchaseRow } from "@/lib/types";
import { PageHeader, Section, Empty } from "@/components/ui";
import { PurchaseForm } from "@/components/PurchaseForm";

export const dynamic = "force-dynamic";

export default async function PurchasesPage() {
  const ctx = await getShopContext();
  if (!ctx) return null;
  const { lang, supabase, shopId } = ctx;

  const [productsRes, purchasesRes] = await Promise.all([
    supabase.from("products").select("*").eq("shop_id", shopId).eq("is_active", true).order("name").limit(500),
    supabase
      .from("purchases")
      .select("id,supplier,total_paise,payment_method,created_at")
      .eq("shop_id", shopId)
      .order("created_at", { ascending: false })
      .limit(20),
  ]);

  const products = (productsRes.data ?? []) as Product[];
  const purchases = (purchasesRes.data ?? []) as PurchaseRow[];

  return (
    <div>
      <PageHeader title={t(lang, "purchases.title")} subtitle={t(lang, "purchases.avgCostNote")} />

      <div className="grid gap-3 lg:grid-cols-[1.1fr_1fr]">
        {products.length > 0 ? (
          <PurchaseForm products={products} lang={lang} />
        ) : (
          <div className="card">
            <Empty title={t(lang, "products.new")} />
          </div>
        )}

        <Section title={t(lang, "purchases.list")}>
          {purchases.length === 0 ? (
            <Empty title={t(lang, "purchases.empty")} />
          ) : (
            <ul className="divide-y divide-rule">
              {purchases.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <div className="truncate text-[13px] font-medium text-charcoal">
                      {p.supplier || t(lang, "common.supplier")}
                    </div>
                    <div className="text-[11px] text-muted">
                      {formatDate(p.created_at, lang)} · {t(lang, `sales.${p.payment_method}` as never)}
                    </div>
                  </div>
                  <span className="money shrink-0 text-[13px] font-semibold text-forest">
                    {formatMoney(p.total_paise)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </div>
  );
}
