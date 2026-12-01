"use client";

import { useMemo, useState, useTransition, useEffect } from "react";import { useRouter } from "next/navigation";
import { Loader2, Plus, Search, Minus, Pencil, Trash2, X, ChevronDown, Package, Layers, Sparkles } from "lucide-react";
import { saveProduct, deleteProduct, adjustStock, saveProductPackageVariants, listProductPackageVariants } from "@/app/actions";
import { formatMoney, formatQty, formatUnitRate, toPaise, fromPaise } from "@/lib/money";
import { t, type Key, type Lang } from "@/lib/i18n";
import type { Product, ProductPackageVariant } from "@/lib/types";
import { convertUnit, getUnitInfo } from "@/lib/ai/units";
import { getProductPricing, calculateProductLinePrice, roundQty, type ProductMeasurement } from "@/lib/ai/inventory";
import { Empty } from "@/components/ui";
import { AIProductSetup } from "@/components/AIProductSetup";

type PackageVariantDraft = {
  id?: string;
  packageName: string;
  contentQty: string;
  contentUnit: string;
  price: string;
  /** Available packet count for this variant. */
  stock: string;
  /** Unit in which variant stock is tracked (e.g. "packet", "box", "piece"). */
  stockUnit?: string;
  /** Low-stock alert threshold in packets. */
  lowStockThreshold: string;
};

type Draft = {
  id?: string;
  name?: string;
  name_ta?: string;
  category?: string;
  // Section 1: Base Price
  price?: string;
  basePrice?: string;
  // Selling unit — any label (packet, bag, bottle, box, tray, dozen, kg, litre, pcs, …)
  priceUnit?: string;
  // Section 2: Stock Quantity
  stock?: string;
  stockUnit?: "g" | "kg" | "ml" | "litre" | "pcs" | "dozen" | "packet" | "bottle" | "box" | "bag" | "sachet" | "cover" | "tin" | "jar";
  // Section 3: Types of Selling
  sellingMode?: "loose" | "packaged" | "both";
  // Package variants (managed inline)
  packageVariants?: PackageVariantDraft[];
};

const emptyDraft: Draft = {
  name: "",
  name_ta: "",
  category: "",
  price: "",
  basePrice: "",
  priceUnit: "kg",
  stock: "0",
  stockUnit: "kg",
  sellingMode: "loose",
  packageVariants: [],
};

const PRICE_UNIT_LABELS: Record<string, string> = {
  g: "Per gram (g)",
  kg: "Per kilogram (kg)",
  ml: "Per millilitre (ml)",
  litre: "Per litre (L)",
  pcs: "Per piece (pc)",
  dozen: "Per dozen",
  packet: "Per packet",
  bag: "Per bag",
  bottle: "Per bottle",
  box: "Per box",
  tray: "Per tray",
  tin: "Per tin",
  jar: "Per jar",
};

const STOCK_UNIT_LABELS: Record<string, string> = {
  g: "Gram (g)",
  kg: "Kilogram (kg)",
  ml: "Millilitre (ml)",
  litre: "Litre (L)",
  pcs: "Piece (pc)",
  dozen: "Dozen",
  packet: "Packet",
  bottle: "Bottle",
  box: "Box",
  bag: "Bag",
  sachet: "Sachet",
  cover: "Cover",
  tin: "Tin",
  jar: "Jar",
};

const STOCK_UNIT_OPTIONS = [
  { value: "g", label: "Gram (g)" },
  { value: "kg", label: "Kilogram (kg)" },
  { value: "ml", label: "Millilitre (ml)" },
  { value: "litre", label: "Litre (L)" },
  { value: "pcs", label: "Piece (pc)" },
  { value: "dozen", label: "Dozen" },
  { value: "packet", label: "Packet" },
  { value: "bottle", label: "Bottle" },
  { value: "box", label: "Box" },
  { value: "bag", label: "Bag" },
  { value: "sachet", label: "Sachet" },
  { value: "cover", label: "Cover" },
  { value: "tin", label: "Tin" },
  { value: "jar", label: "Jar" },
];

const PRICE_UNIT_OPTIONS = [
  { value: "g", label: "Per gram (g)" },
  { value: "ml", label: "Per millilitre (ml)" },
  { value: "pcs", label: "Per piece (pc)" },
  { value: "packet", label: "Per packet" },
  { value: "bag", label: "Per bag" },
  { value: "bottle", label: "Per bottle" },
  { value: "box", label: "Per box" },
  { value: "tray", label: "Per tray" },
  { value: "dozen", label: "Per dozen" },
  { value: "tin", label: "Per tin" },
  { value: "jar", label: "Per jar" },
];

const SELLING_MODE_OPTIONS = [
  { value: "loose", label: "Loose", description: "Sell any quantity by weight/volume/pieces" },
  { value: "packaged", label: "Packets", description: "Sell only in predefined packages" },
  { value: "both", label: "Both", description: "Allow loose and packaged sales" },
];

