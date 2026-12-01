import Link from "next/link";
import { ArrowUpRight, Mic, PackageX, TriangleAlert, Clock3 } from "lucide-react";
import { getShopContext } from "@/lib/shop";
import { istRange, formatMoney, formatTime, formatDate, formatQty } from "@/lib/money";
import { t } from "@/lib/i18n";
import type { Product, ReportSummary, SaleRow } from "@/lib/types";
import { PageHeader, Stat, Section, Empty, BarChart } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  const ctx = await getShopContext();
  if (!ctx) return null;
  const { lang, supabase, shopId } = ctx;
  const tr = (key: Parameters<typeof t>[1]) => t(lang, key);

  const params = await searchParams;
  const days = params.range === "1" ? 1 : params.range === "30" ? 30 : 7;

  const today = istRange(1);
  const week = istRange(days);
  const month = istRange(30);

  const [todayRes, weekRes, monthRes, recentRes, productsRes] = await Promise.all([
    supabase.rpc("report_summary", {
      p_shop_id: shopId,
      p_from: today.from.toISOString(),
      p_to: today.to.toISOString(),
    }),
    supabase.rpc("report_summary", {
      p_shop_id: shopId,
      p_from: week.from.toISOString(),
      p_to: week.to.toISOString(),
    }),
    supabase.rpc("report_summary", {
      p_shop_id: shopId,
      p_from: month.from.toISOString(),
      p_to: month.to.toISOString(),
    }),
    supabase
      .from("sales")
      .select("id,total_paise,payment_method,note,source,created_at,customer_id,customers(name)")
      .eq("shop_id", shopId)
      .order("created_at", { ascending: false })
      .limit(6),
    supabase
      .from("products")
      .select("*")
      .eq("shop_id", shopId)
      .eq("is_active", true)
      .limit(500),
  ]);

  const todayS = (todayRes.data ?? {}) as ReportSummary;
  const weekS = (weekRes.data ?? {}) as ReportSummary;
  const monthS = (monthRes.data ?? {}) as ReportSummary;
  const recent = (recentRes.data ?? []) as unknown as SaleRow[];
  const products = (productsRes.data ?? []) as Product[];

  const inventoryValue = products.reduce(
    (sum, p) => sum + Number(p.stock_qty) * Number(p.cost_paise),
    0,
  );

  const lowStock = products
    .filter((p) => Number(p.stock_qty) <= Number(p.low_stock_qty))
    .sort((a, b) => Number(a.stock_qty) - Number(b.stock_qty))
    .slice(0, 5);

  const soon = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const expiring = products
    .filter((p) => p.expiry_date && p.expiry_date <= soon)
    .sort((a, b) => String(a.expiry_date).localeCompare(String(b.expiry_date)))
    .slice(0, 5);

  const dayLabel = (day: string) =>
    new Intl.DateTimeFormat(lang === "ta" ? "ta-IN" : "en-IN", {
      weekday: "short",
      timeZone: "Asia/Kolkata",
    }).format(new Date(String(day).slice(0, 10) + "T12:00:00+05:30"));

  return (
    <div>
      <PageHeader
        title={tr("dash.title")}
        subtitle={`${tr("dash.greeting")} · ${new Intl.DateTimeFormat(lang === "ta" ? "ta-IN" : "en-IN", {
          weekday: "long",
          day: "numeric",
          month: "long",
          timeZone: "Asia/Kolkata",
        }).format(new Date())}`}
        actions={
          <Link href="/sales" className="btn btn-primary">
            <Mic size={16} aria-hidden /> {tr("dash.quickSale")}
          </Link>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="col-span-2 card bg-forest px-4 py-4 text-white sm:col-span-2">
          <div className="text-[10px] font-semibold uppercase tracking-[0.1em] text-sage/80">
            {tr("dash.sales")}
          </div>
          <div className="money mt-1 text-[1.9rem] font-bold leading-none">
            {formatMoney(todayS.sales_total ?? 0)}
          </div>
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-sage/90">
            <span>
              {tr("dash.cash")} · <b className="money">{formatMoney(todayS.cash_total ?? 0)}</b>
            </span>
            <span>
              {tr("dash.upi")} · <b className="money">{formatMoney(todayS.upi_total ?? 0)}</b>
            </span>
            <span>
              {tr("dash.credit")} · <b className="money">{formatMoney(todayS.credit_total ?? 0)}</b>
            </span>
          </div>
          <div className="mt-2 text-[11px] text-sage/70">
            {todayS.sale_count ?? 0} {tr("dash.count")}
          </div>
        </div>

        <Stat label={tr("dash.expenses")} value={formatMoney(todayS.expenses_total ?? 0)} tone="warn" />
        <Stat
          label={tr("dash.profit")}
          value={todayS.cost_missing ? "—" : formatMoney(todayS.gross_margin ?? 0)}
          hint={todayS.cost_missing ? tr("dash.profitMissing") : tr("dash.profitHint")}
          tone="ok"
        />
        <Stat
          label={tr("dash.purchases")}
          value={formatMoney(monthS.purchases_total ?? 0, { compact: true })}
        />
        <Stat
          label={tr("dash.inventory")}
          value={formatMoney(inventoryValue, { compact: true })}
          hint={tr("dash.inventoryHint")}
        />
        <Stat
          label={tr("dash.account")}
          value={formatMoney(monthS.khata_outstanding ?? 0)}
          tone={(monthS.khata_outstanding ?? 0) > 0 ? "danger" : "default"}
        />
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-[1.35fr_1fr]">
        <Section
          title={days === 1 ? tr("reports.today") : days === 30 ? tr("reports.month") : tr("dash.last7")}
          action={
            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-md border border-rule bg-card p-0.5">
                {[
                  { value: "1", label: tr("reports.today") },
                  { value: "7", label: tr("reports.week") },
                  { value: "30", label: tr("reports.month") },
                ].map((tab) => (
                  <Link
                    key={tab.value}
                    href={`/dashboard?range=${tab.value}`}
                    className={`rounded px-2 py-1 text-[10px] font-semibold transition-colors ${
                      String(days) === tab.value ? "bg-forest text-white" : "text-muted hover:text-forest"
                    }`}
                  >
                    {tab.label}
                  </Link>
                ))}
              </div>
              <span className="text-[11px] font-semibold text-forest">
                {formatMoney(weekS.sales_total ?? 0)}
              </span>
            </div>
          }
        >
          <BarChart data={weekS.daily ?? []} labelFor={dayLabel} />
        </Section>

        <Section
          title={tr("dash.recent")}
          action={
            <Link href="/sales" className="text-[11px] font-semibold text-forest underline underline-offset-2">
              {tr("common.viewAll")}
            </Link>
          }
        >
          {recent.length === 0 ? (
            <Empty title={tr("sales.empty")} />
          ) : (
            <ul className="divide-y divide-rule">
              {recent.map((sale) => (
                <li key={sale.id} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <div className="truncate text-[13px] font-medium text-charcoal">
                      {sale.customers?.name ?? tr(`sales.${sale.payment_method}`)}
                    </div>
                    <div className="text-[11px] text-muted">
                      {formatDate(sale.created_at, lang)} · {formatTime(sale.created_at)}
                    </div>
                  </div>
                  <div className="money shrink-0 text-[13px] font-semibold text-forest">
                    {formatMoney(sale.total_paise)}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Section
          title={tr("dash.lowStock")}
          action={
            <Link href="/products" className="text-[11px] font-semibold text-forest underline underline-offset-2">
              {tr("common.viewAll")}
            </Link>
          }
        >
          {lowStock.length === 0 ? (
            <Empty title={tr("dash.allGood")} />
          ) : (
            <ul className="divide-y divide-rule">
              {lowStock.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                  <div className="flex min-w-0 items-center gap-2">
                    <PackageX size={15} className="shrink-0 text-warn" aria-hidden />
                    <span className="truncate text-[13px] text-charcoal">
                      {lang === "ta" ? p.name_ta || p.name : p.name}
                    </span>
                  </div>
                  <span className="chip chip-warn shrink-0">
                    {formatQty(Number(p.stock_qty))} {p.unit}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title={tr("dash.expiring")}>
          {expiring.length === 0 ? (
            <Empty title={tr("dash.noneExpiring")} />
          ) : (
            <ul className="divide-y divide-rule">
              {expiring.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                  <div className="flex min-w-0 items-center gap-2">
                    <Clock3 size={15} className="shrink-0 text-danger" aria-hidden />
                    <span className="truncate text-[13px] text-charcoal">
                      {lang === "ta" ? p.name_ta || p.name : p.name}
                    </span>
                  </div>
                  <span className="chip chip-danger shrink-0">{p.expiry_date}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <Link href="/purchases" className="btn btn-ghost text-xs">
          <ArrowUpRight size={14} aria-hidden /> {tr("purchases.new")}
        </Link>
        <Link href="/expenses" className="btn btn-ghost text-xs">
          <ArrowUpRight size={14} aria-hidden /> {tr("expenses.new")}
        </Link>
        <Link href="/account" className="btn btn-ghost text-xs">
          <ArrowUpRight size={14} aria-hidden /> {tr("account.recordPayment")}
        </Link>
        <span className="ml-auto inline-flex items-center gap-1.5 self-center text-[11px] text-muted">
          <TriangleAlert size={12} aria-hidden /> {tr("common.neverProfit")}
        </span>
      </div>
    </div>
  );
}
