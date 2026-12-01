"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Trash2, CheckCircle2 } from "lucide-react";
import { savePurchase } from "@/app/actions";
import { formatMoney, toPaise, fromPaise } from "@/lib/money";
import { t, type Key, type Lang } from "@/lib/i18n";
import type { Product } from "@/lib/types";

type Line = { product_id: string; name: string; qty: number; unit_cost_paise: number; unit: string };

export function PurchaseForm({ products, lang }: { products: Product[]; lang: Lang }) {
  const tr = (key: Key) => t(lang, key);
  const router = useRouter();
  const [, start] = useTransition();

  const [supplier, setSupplier] = useState("");
  const [payment, setPayment] = useState<"cash" | "upi" | "credit">("cash");
  const [note, setNote] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [pickId, setPickId] = useState(products[0]?.id ?? "");
  const [qty, setQty] = useState("1");
  const [cost, setCost] = useState(
    products[0] ? String(fromPaise(products[0].cost_paise)) : "",
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<number | null>(null);
  const [idem] = useState(() => crypto.randomUUID());

  const total = useMemo(
    () => lines.reduce((s, l) => s + Math.round(l.qty * l.unit_cost_paise), 0),
    [lines],
  );

  function onPick(id: string) {
    setPickId(id);
    const p = products.find((x) => x.id === id);
    if (p) setCost(String(fromPaise(p.cost_paise)));
  }

  function addLine() {
    const product = products.find((p) => p.id === pickId);
    const q = Number(qty);
    if (!product || !Number.isFinite(q) || q <= 0) return;
    setLines((prev) => [
      ...prev,
      {
        product_id: product.id,
        name: product.name,
        qty: q,
        unit_cost_paise: toPaise(cost),
        unit: product.unit,
      },
    ]);
    setQty("1");
  }

  async function submit() {
    if (lines.length === 0) {
      setError(tr("sales.needItems"));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await savePurchase({
        items: lines.map((l) => ({
          product_id: l.product_id,
          qty: l.qty,
          unit_cost_paise: l.unit_cost_paise,
        })),
        supplier,
        payment_method: payment,
        note,
        idempotency_key: idem,
      });
      if (!res.ok) {
        setError(tr(res.error as Key));
        return;
      }
      setDone(total);
      setLines([]);
      setSupplier("");
      setNote("");
      start(() => router.refresh());
    } catch {
      setError(tr("errors.network"));
    } finally {
      setSaving(false);
    }
  }

  if (done !== null) {
    return (
      <div className="card p-6 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-sage text-forest">
          <CheckCircle2 size={24} aria-hidden />
        </div>
        <h2 className="mt-3 text-base font-semibold text-forest">{tr("purchases.saved")}</h2>
        <div className="money mt-1 text-2xl font-bold text-charcoal">{formatMoney(done)}</div>
        <button type="button" className="btn btn-primary mt-4" onClick={() => setDone(null)}>
          {tr("purchases.new")}
        </button>
      </div>
    );
  }

  return (
    <div className="card p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="supplier">{tr("common.supplier")}</label>
          <input id="supplier" className="input" value={supplier} onChange={(e) => setSupplier(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="pmode">{tr("sales.paymentMethod")}</label>
          <select id="pmode" className="input" value={payment} onChange={(e) => setPayment(e.target.value as typeof payment)}>
            <option value="cash">{tr("sales.cash")}</option>
            <option value="upi">{tr("sales.upi")}</option>
            <option value="credit">{tr("sales.credit")}</option>
          </select>
        </div>
      </div>

      <div className="mt-3 rounded-lg border border-rule bg-ivory p-3">
        <div className="grid gap-2 sm:grid-cols-[1.6fr_0.6fr_0.8fr_auto]">
          <div>
            <label className="label" htmlFor="pp">{tr("purchases.pickProduct")}</label>
            <select id="pp" className="input" value={pickId} onChange={(e) => onPick(e.target.value)}>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {lang === "ta" ? p.name_ta || p.name : p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="pq">{tr("common.qty")}</label>
            <input id="pq" className="input" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="pc">{tr("purchases.unitCost")} (₹)</label>
            <input id="pc" className="input" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} />
          </div>
          <div className="flex items-end">
            <button type="button" className="btn btn-primary w-full" onClick={addLine}>
              <Plus size={15} aria-hidden /> {tr("purchases.addItem")}
            </button>
          </div>
        </div>
      </div>

      {lines.length > 0 && (
        <ul className="mt-3 divide-y divide-rule">
          {lines.map((l, i) => (
            <li key={`${l.product_id}-${i}`} className="flex items-center justify-between gap-2 py-2">
              <div className="min-w-0">
                <div className="truncate text-[13px] font-medium text-charcoal">{l.name}</div>
                <div className="text-[11px] text-muted">
                  {l.qty} {l.unit} × {formatMoney(l.unit_cost_paise)}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="money text-[13px] font-semibold text-forest">
                  {formatMoney(Math.round(l.qty * l.unit_cost_paise))}
                </span>
                <button
                  type="button"
                  className="text-muted hover:text-danger"
                  onClick={() => setLines((prev) => prev.filter((_, idx) => idx !== i))}
                  aria-label={tr("common.remove")}
                >
                  <Trash2 size={14} aria-hidden />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-3">
        <label className="label" htmlFor="pnote">{tr("common.note")}</label>
        <input id="pnote" className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
      </div>

      {error && (
        <div role="alert" className="mt-3 rounded-lg border border-danger/25 bg-[#fdf1f0] px-3 py-2 text-xs text-danger">
          {error}
        </div>
      )}

      <div className="mt-3 flex items-center justify-between border-t border-rule pt-3">
        <span className="text-xs font-semibold uppercase tracking-wide text-muted">{tr("common.total")}</span>
        <span className="money text-xl font-bold text-forest">{formatMoney(total)}</span>
      </div>

      <button type="button" className="btn btn-primary mt-3 w-full py-3" onClick={submit} disabled={saving || lines.length === 0}>
        {saving ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
        {tr("sales.confirm")}
      </button>
      <p className="mt-1.5 text-center text-[10px] text-muted">{tr("purchases.avgCostNote")}</p>
    </div>
  );
}
