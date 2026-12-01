import { getShopContext } from "@/lib/shop";
import { t } from "@/lib/i18n";
import { formatMoney, formatDate } from "@/lib/money";
import type { Customer, KhataEntry } from "@/lib/types";
import { PageHeader, Section, Empty, Stat } from "@/components/ui";
import { AccountClient, type AccountRow } from "@/components/AccountClient";

export const dynamic = "force-dynamic";

export default async function AccountPage() {
  const ctx = await getShopContext();
  if (!ctx) return null;
  const { lang, supabase, shopId } = ctx;

  const [customersRes, entriesRes] = await Promise.all([
    supabase.from("customers").select("*").eq("shop_id", shopId).order("name").limit(300),
    supabase
      .from("khata_entries")
      .select("id,customer_id,kind,amount_paise,note,created_at")
      .eq("shop_id", shopId)
      .order("created_at", { ascending: false })
      .limit(1000),
  ]);

  const customers = (customersRes.data ?? []) as Customer[];
  const entries = (entriesRes.data ?? []) as KhataEntry[];

  const balances = new Map<string, number>();
  for (const e of entries) {
    const delta = e.kind === "credit" ? Number(e.amount_paise) : -Number(e.amount_paise);
    balances.set(e.customer_id, (balances.get(e.customer_id) ?? 0) + delta);
  }

  const rows: AccountRow[] = customers.map((c) => ({
    id: c.id,
    name: c.name,
    phone: c.phone,
    balance: balances.get(c.id) ?? 0,
  }));

  const totalOutstanding = rows.reduce((sum, r) => sum + Math.max(0, r.balance), 0);

  return (
    <div>
      <PageHeader title={t(lang, "account.title")} subtitle={t(lang, "account.owed")} />

      <div className="mb-3 grid grid-cols-2 gap-3">
        <Stat label={t(lang, "account.total")} value={formatMoney(totalOutstanding)} tone="danger" />
        <Stat label={t(lang, "account.customers")} value={String(rows.length)} />
      </div>

      <AccountClient customers={rows} lang={lang} />

      <div className="mt-3">
        <Section title={t(lang, "account.history")}>
          {entries.length === 0 ? (
            <Empty title={t(lang, "common.empty")} />
          ) : (
            <ul className="divide-y divide-rule">
              {entries.slice(0, 20).map((e) => {
                const customer = customers.find((c) => c.id === e.customer_id);
                const credit = e.kind === "credit";
                return (
                  <li key={e.id} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <div className="truncate text-[13px] font-medium text-charcoal">
                        {customer?.name ?? "—"}
                      </div>
                      <div className="text-[11px] text-muted">
                        {formatDate(e.created_at, lang)} ·{" "}
                        {credit ? t(lang, "account.creditSale") : t(lang, "account.payment")}
                      </div>
                    </div>
                    <span className={`money shrink-0 text-[13px] font-semibold ${credit ? "text-danger" : "text-ok"}`}>
                      {credit ? "+" : "−"}
                      {formatMoney(e.amount_paise)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </Section>
      </div>
    </div>
  );
}
