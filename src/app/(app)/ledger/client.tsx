"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import { Download } from "lucide-react";
import { t, type Lang } from "@/lib/i18n";
import { formatMoney, formatDate, formatTime } from "@/lib/money";
import type { Customer, ExpenseRow, SaleRow } from "@/lib/types";
import { PageHeader, Section, Empty } from "@/components/ui";
import { editExpense } from "@/app/actions";

type LedgerTab = "sales" | "expenses" | "accounts";

interface LedgerClientProps {
  sales: unknown[];
  expenses: unknown[];
  customers: unknown[];
  khataEntries: unknown[];
  lang: Lang;
}

export default function LedgerClient({
  sales,
  expenses,
  customers,
  khataEntries,
  lang,
}: LedgerClientProps) {
  const tr = (key: string) => t(lang, key as any);
  const [tab, setTab] = useState<LedgerTab>("sales");
  const [range, setRange] = useState<"today" | "week" | "month" | "year" | "custom">("month");
  const [customFrom, setCustomFrom] = useState<string>("");
  const [customTo, setCustomTo] = useState<string>("");
  const [editingExpense, setEditingExpense] = useState<{ id: string; amount: string; category: string; note: string } | null>(null);
  const [editError, setEditError] = useState<string | null>(null);

  const tabs: { key: LedgerTab; label: string }[] = [
    { key: "sales", label: tr("reports.sales") },
    { key: "expenses", label: tr("expenses.title") },
    { key: "accounts", label: tr("account.title") },
  ];

  const handleEditExpense = async (e: { id: string; amount: string; category: string; note: string }) => {
    const paise = Math.round(Number(e.amount.replace(/[^0-9.-]/g, "")) * 100);
    if (!paise || paise <= 0) {
      setEditError(tr("errors.generic"));
      return;
    }
    setEditError(null);
    try {
      const res = await editExpense({
        expense_id: e.id,
        amount_paise: paise,
        category: e.category,
        note: e.note,
      });
      if (!res.ok) {
        setEditError(tr(res.error as any));
        return;
      }
      setEditingExpense(null);
    } catch {
      setEditError(tr("errors.network"));
    }
  };

  // Compute date range for filtering
  const dateRange = useMemo(() => {
    const now = new Date();
    const ist = new Date(now.getTime() + 330 * 60 * 1000);
    const y = ist.getUTCFullYear();
    const m = ist.getUTCMonth();
    const d = ist.getUTCDate();

    if (range === "today") {
      return {
        from: new Date(Date.UTC(y, m, d, 0, 0, 0) - 330 * 60 * 1000),
        to: new Date(Date.UTC(y, m, d + 1, 0, 0, 0) - 330 * 60 * 1000),
      };
    }
    if (range === "week") {
      return {
        from: new Date(Date.UTC(y, m, d - 6, 0, 0, 0) - 330 * 60 * 1000),
        to: new Date(Date.UTC(y, m, d + 1, 0, 0, 0) - 330 * 60 * 1000),
      };
    }
    if (range === "month") {
      return {
        from: new Date(Date.UTC(y, m, 1, 0, 0, 0) - 330 * 60 * 1000),
        to: new Date(Date.UTC(y, m + 1, 1, 0, 0, 0) - 330 * 60 * 1000),
      };
    }
    if (range === "year") {
      return {
        from: new Date(Date.UTC(y, 0, 1, 0, 0, 0) - 330 * 60 * 1000),
        to: new Date(Date.UTC(y + 1, 0, 1, 0, 0, 0) - 330 * 60 * 1000),
      };
    }
    // custom
    const from = customFrom ? new Date(customFrom + "T00:00:00+05:30") : new Date(Date.UTC(y, m, 1, 0, 0, 0) - 330 * 60 * 1000);
    const to = customTo ? new Date(customTo + "T23:59:59+05:30") : new Date(Date.UTC(y, m + 1, 1, 0, 0, 0) - 330 * 60 * 1000);
    return { from, to };
  }, [range, customFrom, customTo]);

  // Filter data by date range
  const filteredSales = useMemo(() => {
    const { from, to } = dateRange;
    return sales.filter((s: any) => {
      const d = new Date(s.created_at);
      return d >= from && d < to;
    });
  }, [sales, dateRange]);

  const filteredExpenses = useMemo(() => {
    const { from, to } = dateRange;
    return expenses.filter((e: any) => {
      const d = new Date(e.created_at);
      return d >= from && d < to;
    });
  }, [expenses, dateRange]);

  const filteredKhata = useMemo(() => {
    const { from, to } = dateRange;
    return khataEntries.filter((e: any) => {
      const d = new Date(e.created_at);
      return d >= from && d < to;
    });
  }, [khataEntries, dateRange]);

  // Compute customer balances from filtered khata entries
  const balances = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of filteredKhata as any[]) {
      const delta = e.kind === "credit" ? Number(e.amount_paise) : -Number(e.amount_paise);
      map.set(e.customer_id, (map.get(e.customer_id) ?? 0) + delta);
    }
    return map;
  }, [filteredKhata]);

  return (
    <div>
      <PageHeader
        title={tr("reports.title")}
        subtitle={tr("reports.grossNote")}
        actions={
          <Link href="/api/export?type=sales&days=30" className="btn btn-ghost text-xs">
            <Download size={14} aria-hidden /> {tr("reports.exportSales")}
          </Link>
        }
      />

      {/* Tab selector */}
      <div className="mb-3 inline-flex rounded-lg border border-rule bg-card p-1">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`px-3 py-1.5 text-xs font-semibold transition-colors ${
              tab === t.key ? "bg-forest text-white" : "text-muted hover:text-forest"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Date range selector */}
      <div className="mb-3 flex flex-wrap items-center gap-3">
        {["today", "week", "month", "year", "custom"].map((r) => (
          <button
            key={r}
            onClick={() => { setRange(r as any); setCustomFrom(""); setCustomTo(""); }}
            className={`px-2 py-1 text-xs rounded border transition-colors ${
              range === r ? "bg-forest text-white border-forest" : "border-rule text-muted hover:text-forest"
            }`}
          >
            {r === "today" ? tr("reports.today") : r === "week" ? tr("reports.week") : r === "month" ? tr("reports.month") : r === "year" ? "Year" : "Custom"}
          </button>
        ))}
        {range === "custom" && (
          <>
            <label className="text-[10px] text-muted">From</label>
            <input
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="input text-xs"
            />
            <label className="text-[10px] text-muted">To</label>
            <input
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              className="input text-xs"
            />
          </>
        )}
      </div>

      {/* Sales Ledger */}
      {tab === "sales" && (
        <Section title={tr("reports.sales")}>
          {filteredSales.length === 0 ? (
            <Empty title={tr("reports.noData")} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-rule text-[10px] uppercase tracking-wider text-muted">
                    <th className="pb-2">{tr("common.bill")}</th>
                    <th className="pb-2">{tr("common.date")}</th>
                    <th className="pb-2">{tr("common.time")}</th>
                    <th className="pb-2">{tr("sales.paymentMethod")}</th>
                    <th className="pb-2 text-right">{tr("common.total")}</th>
                    <th className="pb-2">{tr("common.customer")}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredSales.map((s: any) => (
                    <tr key={s.id} className="border-b border-rule/50">
                      <td className="py-2 truncate max-w-xs">#{s.id.slice(0, 8)}</td>
                      <td className="py-2">{formatDate(s.created_at, lang)}</td>
                      <td className="py-2">{formatTime(s.created_at)}</td>
                      <td className="py-2">{t(lang, `sales.${s.payment_method}` as any)}</td>
                      <td className="py-2 text-right">{formatMoney(s.total_paise)}</td>
                      <td className="py-2 truncate max-w-xs">
                        {s.customers?.name ?? tr("sales.sessionAnonymous").replace("{n}", "#" + s.id.slice(0, 4))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Section>
      )}

      {/* Expenses Ledger */}
      {tab === "expenses" && (
        <Section title={tr("expenses.title")}>
          {filteredExpenses.length === 0 ? (
            <Empty title={tr("reports.noData")} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-rule text-[10px] uppercase tracking-wider text-muted">
                    <th className="pb-2">{tr("expenses.title")}</th>
                    <th className="pb-2">{tr("expenses.list")}</th>
                    <th className="pb-2">{tr("common.date")}</th>
                    <th className="pb-2">{tr("common.time")}</th>
                    <th className="pb-2 text-right">{tr("common.amount")}</th>
                    <th className="pb-2" />
                  </tr>
                </thead>
                <tbody>
                  {filteredExpenses.map((e: any) => {
                    const isEditing = editingExpense?.id === e.id;
                    return (
                      <tr key={e.id} className="border-b border-rule/50">
                        {isEditing ? (
                          <>
                            <td className="py-2">
                              <input
                                value={editingExpense?.category || e.category}
                                onChange={(ev) => setEditingExpense({ ...editingExpense!, category: ev.target.value })}
                                className="input text-xs"
                              />
                            </td>
                            <td className="py-2">
                              <input
                                type="text"
                                value={editingExpense?.note || e.note || ""}
                                onChange={(ev) => setEditingExpense({ ...editingExpense!, note: ev.target.value })}
                                className="input text-xs"
                              />
                            </td>
                            <td className="py-2">{formatDate(e.created_at, lang)}</td>
                            <td className="py-2">{formatTime(e.created_at)}</td>
                            <td className="py-2 text-right">
                              <input
                                type="text"
                                value={editingExpense?.amount || formatMoney(e.amount_paise).replace(/[^0-9.]/g, "")}
                                onChange={(ev) => setEditingExpense({ ...editingExpense!, amount: ev.target.value })}
                                className="input text-xs text-right w-20"
                              />
                            </td>
                            <td className="py-2">
                              <div className="flex gap-1">
                                <button
                                  onClick={() => handleEditExpense({ id: e.id, amount: editingExpense?.amount || "", category: editingExpense?.category || e.category, note: editingExpense?.note || e.note || "" })}
                                  className="btn btn-ghost text-xs"
                                >
                                  {tr("common.save")}
                                </button>
                                <button
                                  onClick={() => setEditingExpense(null)}
                                  className="btn btn-ghost text-xs"
                                >
                                  {tr("common.cancel")}
                                </button>
                              </div>
                            </td>
                          </>
                        ) : (
                          <>
                            <td className="py-2 truncate">
                              {t(lang, `expenses.${e.category}` as any) !== `expenses.${e.category}`
                                ? t(lang, `expenses.${e.category}` as any)
                                : e.category}
                            </td>
                            <td className="py-2 truncate">{e.note || "—"}</td>
                            <td className="py-2">{formatDate(e.created_at, lang)}</td>
                            <td className="py-2">{formatTime(e.created_at)}</td>
                            <td className="py-2 text-right">{formatMoney(e.amount_paise)}</td>
                            <td className="py-2">
                              <button
                                onClick={() => setEditingExpense({ id: e.id, amount: formatMoney(e.amount_paise).replace(/[^0-9.]/g, ""), category: e.category, note: e.note || "" })}
                                className="btn btn-ghost text-xs"
                              >
                                <span className="mr-1">✎</span>{tr("common.edit")}
                              </button>
                            </td>
                          </>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {editError && (
            <div role="alert" className="mt-2 rounded-lg border border-danger/25 bg-[#fdf1f0] px-3 py-2 text-xs text-danger">
              {editError}
            </div>
          )}
        </Section>
      )}

      {/* Customer Accounts Ledger */}
      {tab === "accounts" && (
        <Section title={tr("account.title")}>
          {customers.length === 0 ? (
            <Empty title={tr("account.noCustomers")} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-rule text-[10px] uppercase tracking-wider text-muted">
                    <th className="pb-2">{tr("common.customer")}</th>
                    <th className="pb-2">{tr("common.phone")}</th>
                    <th className="pb-2 text-right">{tr("account.balance")}</th>
                    <th className="pb-2">{tr("account.status")}</th>
                  </tr>
                </thead>
                <tbody>
                  {customers.map((c: any) => {
                    const balance = balances.get(c.id) ?? 0;
                    return (
                      <tr key={c.id} className="border-b border-rule/50">
                        <td className="py-2">{c.name}</td>
                        <td className="py-2">{c.phone || "—"}</td>
                        <td className="py-2 text-right">
                          <span className={`font-semibold ${balance > 0 ? "text-danger" : "text-ok"}`}>
                            {formatMoney(balance)}
                          </span>
                        </td>
                        <td className="py-2">
                          <span className={`text-[10px] uppercase tracking-wide ${balance > 0 ? "text-danger" : "text-ok"}`}>
                            {balance > 0 ? tr("account.owed") : tr("account.settled")}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Section>
      )}
    </div>
  );
}
