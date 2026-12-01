"use client";

import { useEffect, useMemo, useState } from "react";
import { formatMoney, formatQty, formatUnitRate } from "@/lib/money";
import { Check, Download, Pencil, Plus, Trash2 } from "lucide-react";

export type InvoiceLine = {
  id: string;
  name: string;
  qty: number;
  unit: string;
  unitPricePaise: number;
  lineTotalPaise: number;
};

type Props = {
  shopName: string;
  invoiceId: string;
  customerName: string;
  note: string;
  paymentMethod: string;
  createdAt: string;
  items: InvoiceLine[];
};

type EditableInvoice = { customerName: string; items: InvoiceLine[] };

export function SalesInvoiceEditor(props: Props) {
  const key = `vb_invoice_edit_${props.invoiceId}`;
  const [editing, setEditing] = useState(false);
  const [customerName, setCustomerName] = useState(props.customerName);
  const [items, setItems] = useState(props.items);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(key);
      if (saved) {
        const parsed = JSON.parse(saved) as EditableInvoice;
        if (typeof parsed.customerName === "string" && Array.isArray(parsed.items)) {
          setCustomerName(parsed.customerName);
          setItems(parsed.items);
        }
      }
    } catch { /* Ignore malformed local invoice edits. */ }
    setReady(true);
  }, [key]);

  useEffect(() => {
    if (!ready) return;
    try { localStorage.setItem(key, JSON.stringify({ customerName, items } satisfies EditableInvoice)); }
    catch { /* Invoice remains editable for this page session if storage is unavailable. */ }
  }, [customerName, items, key, ready]);

  const total = useMemo(() => items.reduce((sum, item) => sum + item.lineTotalPaise, 0), [items]);

  function updateItem(index: number, changes: Partial<InvoiceLine>) {
    setItems((current) => current.map((item, i) => {
      if (i !== index) return item;
      const updated = { ...item, ...changes };
      if (changes.qty !== undefined) updated.lineTotalPaise = Math.round(updated.qty * updated.unitPricePaise);
      return updated;
    }));
  }

  return (
    <main className="mx-auto max-w-2xl p-4 sm:p-8">
      <article className="printable-invoice card p-6 sm:p-8">
        <header className="flex items-start justify-between gap-4 border-b border-rule pb-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-muted">Sales invoice</p>
            <h1 className="mt-1 text-2xl font-bold text-forest">{props.shopName}</h1>
            <p className="mt-1 break-all text-xs text-muted">Invoice #{props.invoiceId}</p>
          </div>
          <div className="text-right text-xs text-muted">
            <p>{new Date(props.createdAt).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium" })}</p>
            <p>{new Date(props.createdAt).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" })}</p>
            <p className="mt-1 font-semibold uppercase">Paid · {props.paymentMethod}</p>
          </div>
        </header>

        <section className="py-4">
          <label className="text-[10px] font-semibold uppercase tracking-wider text-muted">Customer</label>
          {editing ? (
            <input className="input mt-1 w-full" value={customerName} onChange={(event) => setCustomerName(event.target.value)} placeholder="Walk-in customer" />
          ) : (
            <p className="mt-1 text-sm font-medium text-charcoal">{customerName || "Walk-in customer"}</p>
          )}
        </section>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead><tr className="border-y border-rule text-left text-[11px] uppercase tracking-wide text-muted">
              <th className="py-2 pr-2">Product</th><th className="py-2 px-2 text-right">Qty</th><th className="py-2 px-2 text-right">Rate</th><th className="py-2 pl-2 text-right">Amount</th>{editing && <th className="no-print w-8" />}
            </tr></thead>
            <tbody>
              {items.map((item, index) => <tr key={item.id} className="border-b border-rule">
                <td className="py-3 pr-2">
                  {editing ? <input className="input min-w-36" aria-label="Invoice product name" value={item.name} onChange={(event) => updateItem(index, { name: event.target.value })} /> : <span className="font-medium">{item.name}</span>}
                </td>
                <td className="py-3 px-2 text-right">
                  {editing ? <input className="input w-20 text-right" aria-label="Invoice quantity" type="number" min="0.001" step="0.001" value={item.qty} onChange={(event) => { const qty = event.currentTarget.valueAsNumber; if (Number.isFinite(qty) && qty > 0) updateItem(index, { qty }); }} /> : `${formatQty(item.qty)} ${item.unit}`}
                </td>
                <td className="py-3 px-2 text-right text-muted">{formatUnitRate(item.unitPricePaise, item.unit)}</td>
                <td className="py-3 pl-2 text-right font-medium">{formatMoney(item.lineTotalPaise)}</td>
                {editing && <td className="no-print pl-1"><button className="rounded p-1 text-danger" title="Remove bill line" aria-label="Remove bill line" onClick={() => setItems((current) => current.filter((_, i) => i !== index))}><Trash2 size={15} /></button></td>}
              </tr>)}
            </tbody>
          </table>
        </div>

        {editing && <button type="button" className="no-print btn btn-ghost mt-3 text-xs" onClick={() => setItems((current) => [...current, { id: crypto.randomUUID(), name: "New item", qty: 1, unit: "pcs", unitPricePaise: 0, lineTotalPaise: 0 }])}><Plus size={14} /> Add bill line</button>}

        <div className="mt-5 flex justify-between border-t-2 border-forest pt-3 text-lg font-bold text-forest"><span>Grand total</span><span>{formatMoney(total)}</span></div>
        {props.note && <p className="mt-3 text-xs text-muted">Note: {props.note}</p>}
        <p className="mt-6 text-center text-[10px] text-muted">Thank you for shopping with us.</p>
      </article>

      <div className="no-print mt-4 flex flex-wrap justify-end gap-2">
        <button type="button" className="btn btn-ghost" onClick={() => setEditing((value) => !value)}>{editing ? <Check size={15} /> : <Pencil size={15} />}{editing ? "Done editing" : "Edit bill"}</button>
        <button type="button" className="btn btn-primary" onClick={() => window.print()}><Download size={15} /> Download / print PDF</button>
      </div>
      <p className="no-print mt-2 text-right text-[11px] text-muted">Bill edits are saved in this browser for printing. The original sale and inventory history remain unchanged.</p>
    </main>
  );
}
