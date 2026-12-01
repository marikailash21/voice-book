import Link from "next/link";
import { Download } from "lucide-react";
import { getShopContext } from "@/lib/shop";
import { t } from "@/lib/i18n";
import { formatMoney } from "@/lib/money";
import type { Product } from "@/lib/types";
import { PageHeader } from "@/components/ui";
import { ProductsClient } from "@/components/ProductsClient";

export const dynamic = "force-dynamic";

// The 10 prototype inventory products (read-only catalogue)
const PROTOTYPE_PRODUCT_NAMES = [
  "Bananas",
  "Biscuits",
  "Black Pepper",
  "Butter",
  "Wheat Flour (Atta)",
  "Coconut Oil",
  "Coffee Powder",
  "Cooking Oil (Sunflower)",
  "Curd",
  "Eggs",
];

export default async function ProductsPage() {
  const ctx = await getShopContext();
  if (!ctx) return null;
  const { lang, supabase, shopId } = ctx;

  const { data } = await supabase
    .from("products")
    .select("*")
    .eq("shop_id", shopId)
    .eq("is_active", true)
    .order("name", { ascending: true })
    .limit(500);

  const allProducts = (data ?? []) as Product[];

  // Filter to only the 10 prototype products
  const products = allProducts.filter((p) =>
    PROTOTYPE_PRODUCT_NAMES.includes(p.name)
  );

  const value = products.reduce((s, p) => s + Number(p.stock_qty) * Number(p.cost_paise), 0);
  const low = products.filter((p) => Number(p.stock_qty) <= Number(p.low_stock_qty)).length;

  return (
    <div>
      <PageHeader
        title={t(lang, "products.title")}
        subtitle={`${products.length} ${t(lang, "products.count")} · ${t(lang, "products.value")} ${formatMoney(value, { compact: true })} · ${low} ${t(lang, "products.lowStock")}`}
      />
      <ProductsClient products={products} lang={lang} readOnly={true} />
    </div>
  );
}
