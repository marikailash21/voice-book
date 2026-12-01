import { getShopContext } from "@/lib/shop";
import { t } from "@/lib/i18n";
import { formatMoney, formatQty, formatUnitRate, formatDate, formatTime, istRange } from "@/lib/money";
import type { Customer, Product, ReportSummary, SaleRow } from "@/lib/types";
import { PageHeader, Section, Empty } from "@/components/ui";
import { SaleClient } from "@/components/SaleClient";
import { filterSalesCatalogue } from "@/lib/ai/catalogue";

export const dynamic = "force-dynamic";

export default async function SalesPage() {
  const ctx = await getShopContext();
  if (!ctx) return null;
  const { lang, supabase, shopId } = ctx;

  const today = istRange(1);

  const [productsRes, salesRes, todayRes, customersRes] = await Promise.all([
    supabase
      .from("products")
      .select("*")
      .eq("shop_id", shopId)
      .eq("is_active", true)
      .order("name")
      .limit(500),
    supabase
      .from("sales")
      .select("id,total_paise,payment_method,note,source,created_at,customer_id,customers(name),sale_items(id,name_snapshot,qty,unit,unit_price_paise,line_total_paise)")
      .eq("shop_id", shopId)
      .order("created_at", { ascending: false })
      .limit(25),
    supabase.rpc("report_summary", {
      p_shop_id: shopId,
      p_from: today.from.toISOString(),
      p_to: today.to.toISOString(),
    }),
    supabase.from("customers").select("*").eq("shop_id", shopId).order("name").limit(200),
  ]);

  const inventoryProducts = (productsRes.data ?? []) as Product[];
  const products = ctx.isDemo ? filterSalesCatalogue(inventoryProducts) : inventoryProducts;
  const sales = (salesRes.data ?? []) as unknown as SaleRow[];
  const todayS = (todayRes.data ?? {}) as ReportSummary;
  const customers = (customersRes.data ?? []) as Customer[];

  return (
    <div>
      <PageHeader
        title={t(lang, "sales.title")}
        subtitle={`${t(lang, "sales.todayTotal")} · ${formatMoney(todayS.sales_total ?? 0)} · ${todayS.sale_count ?? 0} ${t(lang, "reports.bills")}`}
      />

      {products.length === 0 ? (
        <div className="card">
          <Empty
            title={t(lang, "products.title")}
            hint={t(lang, "products.new")}
            action={
              <a href="/products" className="btn btn-primary text-xs">
                {t(lang, "products.new")}
              </a>
            }
          />
        </div>
      ) : (
        <SaleClient products={products} customers={customers} lang={lang} shopName={ctx.shop.name} />
      )}

      <div className="mt-3">
        <Section title={t(lang, "sales.list")}>
          {sales.length === 0 ? (
            <Empty title={t(lang, "sales.empty")} />
          ) : (
            <ul className="divide-y divide-rule">
              {sales.map((sale) => (
                <li key={sale.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-[13px] font-medium text-charcoal">
                          {sale.customers?.name ?? sale.note?.match(/Customer:\s*([^·]+)/i)?.[1]?.trim() ?? t(lang, `sales.${sale.payment_method}` as const)}
                        </span>
                        {sale.source === "voice" && <span className="chip !py-0 !text-[9px]">{t(lang, "sales.voice")}</span>}
                      </div>
                      <div className="text-[11px] text-muted">
                        {formatDate(sale.created_at, lang)} · {formatTime(sale.created_at)}
                        {sale.note?.replace(/(?:^| · )Customer:\s*[^·]+/i, "") ? ` · ${sale.note.replace(/(?:^| · )Customer:\s*[^·]+/i, "").replace(/^ · /, "")}` : ""}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="money text-[13px] font-semibold text-forest">{formatMoney(sale.total_paise)}</div>
                      <div className="text-[10px] uppercase tracking-wide text-muted">{t(lang, `sales.${sale.payment_method}` as const)}</div>
                    </div>
                  </div>
                  <details className="mt-2 rounded-lg bg-ivory px-3 py-2">
                    <summary className="cursor-pointer text-xs font-medium text-forest">View products and bill</summary>
                    <ul className="mt-2 divide-y divide-rule">
                      {(sale.sale_items ?? []).map((item) => (
                        <li key={item.id} className="flex justify-between gap-3 py-2 text-xs">
                          <span>{item.name_snapshot} · {formatQty(Number(item.qty))} {item.unit ?? ""}<small className="block text-muted">{formatUnitRate(Number(item.unit_price_paise), item.unit ?? "pcs")}</small></span>
                          <span className="font-medium">{formatMoney(Number(item.line_total_paise))}</span>
                        </li>
                      ))}
                    </ul>
                    <a className="btn btn-ghost mt-2 text-xs" href={`/sales/${sale.id}/invoice`} target="_blank" rel="noreferrer">Open editable bill / PDF</a>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </div>
  );
}
