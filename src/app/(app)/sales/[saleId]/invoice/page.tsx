import { notFound, redirect } from "next/navigation";
import { getShopContext } from "@/lib/shop";
import { SalesInvoiceEditor, type InvoiceLine } from "@/components/SalesInvoiceEditor";

export const dynamic = "force-dynamic";

export default async function SaleInvoicePage({ params }: { params: Promise<{ saleId: string }> }) {
  const ctx = await getShopContext();
  if (!ctx) redirect("/");
  const { saleId } = await params;

  const { data: sale, error } = await ctx.supabase
    .from("sales")
    .select("id,total_paise,payment_method,note,created_at,customer_id,customers(name)")
    .eq("shop_id", ctx.shopId)
    .eq("id", saleId)
    .maybeSingle();
  if (error || !sale) notFound();

  const { data: rows } = await ctx.supabase
    .from("sale_items")
    .select("id,name_snapshot,qty,unit_price_paise,line_total_paise,unit")
    .eq("sale_id", saleId)
    .order("id");

  const rawNote = sale.note ?? "";
  const noteCustomer = rawNote.match(/(?:^| · )Customer:\s*([^·]+)/i)?.[1]?.trim() ?? "";
  const note = rawNote.replace(/(?:^| · )Customer:\s*[^·]+/i, "").replace(/^ · | · $/g, "").trim();
  const items: InvoiceLine[] = (rows ?? []).map((row) => ({
    id: row.id,
    name: row.name_snapshot,
    qty: Number(row.qty),
    unit: row.unit ?? "pcs",
    unitPricePaise: Number(row.unit_price_paise),
    lineTotalPaise: Number(row.line_total_paise),
  }));

  return <SalesInvoiceEditor
    shopName={ctx.shop.name}
    invoiceId={sale.id}
    customerName={(sale.customers as unknown as { name?: string } | null)?.name ?? noteCustomer}
    note={note}
    paymentMethod={sale.payment_method ?? "cash"}
    createdAt={sale.created_at}
    items={items}
  />;
}