export function ProductsClient({ products, lang, readOnly = false }: { products: Product[]; lang: Lang; readOnly?: boolean }) {
  const tr = (key: Key) => t(lang, key);
  const router = useRouter();
  const [pending, start] = useTransition();
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adjusting, setAdjusting] = useState<Product | null>(null);
  const [delta, setDelta] = useState("1");
  const [variantsLoading, setVariantsLoading] = useState(false);
  const [savedVariants, setSavedVariants] = useState<ProductPackageVariant[]>([]);
  const [aiSetupOpen, setAiSetupOpen] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.name_ta ?? "").includes(query.trim()) ||
        (p.category ?? "").toLowerCase().includes(q),
    );
  }, [products, query]);

  const openNew = () => {
    setError(null);
    setSavedVariants([]);
    setDraft({ ...emptyDraft });
  };

  const loadVariants = async (productId: string): Promise<ProductPackageVariant[]> => {
    setVariantsLoading(true);
    const res = await listProductPackageVariants({ product_id: productId });
    let variants: ProductPackageVariant[] = [];
    if (res.ok && res.id) {
      try {
        variants = JSON.parse(res.id) as ProductPackageVariant[];
        setSavedVariants(variants.filter(v => v.is_active));
      } catch {
        setSavedVariants([]);
      }
    }
    setVariantsLoading(false);
    return variants;
  };

  const openEdit = async (p: Product) => {
    setError(null);
    const saved = await loadVariants(p.id);
    // Derive base price per base unit if base_price_paise is not set
    let basePrice = "";
    let priceUnit: Draft["priceUnit"] = "kg";
    if (p.base_price_paise !== null && p.base_price_paise !== undefined) {
      // base_price_paise now stores RUPEES per base unit (numeric), not integer paise
      basePrice = String(Number(p.base_price_paise).toFixed(3).replace(/\.?0+$/, ""));
      priceUnit = p.base_unit || "kg";
    } else if (p.price_paise > 0 && p.base_unit) {
      const pricing = getProductPricing(p as any);
      if (pricing) {
        basePrice = String(fromPaise(pricing.pricePerBaseUnitPaise));
      }
      priceUnit = p.base_unit || "kg";
    }

    setDraft({
      id: p.id,
      name: p.name,
      name_ta: p.name_ta ?? "",
      category: p.category ?? "",
      price: String(fromPaise(p.price_paise)),
      basePrice,
      priceUnit,
      stock: String(p.stock_qty),
      stockUnit: (p.stock_unit || p.unit) as Draft["stockUnit"],
      sellingMode: (p.selling_mode || "loose") as Draft["sellingMode"],
      packageVariants: saved.filter(v => v.is_active).map(mapSavedVariantToDraft),
    });
  };

  const mapSavedVariantToDraft = (v: ProductPackageVariant): PackageVariantDraft => ({
    id: v.id,
    packageName: v.package_name,
    contentQty: String(v.content_qty),
    contentUnit: v.content_unit,
    price: String(fromPaise(v.price_paise)),
    stock: String(v.stock_qty ?? 0),
    stockUnit: v.stock_unit ?? "packet",
    lowStockThreshold: String(v.low_stock_threshold ?? 5),
  });

  const handleVariantChange = (index: number, field: keyof PackageVariantDraft, value: string) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const variants = [...(prev.packageVariants || [])];
      variants[index] = { ...variants[index], [field]: value };
      return { ...prev, packageVariants: variants };
    });
  };

  const addVariant = () => {
    setDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        packageVariants: [
          ...(prev.packageVariants || []),
          { packageName: "", contentQty: "", contentUnit: "g", price: "", stock: "0", stockUnit: "packet", lowStockThreshold: "5" },
        ],
      };
    });
  };

  const removeVariant = (variantId?: string, variantIndex?: number) => {
    setDraft((prev) => {
      if (!prev) return prev;
      if (variantId !== undefined) {
        return {
          ...prev,
          packageVariants: (prev.packageVariants || []).filter((v) => v.id !== variantId),
        };
      }
      if (variantIndex !== undefined) {
        return {
          ...prev,
          packageVariants: (prev.packageVariants || []).filter((_, i) => i !== variantIndex),
        };
      }
      return prev;
    });
  };

  const submit = async () => {
    if (!draft || !draft.name?.trim()) return;
    setError(null);

    const hasPrice = draft.price?.trim() !== "";
    const hasStock = draft.stock?.trim() !== "";

    if (!hasPrice) {
      setError(tr("products.priceRequired"));
      return;
    }
    if (!hasStock) {
      setError(tr("products.stockRequired"));
      return;
    }

    // Validate package variants if selling mode requires them
    if (draft.sellingMode === "packaged" || draft.sellingMode === "both") {
      if ((draft.packageVariants?.length ?? 0) === 0) {
        setError(tr("products.variantRequired"));
        return;
      }
      for (const v of draft.packageVariants || []) {
        if (!v.contentQty.trim() || !v.contentUnit.trim() || !v.price.trim()) {
          setError(tr("products.variantIncomplete"));
          return;
        }
        const contentQtyValue = Number(v.contentQty);
        // Sealed package quantities must be whole numbers (e.g. 100 g, 200 ml).
        // Fractional sealed quantities (e.g. 100.5 g) don't correspond to a
        // discrete sealed unit.
        if (
          !Number.isFinite(contentQtyValue) ||
          contentQtyValue <= 0 ||
          !Number.isInteger(contentQtyValue)
        ) {
          setError(tr("products.variantInvalidQty"));
          return;
        }
        if (!Number.isFinite(Number(v.price)) || Number(v.price) <= 0) {
          setError(tr("products.variantInvalidPrice"));
          return;
        }
      }
    }

    start(async () => {
      // Step 1: Save product
      const priceValue = toPaise(draft.price ?? "");
      // base_price_paise now stores RUPEES per base unit (numeric), not integer paise
      const basePriceValue = Number(draft.basePrice ?? "");
      const res = await saveProduct({
        id: draft.id,
        name: draft.name ?? "",
        name_ta: draft.name_ta ?? "",
        category: draft.category ?? "",
        unit: draft.priceUnit ?? "pcs", // selling unit from draft
        price_paise: priceValue,
        cost_paise: 0, // cost is not in new UI
        stock_qty: Number(draft.stock) || 0,
        low_stock_qty: 5,
        expiry_date: null,
        content_qty: null, // not used in new UI
        content_unit: null, // not used in new UI
        stock_unit: draft.stockUnit,
        measurement_type: getMeasurementType(draft.priceUnit ?? "pcs"),
        base_unit: getBaseUnit(draft.priceUnit ?? "pcs"),
        base_price_paise: basePriceValue > 0 ? basePriceValue : null,
        selling_mode: draft.sellingMode,
      });

      if (!res.ok) {
        setError(tr(res.error as Key));
        return;
      }

      // Get product ID for variants
      let productId = draft.id;
      if (!productId && res.id) {
        productId = res.id;
      }

      // Step 2: Save package variants
      if (productId && (draft.sellingMode === "packaged" || draft.sellingMode === "both")) {
        const variantsToSave = (draft.packageVariants ?? [])
          .filter(v => v.contentQty.trim() && v.contentUnit.trim() && v.price.trim())
          .map(v => {
            const contentQty = Number(v.contentQty);
            const contentUnit = v.contentUnit;
            const sellingUnit = v.stockUnit || "packet";
            // Generate a clear default variant name: "1 kg bag", "500 ml bottle", "6-piece tray"
            const defaultName = generateVariantName(contentQty, contentUnit, sellingUnit);
            return {
              product_id: productId!,
              package_name: v.packageName.trim() || defaultName,
              content_qty: contentQty,
              content_unit: contentUnit,
              price_paise: toPaise(v.price),
              stock_qty: Number(v.stock) || 0,
              stock_unit: sellingUnit,
              low_stock_threshold: Number(v.lowStockThreshold) || 5,
              is_active: true,
            };
          });

        if (variantsToSave.length > 0) {
          const variantRes = await saveProductPackageVariants(variantsToSave);
          if (!variantRes.ok) {
            setError(tr(variantRes.error as Key));
            return;
          }
        }
      }

      setDraft(null);
      router.refresh();
    });
  };

  const remove = (p: Product) => {
    if (!window.confirm(tr("products.deleteConfirm"))) return;
    start(async () => {
      const res = await deleteProduct(p.id);
      if (res.ok) router.refresh();
    });
  };

  const applyAdjust = () => {
    if (!adjusting) return;
    const value = Number(delta);
    if (!Number.isFinite(value) || value === 0) return;
    start(async () => {
      const res = await adjustStock({ product_id: adjusting.id, delta: value });
      if (res.ok) {
        setAdjusting(null);
        setDelta("1");
        router.refresh();
      }
    });
  };

  // Helper to get derived price display
  const getDerivedPrice = (price: string, unit: string): string => {
    const p = Number(price);
    if (!Number.isFinite(p) || p <= 0) return "";
    if (unit === "g") return `≈ ₹${(p * 1000).toFixed(2)}/kg`;
    if (unit === "ml") return `≈ ₹${(p * 1000).toFixed(2)}/L`;
    if (unit === "pcs") return `≈ ₹${(p * 12).toFixed(2)}/dozen`;
    return "";
  }

  // Helper to get stock display
  const getStockDisplay = (stock: string, unit: string): string => {
    const s = Number(stock);
    if (!Number.isFinite(s) || s <= 0) return "";
    return `${formatQty(s)} ${STOCK_UNIT_LABELS[unit] || unit}`;
  };

  // Computed: total package stock grouped by unit (never combine incompatible units)
  const totalPacketsByUnit = (() => {
    const variants = draft?.packageVariants ?? [];
    const byUnit: Record<string, number> = {};
    for (const v of variants) {
      const stock = Number(v.stock) || 0;
      const unit = v.stockUnit || "packet";
      byUnit[unit] = (byUnit[unit] || 0) + stock;
    }
    return byUnit;
  })();

  // Computed: total physical packaged content grouped by measurement type
  // content_qty per variant × stock_qty, converted to common base unit within each dimension
  const totalPhysicalContentByType = (() => {
    const variants = draft?.packageVariants ?? [];
    const byType: Record<string, { qty: number; unit: string; label: string }> = {};
    for (const v of variants) {
      const packets = Number(v.stock) || 0;
      const contentQty = Number(v.contentQty) || 0;
      const contentUnit = v.contentUnit;
      if (packets <= 0 || contentQty <= 0 || !contentUnit) continue;
      const info = getUnitInfo(contentUnit);
      if (!info) continue;
      const baseQty = packets * contentQty; // total in contentUnit
      const converted = convertUnit(baseQty, contentUnit, info.base);
      if (converted === null) continue;
      const type = info.base; // g, ml, or pcs
      if (!byType[type]) {
        byType[type] = { qty: 0, unit: info.base, label: info.base === "g" ? "Mass" : info.base === "ml" ? "Volume" : "Count" };
      }
      byType[type].qty += converted;
    }
    return byType;
  })();

  // Helper: get a variant's price (used by calculator)
  const getVariantPrice = (variantId: string | null): number | null => {
    if (!variantId) return null;
    const v = (draft?.packageVariants ?? []).find(
      (variant) => variant.id === variantId,
    );
    if (!v) return null;
    const p = Number(v.price);
    return Number.isFinite(p) && p > 0 ? p : null;
  };

  // Helper: get content unit options based on product's measurement type (priceUnit)
  const getContentUnitOptions = (): Array<{ value: string; label: string }> => {
    const priceUnit = draft?.priceUnit ?? "g";
    if (priceUnit === "g") {
      return [
        { value: "g", label: "Gram (g)" },
        { value: "kg", label: "Kilogram (kg)" },
      ];
    }
    if (priceUnit === "ml") {
      return [
        { value: "ml", label: "Millilitre (ml)" },
        { value: "litre", label: "Litre (L)" },
      ];
    }
    // pcs or packet → count
    return [
      { value: "pcs", label: "Piece (pc)" },
      { value: "dozen", label: "Dozen" },
    ];
  };

  // Helper: map the edit Draft to ProductMeasurement format for the pricing engine.
  // The Draft uses camelCase fields (basePrice, priceUnit) while ProductMeasurement
  // uses snake_case (base_price_paise, base_unit).
  const draftToProductMeasurement = (): ProductMeasurement | null => {
    if (!draft) return null;
    // base_price_paise now stores RUPEES per base unit (numeric)
    const basePriceRupees = Number(draft.basePrice ?? "");
    if (!Number.isFinite(basePriceRupees) || basePriceRupees <= 0) return null;
    const sellingPricePaise = toPaise(draft.price ?? "");
    return {
      unit: draft.priceUnit ?? "pcs",
      stock_qty: Number(draft.stock) || 0,
      price_paise: sellingPricePaise > 0 ? sellingPricePaise : 0,
      base_price_paise: basePriceRupees,
      content_qty: null,
      content_unit: null,
      stock_unit: draft.stockUnit,
      measurement_type: getMeasurementType(draft.priceUnit ?? "pcs"),
      base_unit: getBaseUnit(draft.priceUnit ?? "pcs"),
      selling_mode: draft.sellingMode,
    };
  };

  // Helper: infer measurement type from selling unit
  function getMeasurementType(unit: string): "mass" | "volume" | "count" {
    const u = unit.toLowerCase();
    if (["kg", "g"].includes(u)) return "mass";
    if (["litre", "ml"].includes(u)) return "volume";
    return "count";
  }

  // Helper: infer base unit from selling unit
  function getBaseUnit(unit: string): "g" | "ml" | "pcs" | "packet" {
    const u = unit.toLowerCase();
    if (["kg", "g"].includes(u)) return "g";
    if (["litre", "ml"].includes(u)) return "ml";
    return "pcs";
  }

  // Generate a clear default variant name from content and selling unit.
  // Examples: "1 kg bag", "500 ml bottle", "6-piece tray", "12-piece box"
  function generateVariantName(contentQty: number, contentUnit: string, sellingUnit: string): string {
    const qtyStr = formatQty(contentQty);
    const unitLabel = STOCK_UNIT_LABELS[sellingUnit.toLowerCase()] || sellingUnit;
    const singular = sellingUnit.replace(/s$/, "");
    return `${qtyStr} ${contentUnit} ${singular}`;
  }

  // Calculator state
  const [calcQty, setCalcQty] = useState("");
  const [calcUnit, setCalcUnit] = useState<"g" | "kg" | "ml" | "litre" | "pcs" | "dozen" | "packet">("g");
  const [calcMethod, setCalcMethod] = useState<"loose" | "package">("loose");
  const [calcVariant, setCalcVariant] = useState<PackageVariantDraft | null>(null);

  const calcTotal = useMemo(() => {
    if (!draft) return null;
    const qty = Number(calcQty);
    if (!Number.isFinite(qty) || qty <= 0) return null;
    const product = draftToProductMeasurement();
    if (!product) return null;
    const pricing = getProductPricing(product);
    if (!pricing) return null;
    if (calcMethod === "loose") {
      const result = calculateProductLinePrice(product, qty, calcUnit);
      return result ? result.lineTotalPaise : null;
    }
    // Package variant
    if (!calcVariant?.id) return null;
    const price = getVariantPrice(calcVariant.id);
    if (price === null) return null;
    // Convert qty (in packets) to number of packets
    const packets = qty;
    return Math.round(packets * price);
  }, [draft, calcQty, calcUnit, calcMethod, calcVariant]);

  // Compatible units for the calculator based on product measurement type
  const calcUnitOptions = useMemo(() => {
    if (!draft) return [];
    const product = draftToProductMeasurement();
    const pricing = product ? getProductPricing(product) : null;
    if (!pricing) return [];
    const baseUnit = pricing.baseUnit;
    const allUnits: Array<{ value: string; label: string }> = [];
    const unitGroups: Record<string, Array<{ value: string; label: string }>> = {
      g: [
        { value: "g", label: "Gram (g)" },
        { value: "kg", label: "Kilogram (kg)" },
      ],
      ml: [
        { value: "ml", label: "Millilitre (ml)" },
        { value: "litre", label: "Litre (L)" },
      ],
      pcs: [
        { value: "pcs", label: "Piece (pc)" },
        { value: "dozen", label: "Dozen" },
      ],
    };
    if (baseUnit && unitGroups[baseUnit]) {
      allUnits.push(...unitGroups[baseUnit]);
    }
    return allUnits;
  }, [draft]);

  // Reset calculator unit when the draft's measurement type changes
  useEffect(() => {
    if (calcUnitOptions.length > 0 && !calcUnitOptions.some((o) => o.value === calcUnit)) {
      setCalcUnit(calcUnitOptions[0].value as "g" | "kg" | "ml" | "litre" | "pcs" | "dozen" | "packet");
    }
  }, [calcUnitOptions, calcUnit]);

  // Package variants available for calculator
  const calculatorVariants = useMemo(() => {
    return (draft?.packageVariants ?? []).filter(
      (v) => Number(v.contentQty) > 0 && Number(v.price) > 0,
    );
  }, [draft?.packageVariants]);

  // Automatic price summary entries
  const priceSummary = useMemo(() => {
    if (!draft) return [];
    const product = draftToProductMeasurement();
    const pricing = product ? getProductPricing(product) : null;
    const entries: Array<{ label: string; value: string }> = [];
    if (pricing && Number.isFinite(pricing.pricePerBaseUnitPaise)) {
      entries.push({
        label: `Per ${pricing.baseUnit}`,
        value: `₹${(pricing.pricePerBaseUnitPaise / 100).toFixed(2)}`,
      });
      // Derived prices
      if (pricing.baseUnit === "g") {
        entries.push({
          label: "Per kilogram",
          value: `₹${((pricing.pricePerBaseUnitPaise * 1000) / 100).toFixed(2)}/kg`,
        });
      }
      if (pricing.baseUnit === "ml") {
        entries.push({
          label: "Per litre",
          value: `₹${((pricing.pricePerBaseUnitPaise * 1000) / 100).toFixed(2)}/litre`,
        });
      }
      if (pricing.baseUnit === "pcs") {
        entries.push({
          label: "Per dozen",
          value: `₹${((pricing.pricePerBaseUnitPaise * 12) / 100).toFixed(2)}/dozen`,
        });
      }
    }
    // Package variant prices
    (draft.packageVariants ?? []).forEach((v) => {
      const price = Number(v.price);
      if (Number.isFinite(price) && price > 0) {
        entries.push({
          label: `${v.packageName || `${v.contentQty} ${v.contentUnit}`} packet`,
          value: `₹${(price / 100).toFixed(2)}`,
        });
      }
    });
    return entries;
  }, [draft]);

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[180px] flex-1">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={tr("products.searchHint")}
            className="input pl-9"
            aria-label={tr("products.searchHint")}
          />
        </div>
        {!readOnly && (
          <button type="button" className="btn btn-primary" onClick={openNew}>
            <Plus size={16} aria-hidden /> {tr("products.new")}
          </button>
        )}
        {!readOnly && (
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => setAiSetupOpen(true)}
          >
            <Sparkles size={14} className="text-amber-500" aria-hidden />
            {tr("products.aiAssistedSetup")}
          </button>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="card">
          <Empty title={tr("common.empty")} />
        </div>
      ) : (
        <div className="card overflow-hidden">
          <div className="hidden grid-cols-[1.6fr_0.8fr_0.8fr_0.9fr_auto] gap-3 border-b border-rule px-4 py-2 text-[10px] font-semibold uppercase tracking-wider text-muted sm:grid">
            <span>{tr("common.name")}</span>
            <span>{tr("common.stock")}</span>
            <span className="text-right">{tr("common.price")}</span>
            <span className="text-right">{tr("products.margin")}</span>
            <span />
          </div>
          <ul className="divide-y divide-rule">
            {filtered.map((p) => {
              const stock = Number(p.stock_qty);
              const low = stock <= Number(p.low_stock_qty);
              const out = stock <= 0;
              const margin =
                p.price_paise > 0 ? Math.round(((p.price_paise - p.cost_paise) / p.price_paise) * 100) : 0;

              return (
                <li
                  key={p.id}
                  className="grid grid-cols-1 items-center gap-2 px-4 py-3 sm:grid-cols-[1.6fr_0.8fr_0.8fr_0.9fr_auto] sm:gap-3"
                >
                  <div className="min-w-0">
                    <div className="truncate text-[13.5px] font-medium text-charcoal">
                      {lang === "ta" ? p.name_ta || p.name : p.name}
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] text-muted">
                      <span className="truncate">{lang === "ta" ? p.name : p.name_ta || ""}</span>
                      {p.category && <span className="chip !py-0 !text-[9px]">{p.category}</span>}
                      {p.base_price_paise && p.base_unit && (
                        <span className="chip chip-ok !py-0 !text-[9px]">
                          {formatUnitRate(Number(p.base_price_paise) * 100, p.base_unit)}
                        </span>
                      )}
                      {p.selling_mode === "packaged" && <span className="chip !py-0 !text-[9px]">{tr("products.sellingModePackaged")}</span>}
                      {p.selling_mode === "both" && <span className="chip !py-0 !text-[9px]">{tr("products.sellingModeBoth")}</span>}
                      {p.expiry_date && <span className="chip chip-warn !py-0 !text-[9px]">{p.expiry_date}</span>}
                      {p.needs_measurement && p.selling_mode !== "packaged" && p.selling_mode !== "both" && (
                        <span className="chip chip-danger !py-0 !text-[9px]">
                          {tr("products.needsMeasurement")}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {!readOnly ? (
                      <>
                        <button
                          type="button"
                          className="flex h-6 w-6 items-center justify-center rounded border border-rule text-muted hover:bg-ivory disabled:opacity-40"
                          onClick={() =>
                            start(async () => {
                              const res = await adjustStock({ product_id: p.id, delta: -1 });
                              if (res.ok) router.refresh();
                            })
                          }
                          disabled={pending || out}
                          aria-label={tr("products.reduceStock")}
                        >
                          <Minus size={12} aria-hidden />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAdjusting(p);
                            setDelta("1");
                          }}
                          className={`chip ${out ? "chip-danger" : low ? "chip-warn" : "chip-ok"}`}
                          title={tr("products.stockAdj")}
                        >
                          {getStockDisplay(String(p.stock_qty), p.stock_unit || p.unit)}
                        </button>
                        <button
                          type="button"
                          className="flex h-6 w-6 items-center justify-center rounded border border-rule text-muted hover:bg-ivory"
                          onClick={() =>
                            start(async () => {
                              const res = await adjustStock({ product_id: p.id, delta: 1 });
                              if (res.ok) router.refresh();
                            })
                          }
                          disabled={pending}
                          aria-label={tr("products.addStock")}
                        >
                          <Plus size={12} aria-hidden />
                        </button>
                      </>
                    ) : (
                      <span className="text-[12px] text-muted">
                        {getStockDisplay(String(p.stock_qty), p.stock_unit || p.unit)}
                      </span>
                    )}
                  </div>

                  <div className="money text-left text-[13px] font-semibold text-forest sm:text-right">
                    {formatMoney(p.price_paise)}
                  </div>
                  <div className="text-[12px] text-muted sm:text-right">{margin}%</div>

                  <div className="flex items-center justify-end gap-1">
                    {!readOnly && (
                      <>
                        <button
                          type="button"
                          className="btn btn-ghost !px-2 !py-1.5"
                          onClick={() => openEdit(p)}
                          aria-label={tr("common.edit")}
                        >
                          <Pencil size={13} aria-hidden />
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger !px-2 !py-1.5"
                          onClick={() => remove(p)}
                          aria-label={tr("common.delete")}
                        >
                          <Trash2 size={13} aria-hidden />
                        </button>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {draft && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-charcoal/40 p-0 sm:items-center sm:p-4">
          <div className="max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-card p-5 sm:rounded-2xl sm:max-w-3xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-forest">
                {draft.id
                  ? tr("products.editProductTitle").replace("{name}", draft.name ?? "")
                  : tr("products.newProductTitle")}
              </h2>
              <button type="button" className="btn btn-ghost !px-2 !py-1" onClick={() => setDraft(null)} aria-label={tr("common.close")}>
                <X size={16} aria-hidden />
              </button>
            </div>

            {error && (
              <div role="alert" className="mb-4 rounded-lg border border-danger/25 bg-[#fdf1f0] px-3 py-2 text-xs text-danger">
                {error}
              </div>
            )}

            <div className="space-y-6">
              {/* Section 1: Base Price */}
              <section className="rounded-lg border border-rule bg-ivory/50 p-4">
                <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-forest">
                  <span className="text-lg">1</span>
                  {tr("products.sectionBasePrice")}
                </h3>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="label" htmlFor="p-price">{tr("common.price")} (₹)</label>
                    <input
                      id="p-price"
                      className="input"
                      inputMode="decimal"
                      value={draft.price}
                      onChange={(e) => setDraft({ ...draft, price: e.target.value })}
                      placeholder="0.00"
                    />
                  </div>
                  <div>
                    <label className="label" htmlFor="p-priceunit">{tr("products.priceUnit")}</label>
                    <div className="flex gap-2">
                      <select
                        id="p-priceunit"
                        className="input flex-1 min-w-0"
                        value={PRICE_UNIT_OPTIONS.some((o) => o.value === draft.priceUnit) ? draft.priceUnit ?? "kg" : "custom"}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val === "custom") {
                            // User will type in the custom input below
                          } else {
                            setDraft({ ...draft, priceUnit: val });
                          }
                        }}
                      >
                        {PRICE_UNIT_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>{opt.label}</option>
                        ))}
                        <option value="custom">{tr("products.customUnit")}</option>
                      </select>
                      {draft.priceUnit && !PRICE_UNIT_OPTIONS.some((o) => o.value === draft.priceUnit) ? (
                        <input
                          className="input w-24 min-w-0"
                          value={draft.priceUnit}
                          onChange={(e) => setDraft({ ...draft, priceUnit: e.target.value })}
                          placeholder="unit"
                        />
                      ) : (
                        <input
                          className="input w-24 min-w-0 opacity-50"
                          value=""
                          onChange={(e) => setDraft({ ...draft, priceUnit: e.target.value })}
                          placeholder="custom unit"
                          disabled
                        />
                      )}
                    </div>
                    <p className="mt-1 text-[11px] text-muted">{tr("products.basePriceHint")}</p>
                  </div>
                </div>
                {draft.price?.trim() && (
                  <p className="mt-2 text-[11px] text-muted">
                    {(() => {
                      const price = draft.price ?? "";
                      const unit = draft.priceUnit ?? "g";
                      return getDerivedPrice(price, unit);
                    })()}
                  </p>
                )}
              </section>

              {/* Section 2: Stock Quantity */}
              <section className="rounded-lg border border-rule bg-ivory/50 p-4">
                <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-forest">
                  <span className="text-lg">2</span>
                  {tr("products.sectionStockQuantity")}
                </h3>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="label" htmlFor="p-stock">{tr("common.stock")}</label>
                    <input
                      id="p-stock"
                      className="input"
                      inputMode="decimal"
                      value={draft.stock}
                      onChange={(e) => setDraft({ ...draft, stock: e.target.value })}
                      placeholder="0"
                    />
                  </div>
                  <div>
                    <label className="label" htmlFor="p-stockunit">{tr("products.stockUnit")}</label>
                    <select
                      id="p-stockunit"
                      className="input"
                      value={draft.stockUnit ?? "kg"}
                      onChange={(e) => setDraft({ ...draft, stockUnit: e.target.value as Draft["stockUnit"] })}
                    >
                      {STOCK_UNIT_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                    <p className="mt-1 text-[11px] text-muted">{tr("products.stockUnitHint")}</p>
                  </div>
                </div>
                {draft.stock?.trim() && Number(draft.stock) > 0 && (
                  <p className="mt-2 text-[11px] text-muted">
                    {tr("products.availableStock")}: {getStockDisplay(draft.stock ?? "0", draft.stockUnit ?? "kg")}
                  </p>
                )}
              </section>

              {/* Section 3: Types of Selling */}
              <section className="rounded-lg border border-rule bg-ivory/50 p-4">
                <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-forest">
                  <span className="text-lg">3</span>
                  {tr("products.sectionSellingMode")}
                </h3>
                <p className="mb-3 text-[11px] text-muted">{tr("products.sellingModeHint")}</p>
                
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {SELLING_MODE_OPTIONS.map((mode) => {
                    const isActive = (draft.sellingMode ?? "loose") === mode.value;
                    return (
                    <button
                      key={mode.value}
                      type="button"
                      className={`relative flex flex-col items-center p-4 rounded-lg border-2 transition-colors ${
                        isActive
                          ? "border-forest bg-forest/5"
                          : "border-rule bg-card hover:border-forest/50"
                      }`}
                      onClick={() => setDraft({ ...draft, sellingMode: mode.value as Draft["sellingMode"], packageVariants: mode.value === "loose" ? [] : (draft.packageVariants ?? []) })}
                    >
                      <span className={`text-lg font-medium ${draft.sellingMode === mode.value ? "text-forest" : "text-charcoal"}`}>
                        {mode.label}
                      </span>
                      <p className="mt-1 text-[11px] text-muted text-center">{mode.description}</p>
                      {draft.sellingMode === mode.value && (
                        <span className="absolute -top-2 -right-2 h-5 w-5 rounded-full bg-forest text-white flex items-center justify-center text-[10px]">✓</span>
                      )}
                    </button>
                  )}
                  )}
                </div>

                {/* Package Variants (shown when Packets or Both selected) */}
                {(draft.sellingMode === "packaged" || draft.sellingMode === "both") && (
                  <div className="mt-6">
                    <div className="flex items-center justify-between mb-3">
                      <h4 className="text-sm font-semibold text-forest flex items-center gap-2">
                        <Package size={16} aria-hidden />
                        {tr("products.packageVariants")}
                      </h4>
                      <button
                        type="button"
                        className="btn btn-primary text-xs"
                        onClick={addVariant}
                        disabled={variantsLoading}
                      >
                        <Plus size={12} aria-hidden /> {tr("products.addPackageVariant")}
                      </button>
                    </div>
                    <p className="mb-3 text-[11px] text-muted">{tr("products.packageVariantsHint")}</p>

                    {variantsLoading ? (
                      <div className="flex items-center justify-center py-4">
                        <Loader2 size={20} className="animate-spin text-forest" aria-hidden />
                      </div>
                    ) : (draft.packageVariants ?? []).length === 0 ? (
                      <div className="rounded-lg border border-rule bg-ivory/50 p-6 text-center">
                        <Package size={32} className="mx-auto text-muted mb-2" aria-hidden />
                        <p className="text-sm text-muted">{tr("products.noVariants")}</p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {(draft.packageVariants ?? []).map((variant, index) => (
                          <div
                            key={variant.id || `variant-${index}`}
                            className="flex flex-col sm:flex-row gap-3 p-3 rounded-lg border border-rule bg-card flex-wrap sm:flex-nowrap"
                          >
                            <div className="flex-1 min-w-0 sm:flex-2">
                              <label className="label">{tr("products.packageName")} (optional)</label>
                              <input
                                className="input"
                                value={variant.packageName}
                                onChange={(e) => handleVariantChange(index, "packageName", e.target.value)}
                                placeholder={tr("products.packageNamePlaceholder")}
                              />
                            </div>
                            <div className="flex-1 min-w-0 sm:w-40">
                              <label className="label">{tr("products.packageContent")}</label>
                              <div className="flex gap-2">
                                <input
                                  className="input flex-1 min-w-0"
                                  inputMode="decimal"
                                  value={variant.contentQty}
                                  onChange={(e) => handleVariantChange(index, "contentQty", e.target.value)}
                                  placeholder="1"
                                />
                                <select
                                  className="input w-24 min-w-0"
                                  value={variant.contentUnit}
                                  onChange={(e) => handleVariantChange(index, "contentUnit", e.target.value)}
                                >
                                  {getContentUnitOptions().map((opt) => (
                                    <option key={opt.value} value={opt.value}>
                                      {opt.label}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>
                            <div className="flex-1 min-w-0 sm:w-40">
                              <label className="label">{tr("products.packagePrice")}</label>
                              <input
                                className="input"
                                inputMode="decimal"
                                value={variant.price}
                                onChange={(e) => handleVariantChange(index, "price", e.target.value)}
                                placeholder="0.00"
                              />
                            </div>
                            <div className="flex-1 min-w-0 sm:w-40">
                              <label className="label">{tr("products.packageStock")}</label>
                              <input
                                className="input"
                                inputMode="decimal"
                                value={variant.stock}
                                onChange={(e) => handleVariantChange(index, "stock", e.target.value)}
                                placeholder="0"
                              />
                            </div>
                            <div className="flex-1 min-w-0 sm:w-40">
                              <label className="label">{tr("products.lowStockThreshold")}</label>
                              <input
                                className="input"
                                inputMode="decimal"
                                value={variant.lowStockThreshold}
                                onChange={(e) => handleVariantChange(index, "lowStockThreshold", e.target.value)}
                                placeholder="5"
                              />
                            </div>
                            <div className="flex items-end gap-2 shrink-0">
                                  <button
                                    type="button"
                                    className="btn btn-danger text-xs"
                                    onClick={() => removeVariant(variant.id, index)}
                                    title={tr("products.removePackageVariant")}
                                  >
                                <Trash2 size={12} aria-hidden /> {tr("products.removePackageVariant")}
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Show saved variants from DB when editing */}
                    {draft.id && savedVariants.length > 0 && (draft.packageVariants ?? []).length === 0 && !variantsLoading && (
                      <div className="mt-4 rounded-lg border border-rule bg-ivory/50 p-3">
                        <p className="text-[11px] text-muted mb-2">{tr("products.existingVariants")}</p>
                        <div className="space-y-2">
                          {savedVariants.map((v) => (
                            <div key={v.id} className="flex items-center justify-between text-[12px]">
                              <span>{formatQty(v.content_qty)} {v.content_unit} — {formatMoney(v.price_paise)}</span>
                              <button
                                type="button"
                                className="btn btn-ghost text-xs"
onClick={() => {
                                  setDraft((prev) => {
                                    if (!prev) return prev;
                                    return {
                                      ...prev,
                                      packageVariants: [
                                        ...(prev.packageVariants ?? []),
                                        {
                                          packageName: v.package_name,
                                          contentQty: String(v.content_qty),
                                          contentUnit: v.content_unit,
                                          price: String(fromPaise(v.price_paise)),
                                          stock: String(v.stock_qty ?? 0),
                                          lowStockThreshold: String(v.low_stock_threshold ?? 5),
                                        },
                                      ],
                                    };
                                  });
                                }}
                              >
                                {tr("products.useVariant")}
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Low-stock alerts */}
                {draft.sellingMode !== "loose" && (
                  <div className="mb-4">
                    {(draft.packageVariants ?? []).filter((v) => {
                      const stock = Number(v.stock) || 0;
                      const threshold = Number(v.lowStockThreshold) || 5;
                      return stock <= threshold && stock > 0;
                    }).length > 0 && (
                      <div role="alert" className="mb-3 rounded-lg border border-warn/25 bg-[#fdf6ec] px-3 py-2 text-xs text-warn">
                        {tr("products.lowStockAlert")}
                        <ul className="mt-1 space-y-1 text-[11px]">
                          {(draft.packageVariants ?? []).filter((v) => {
                            const stock = Number(v.stock) || 0;
                            const threshold = Number(v.lowStockThreshold) || 5;
                            return stock <= threshold && stock > 0;
                          }).map((v, vIdx) => {
                            const stock = Number(v.stock) || 0;
                            return (
                              <li key={`low-stock-${vIdx}`}>
                                {tr("products.lowStockVariantMessage")
                                  .replace("{name}", draft.name ?? "")
                                  .replace("{variant}", `${v.contentQty} ${v.contentUnit}`)
                                  .replace("{stock}", String(stock))}
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    )}
                    {(draft.packageVariants ?? []).filter((v) => (Number(v.stock) || 0) <= 0).length > 0 && (
                      <div role="alert" className="rounded-lg border border-danger/25 bg-[#fdf1f0] px-3 py-2 text-xs text-danger">
                        {tr("products.outOfStock")}
                        <ul className="mt-1 space-y-1 text-[11px]">
                          {(draft.packageVariants ?? []).filter((v) => (Number(v.stock) || 0) <= 0).map((v, i) => (
                            <li key={`out-of-stock-${i}`}>
                              {`${draft.name ?? ""} — ${v.contentQty} ${v.contentUnit}: ${tr("products.outOfStock")}`}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {/* Package Stock Summary */}
                {draft.sellingMode !== "loose" && (draft.packageVariants ?? []).length > 0 && (
                  <section className="rounded-lg border border-rule bg-ivory/50 p-4">
                    <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-forest">
                      <Package size={16} aria-hidden />
                      {tr("products.packageStockSummary")}
                    </h3>
                    <div className="overflow-x-auto">
                      <table className="w-full text-[11px] border-collapse">
                        <thead>
                          <tr className="border-b border-rule text-muted">
                            <th className="text-left pb-1">{tr("products.packageVariants")}</th>
                            <th className="text-left pb-1">Content</th>
                            <th className="text-right pb-1">{tr("products.packageStock")}</th>
                            <th className="text-right pb-1">Price/packet</th>
                            <th className="text-right pb-1">Low-stock limit</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-rule">
                          {(draft.packageVariants ?? []).map((v, vIdx) => {
                            const stock = Number(v.stock) || 0;
                            const threshold = Number(v.lowStockThreshold) || 5;
                            const isLow = stock <= threshold && stock > 0;
                            const isOut = stock <= 0;
                            return (
                              <tr
                                key={`variant-summary-${vIdx}`}
                                className={`${isOut ? "text-danger" : isLow ? "text-warn" : "text-charcoal"}`}
                              >
                                <td className="pb-1">{v.packageName || `${v.contentQty} ${v.contentUnit}`}</td>
                                <td className="pb-1 text-left">
                                  {v.contentQty?.trim() && Number(v.contentQty) > 0
                                    ? `${formatQty(Number(v.contentQty))} ${v.contentUnit}`
                                    : "Not configured"}
                                </td>
                                <td className="pb-1 text-right">{stock} {v.stockUnit || "packets"}</td>
                                <td className="pb-1 text-right">₹{Number(v.price || 0).toFixed(2)}</td>
                                <td className="pb-1 text-right">{threshold}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                    <p className="mt-2 text-[11px] text-muted">
                      {tr("products.totalPackets")}:
                      {Object.entries(totalPacketsByUnit).map(([unit, qty]) => (
                        <span key={unit} className="inline-block mr-2">
                          {qty} {STOCK_UNIT_LABELS[unit] || unit}
                        </span>
                      ))}
                    </p>
                    {Object.entries(totalPhysicalContentByType).length > 0 && (
                      <>
                        {Object.entries(totalPhysicalContentByType).map(([type, data]) => (
                          <p key={type} className="mt-1 text-[11px] text-muted">
                            {data.label}: {formatQty(roundQty(data.qty))} {data.unit}
                          </p>
                        ))}
                      </>
                    )}
                  </section>
                )}
              </section>

              {/* Price Calculator */}
              <section className="rounded-lg border border-rule bg-ivory/50 p-4">
                <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-forest">
                  <span className="text-lg">🧮</span>
                  {tr("products.priceCalculator")}
                </h3>
                <p className="mb-3 text-[11px] text-muted">
                  Preview prices without creating a sale or changing saved product data.
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="col-span-2 sm:col-span-1">
                    <label className="label">{tr("products.calculatorQuantity")}</label>
                    <input
                      className="input"
                      inputMode="decimal"
                      value={calcQty}
                      onChange={(e) => setCalcQty(e.target.value)}
                      placeholder="0"
                    />
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <label className="label">{tr("products.calculatorQuantityUnit")}</label>
                    <select className="input" value={calcUnit} onChange={(e) => setCalcUnit(e.target.value as any)}>
                      {calcUnitOptions.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <label className="label">{tr("products.calculatorSellingMethod")}</label>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setCalcMethod("loose")}
                        className={`flex-1 py-2 rounded border text-xs transition-colors ${
                          calcMethod === "loose"
                            ? "border-forest bg-forest/5 text-forest"
                            : "border-rule bg-card hover:border-forest/50"
                        }`}
                      >
                        {tr("products.calculatorLoose")}
                      </button>
                      {(draft.sellingMode === "packaged" || draft.sellingMode === "both") &&
                        calculatorVariants.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setCalcMethod("package")}
                            className={`flex-1 py-2 rounded border text-xs transition-colors ${
                              calcMethod === "package"
                                ? "border-forest bg-forest/5 text-forest"
                                : "border-rule bg-card hover:border-forest/50"
                            }`}
                          >
                            {tr("products.calculatorPackageVariant")}
                          </button>
                        )}
                    </div>
                  </div>
                  {calcMethod === "package" && calculatorVariants.length > 0 && (
                    <div className="col-span-2 sm:col-span-1">
                      <label className="label">Variant</label>
                      <select
                        className="input"
                        value={calcVariant ? calcVariant.id : ""}
                        onChange={(e) => {
                          const v = calculatorVariants.find(
                            (variant) => variant.id === e.target.value,
                          );
                          setCalcVariant(v ?? null);
                        }}
                      >
                        <option value="">{tr("products.calculatorPackageVariant")}</option>
                        {calculatorVariants.map((v) => (
                          <option key={v.id || `${v.contentQty}|${v.contentUnit}`} value={v.id || `${v.contentQty}|${v.contentUnit}`}>
                            {v.packageName || `${v.contentQty} ${v.contentUnit}`}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div className="col-span-2 sm:col-span-1 flex items-end">
                    {calcTotal === null ? (
                      <span className="text-[11px] text-muted">—</span>
                    ) : (
                      <span className="text-lg font-semibold text-forest">
                        {tr("products.calculatorTotal")}: ₹{(calcTotal / 100).toFixed(2)}
                      </span>
                    )}
                  </div>
                </div>
                {calcMethod === "loose" && draft.price?.trim() && Number(draft.price) > 0 && (
                  <p className="mt-2 text-[11px] text-muted">
                    Base price: ₹{Number(draft.price).toFixed(2)} per {draft.priceUnit}
                  </p>
                )}
                {calcMethod === "package" && calcVariant && (
                  <p className="mt-2 text-[11px] text-muted">
                    {calcVariant.packageName || `${calcVariant.contentQty} ${calcVariant.contentUnit}`}: ₹{Number(
                      calcVariant.price,
                    ).toFixed(2)} per packet
                  </p>
                )}
              </section>

              {/* Automatic Price Summary */}
              <section className="rounded-lg border border-rule bg-ivory/50 p-4">
                <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-forest">
                  <span className="text-lg">📊</span>
                  {tr("products.automaticPriceSummary")}
                </h3>
                <p className="mb-3 text-[11px] text-muted">
                  Read-only standard prices derived from the saved base price and configured package variants.
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {priceSummary.map((entry) => (
                    <div key={entry.label} className="p-2 rounded bg-card border border-rule">
                      <p className="text-[10px] text-muted truncate">{entry.label}</p>
                      <p className="text-[11px] font-semibold text-charcoal truncate">
                        {entry.value}
                      </p>
                    </div>
                  ))}
                </div>
                {priceSummary.length === 0 && (
                  <p className="text-[11px] text-muted">
                    No pricing data available. Set a base price to see the summary.
                  </p>
                )}
              </section>
            </div>

            {error && (
              <div role="alert" className="mt-4 rounded-lg border border-danger/25 bg-[#fdf1f0] px-3 py-2 text-xs text-danger">
                {error}
              </div>
            )}

            <div className="mt-6 flex justify-end gap-2">
              <button type="button" className="btn btn-ghost" onClick={() => setDraft(null)}>
                {tr("common.cancel")}
              </button>
              <button type="button" className="btn btn-primary" onClick={submit} disabled={pending}>
                {pending && <Loader2 size={14} className="animate-spin" />}
                {tr("common.save")}
              </button>
            </div>
          </div>
        </div>
      )}

      {adjusting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-charcoal/40 p-4">
          <div className="w-full max-w-xs rounded-2xl bg-card p-5">
            <h2 className="text-sm font-semibold text-forest">
              {lang === "ta" ? adjusting.name_ta || adjusting.name : adjusting.name}
            </h2>
            <p className="mt-0.5 text-[11px] text-muted">
              {tr("common.stock")}: {getStockDisplay(String(adjusting.stock_qty), adjusting.stock_unit || adjusting.unit)}
            </p>
            <label className="label mt-3" htmlFor="delta">{tr("products.stockAdj")}</label>
            <input
              id="delta"
              className="input"
              inputMode="decimal"
              value={delta}
              onChange={(e) => setDelta(e.target.value)}
            />
            <p className="mt-1 text-[11px] text-muted">+5 / -2</p>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" className="btn btn-ghost" onClick={() => setAdjusting(null)}>
                {tr("common.cancel")}
              </button>
              <button type="button" className="btn btn-primary" onClick={applyAdjust} disabled={pending}>
                {pending && <Loader2 size={14} className="animate-spin" />}
                {tr("common.save")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* AI-Assisted Product Setup Dialog */}
      {aiSetupOpen && (
        <AIProductSetup
          lang={lang}
          onApply={(suggestion) => {
            setDraft({
              id: draft?.id,
              name: suggestion.name,
              name_ta: suggestion.name_ta ?? "",
              category: suggestion.category,
              price: suggestion.price,
              basePrice: suggestion.basePrice,
              priceUnit: suggestion.priceUnit,
              stock: suggestion.stock,
              stockUnit: suggestion.stockUnit as Draft["stockUnit"],
              sellingMode: suggestion.sellingMode,
              packageVariants: suggestion.packageVariants,
            });
            setAiSetupOpen(false);
          }}
          onClose={() => setAiSetupOpen(false)}
        />
      )}
    </div>
  );
}
