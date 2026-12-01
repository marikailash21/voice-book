"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, CheckCircle2 } from "lucide-react";
import { saveExpense } from "@/app/actions";
import { formatMoney, toPaise } from "@/lib/money";
import { t, type Key, type Lang } from "@/lib/i18n";

const CATEGORIES = ["rent", "electricity", "transport", "wages", "other"] as const;

export function ExpenseForm({ lang }: { lang: Lang }) {
  const tr = (key: Key) => t(lang, key);
  const router = useRouter();
  const [, start] = useTransition();

  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState<string>("other");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<number | null>(null);
  const [idem, setIdem] = useState(() => crypto.randomUUID());

  async function submit() {
    const paise = toPaise(amount);
    if (paise <= 0) {
      setError(tr("errors.generic"));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await saveExpense({
        amount_paise: paise,
        category,
        note,
        idempotency_key: idem,
      });
      if (!res.ok) {
        setError(tr(res.error as Key));
        return;
      }
      setDone(paise);
      setAmount("");
      setNote("");
      setIdem(crypto.randomUUID());
      start(() => router.refresh());
    } catch {
      setError(tr("errors.network"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="card p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="amt">{tr("common.amount")} (₹)</label>
          <input
            id="amt"
            className="input text-lg font-semibold"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0.00"
          />
        </div>
        <div>
          <label className="label" htmlFor="cat">{tr("common.category")}</label>
          <select id="cat" className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {tr(`expenses.${c}` as Key)}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="mt-3">
        <label className="label" htmlFor="enote">{tr("common.note")}</label>
        <input id="enote" className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
      </div>

      {error && (
        <div role="alert" className="mt-3 rounded-lg border border-danger/25 bg-[#fdf1f0] px-3 py-2 text-xs text-danger">
          {error}
        </div>
      )}

      {done !== null && (
        <div className="mt-3 flex items-center gap-2 rounded-lg border border-ok/25 bg-[#eef7f1] px-3 py-2 text-xs text-ok">
          <CheckCircle2 size={14} aria-hidden /> {tr("expenses.saved")} · {formatMoney(done)}
        </div>
      )}

      <button type="button" className="btn btn-primary mt-3 w-full py-3" onClick={submit} disabled={saving}>
        {saving ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
        {tr("common.save")}
      </button>
    </div>
  );
}
