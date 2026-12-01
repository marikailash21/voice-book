import Link from "next/link";
import { Download } from "lucide-react";
import { getShopContext } from "@/lib/shop";
import { t } from "@/lib/i18n";
import { formatMoney, formatDate, istRange } from "@/lib/money";
import type { ExpenseRow, ReportSummary } from "@/lib/types";
import { PageHeader, Section, Empty, Stat } from "@/components/ui";
import { ExpenseForm } from "@/components/ExpenseForm";

export const dynamic = "force-dynamic";

export default async function ExpensesPage() {
  const ctx = await getShopContext();
  if (!ctx) return null;
  const { lang, supabase, shopId } = ctx;

  const month = istRange(30);
  const today = istRange(1);

  const [expensesRes, monthRes, todayRes] = await Promise.all([
    supabase
      .from("expenses")
      .select("id,category,amount_paise,note,created_at")
      .eq("shop_id", shopId)
      .order("created_at", { ascending: false })
      .limit(30),
    supabase.rpc("report_summary", {
      p_shop_id: shopId,
      p_from: month.from.toISOString(),
      p_to: month.to.toISOString(),
    }),
    supabase.rpc("report_summary", {
      p_shop_id: shopId,
      p_from: today.from.toISOString(),
      p_to: today.to.toISOString(),
    }),
  ]);

  const expenses = (expensesRes.data ?? []) as ExpenseRow[];
  const monthS = (monthRes.data ?? {}) as ReportSummary;
  const todayS = (todayRes.data ?? {}) as ReportSummary;

  return (
    <div>
      <PageHeader
        title={t(lang, "expenses.title")}
        subtitle={t(lang, "expenses.totalMonth")}
        actions={
          <Link href="/api/export?type=expenses&days=30" className="btn btn-ghost text-xs">
            <Download size={14} aria-hidden /> {t(lang, "common.export")}
          </Link>
        }
      />

      <div className="mb-3 grid grid-cols-2 gap-3">
        <Stat label={t(lang, "common.today")} value={formatMoney(todayS.expenses_total ?? 0)} tone="warn" />
        <Stat label={t(lang, "common.month")} value={formatMoney(monthS.expenses_total ?? 0)} tone="warn" />
      </div>

      <div className="grid gap-3 lg:grid-cols-[1fr_1.15fr]">
        <ExpenseForm lang={lang} />

        <Section title={t(lang, "expenses.list")}>
          {expenses.length === 0 ? (
            <Empty title={t(lang, "expenses.empty")} />
          ) : (
            <ul className="divide-y divide-rule">
              {expenses.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <div className="truncate text-[13px] font-medium text-charcoal">
                      {t(lang, `expenses.${e.category}` as never) !== `expenses.${e.category}`
                        ? t(lang, `expenses.${e.category}` as never)
                        : e.category}
                    </div>
                    <div className="truncate text-[11px] text-muted">
                      {formatDate(e.created_at, lang)}
                      {e.note ? ` · ${e.note}` : ""}
                    </div>
                  </div>
                  <span className="money shrink-0 text-[13px] font-semibold text-warn">
                    {formatMoney(e.amount_paise)}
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
