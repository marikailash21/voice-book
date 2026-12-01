"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Wallet, X } from "lucide-react";
import { addCustomer, recordRepayment } from "@/app/actions";
import { formatMoney, toPaise, formatDate } from "@/lib/money";
import { t, type Key, type Lang } from "@/lib/i18n";
import { Empty } from "@/components/ui";

export type AccountRow = {
  id: string;
  name: string;
  phone: string | null;
  balance: number;
};

export function AccountClient({ customers, lang }: { customers: AccountRow[]; lang: Lang }) {
  const tr = (key: Key) => t(lang, key);
  const router = useRouter();
  const [, start] = useTransition();

  const [paying, setPaying] = useState<AccountRow | null>(null);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submitPayment() {
    if (!paying) return;
    const paise = toPaise(amount);
    if (paise <= 0) return;
    setBusy(true);
    setError(null);
    try {
      const res = await recordRepayment({
        customer_id: paying.id,
        amount_paise: paise,
        note,
        idempotency_key: crypto.randomUUID(),
      });
      if (!res.ok) {
        setError(tr(res.error as Key));
        return;
      }
      setPaying(null);
      setAmount("");
      setNote("");
      start(() => router.refresh());
    } finally {
      setBusy(false);
    }
  }

  async function submitCustomer() {
    if (!newName.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await addCustomer({ name: newName, phone: newPhone });
      if (!res.ok) {
        setError(tr(res.error as Key));
        return;
      }
      setAdding(false);
      setNewName("");
      setNewPhone("");
      start(() => router.refresh());
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="mb-3 flex justify-end">
        <button type="button" className="btn btn-ghost text-xs" onClick={() => setAdding(true)}>
          <Plus size={14} aria-hidden /> {tr("account.newCustomer")}
        </button>
      </div>

      {customers.length === 0 ? (
        <div className="card">
          <Empty title={tr("account.noCustomers")} />
        </div>
      ) : (
        <div className="card divide-y divide-rule">
          {customers.map((c) => (
            <div key={c.id} className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <div className="truncate text-[13.5px] font-medium text-charcoal">{c.name}</div>
                <div className="text-[11px] text-muted">{c.phone || "—"}</div>
              </div>
              <div className="flex items-center gap-3">
                <div className="text-right">
                  <div
                    className={`money text-[14px] font-bold ${c.balance > 0 ? "text-danger" : "text-ok"}`}
                  >
                    {formatMoney(c.balance)}
                  </div>
                  <div className="text-[10px] uppercase tracking-wide text-muted">
                    {c.balance > 0 ? tr("account.owed") : tr("account.settled")}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost !px-2.5 !py-1.5 text-xs"
                  onClick={() => {
                    setPaying(c);
                    setAmount(String(Math.max(0, c.balance) / 100));
                    setNote("");
                    setError(null);
                  }}
                >
                  <Wallet size={13} aria-hidden /> {tr("account.payment")}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {paying && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-charcoal/40 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-card p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-forest">{tr("account.recordPayment")}</h2>
              <button type="button" className="text-muted" onClick={() => setPaying(null)} aria-label={tr("common.close")}>
                <X size={16} aria-hidden />
              </button>
            </div>
            <p className="mt-0.5 text-[11px] text-muted">
              {paying.name} · {formatMoney(paying.balance)}
            </p>
            <label className="label mt-3" htmlFor="pay">{tr("common.amount")} (₹)</label>
            <input
              id="pay"
              className="input text-lg font-semibold"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
            <label className="label mt-3" htmlFor="paynote">{tr("common.note")}</label>
            <input id="paynote" className="input" value={note} onChange={(e) => setNote(e.target.value)} />
            {error && <p className="mt-2 text-xs text-danger">{error}</p>}
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" className="btn btn-ghost" onClick={() => setPaying(null)}>
                {tr("common.cancel")}
              </button>
              <button type="button" className="btn btn-primary" onClick={submitPayment} disabled={busy}>
                {busy && <Loader2 size={14} className="animate-spin" />}
                {tr("common.save")}
              </button>
            </div>
          </div>
        </div>
      )}

      {adding && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-charcoal/40 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-card p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-forest">{tr("account.newCustomer")}</h2>
              <button type="button" className="text-muted" onClick={() => setAdding(false)} aria-label={tr("common.close")}>
                <X size={16} aria-hidden />
              </button>
            </div>
            <label className="label mt-3" htmlFor="cname">{tr("common.name")}</label>
            <input id="cname" className="input" value={newName} onChange={(e) => setNewName(e.target.value)} />
            <label className="label mt-3" htmlFor="cphone">
              {tr("common.phone")} <span className="normal-case text-muted">({tr("common.optional")})</span>
            </label>
            <input id="cphone" className="input" value={newPhone} onChange={(e) => setNewPhone(e.target.value)} />
            {error && <p className="mt-2 text-xs text-danger">{error}</p>}
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" className="btn btn-ghost" onClick={() => setAdding(false)}>
                {tr("common.cancel")}
              </button>
              <button type="button" className="btn btn-primary" onClick={submitCustomer} disabled={busy}>
                {busy && <Loader2 size={14} className="animate-spin" />}
                {tr("common.save")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
