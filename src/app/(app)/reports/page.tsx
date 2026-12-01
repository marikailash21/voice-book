import Link from "next/link";
import { Download } from "lucide-react";
import { getShopContext } from "@/lib/shop";
import { t } from "@/lib/i18n";
import { formatMoney, istRange } from "@/lib/money";
import type { ReportSummary } from "@/lib/types";
import { PageHeader, Section, Stat, BarChart, Empty } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function ReportsPage({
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
  const range = istRange(days);

  const { data } = await supabase.rpc("report_summary", {
    p_shop_id: shopId,
    p_from: range.from.toISOString(),
    p_to: range.to.toISOString(),
  });

  const summary = (data ?? {}) as ReportSummary;
  const daily = summary.daily ?? [];
  const hasData = (summary.sale_count ?? 0) > 0;

  const dayLabel = (day: string) =>
    new Intl.DateTimeFormat(lang === "ta" ? "ta-IN" : "en-IN", {
      day: "2-digit",
      month: "short",
      timeZone: "Asia/Kolkata",
    }).format(new Date(String(day).slice(0, 10) + "T12:00:00+05:30"));

  const tabs = [
    { value: "1", label: tr("reports.today") },
    { value: "7", label: tr("reports.week") },
    { value: "30", label: tr("reports.month") },
  ];

  return (
    <div>
      <PageHeader
        title={tr("reports.title")}
        subtitle={tr("reports.grossNote")}
        actions={
          <>
            <Link href={`/api/export?type=sales&days=${days}`} className="btn btn-ghost text-xs">
              <Download size={14} aria-hidden /> {tr("reports.exportSales")}
            </Link>
            <Link href={`/api/export?type=expenses&days=${days}`} className="btn btn-ghost text-xs">
              <Download size={14} aria-hidden /> {tr("reports.exportExpenses")}
            </Link>
          </>
        }
      />

      <div className="mb-3 inline-flex rounded-lg border border-rule bg-card p-1">
        {tabs.map((tab) => (
          <Link
            key={tab.value}
            href={`/reports?range=${tab.value}`}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
              String(days) === tab.value ? "bg-forest text-white" : "text-muted hover:text-forest"
            }`}
          >
            {tab.label}
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label={tr("reports.sales")} value={formatMoney(summary.sales_total ?? 0)} tone="ok" />
        <Stat label={tr("reports.expenses")} value={formatMoney(summary.expenses_total ?? 0)} tone="warn" />
        <Stat label={tr("reports.purchases")} value={formatMoney(summary.purchases_total ?? 0)} />
        <Stat label={tr("reports.outstanding")} value={formatMoney(summary.khata_outstanding ?? 0)} tone="danger" />
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-[1.4fr_1fr]">
        <Section
          title={tr("reports.daily")}
          action={<span className="text-[11px] text-muted">{summary.sale_count ?? 0} {tr("reports.bills")}</span>}
        >
          {!hasData ? <Empty title={tr("reports.noData")} /> : <BarChart data={daily} labelFor={dayLabel} height={150} />}
        </Section>

        <Section title={tr("reports.paymentSplit")}>
          <ul className="space-y-2.5">
            {[
              { label: tr("sales.cash"), value: summary.cash_total ?? 0, color: "bg-forest" },
              { label: tr("sales.upi"), value: summary.upi_total ?? 0, color: "bg-saffron" },
              { label: tr("sales.credit"), value: summary.credit_total ?? 0, color: "bg-danger" },
            ].map((row) => {
              const pct = summary.sales_total ? Math.round((row.value / summary.sales_total) * 100) : 0;
              return (
                <li key={row.label}>
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="text-charcoal">{row.label}</span>
                    <span className="money font-semibold text-forest">{formatMoney(row.value)}</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-ivory">
                    <div className={`h-full rounded-full ${row.color}`} style={{ width: `${pct}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="mt-4 border-t border-rule pt-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                {tr("dash.profit")}
              </span>
              <span className="money text-sm font-bold text-ok">
                {summary.cost_missing ? "—" : formatMoney(summary.gross_margin ?? 0)}
              </span>
            </div>
            <p className="mt-1 text-[10px] leading-relaxed text-muted">
              {summary.cost_missing ? tr("dash.profitMissing") : tr("dash.profitHint")}
            </p>
          </div>
        </Section>
      </div>

      <div className="mt-3">
        <Section title={tr("reports.topProducts")}>
          {(summary.top_products ?? []).length === 0 ? (
            <Empty title={tr("reports.noData")} />
          ) : (
            <ul className="divide-y divide-rule">
              {(summary.top_products ?? []).map((p, i) => (
                <li key={`${p.name}-${i}`} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-sage text-[10px] font-bold text-forest">
                      {i + 1}
                    </span>
                    <span className="truncate text-[13px] text-charcoal">{p.name}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-4">
                    <span className="text-[11px] text-muted">{p.qty}</span>
                    <span className="money text-[13px] font-semibold text-forest">{formatMoney(p.revenue)}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </div>
  );
}
