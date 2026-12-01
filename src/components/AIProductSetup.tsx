"use client";

import { useState, useCallback } from "react";
import { X, Sparkles, Loader2, Edit2, Save, CheckCircle2 } from "lucide-react";
import { suggestProductConfiguration, type AIProductSuggestion } from "@/lib/ai/productSetup";
import { AiUnavailable } from "@/lib/ai/gemini";
import { t, type Key, type Lang } from "@/lib/i18n";
import { formatMoney } from "@/lib/money";

type AISetupProps = {
  lang: Lang;
  onApply: (suggestion: {
    name: string;
    name_ta: string | null;
    category: string;
    price: string;
    basePrice: string;
    priceUnit: string;
    stock: string;
    stockUnit: string;
    sellingMode: "loose" | "packaged" | "both";
    packageVariants: Array<{
      packageName: string;
      contentQty: string;
      contentUnit: string;
      price: string;
      stock: string;
      stockUnit: string;
      lowStockThreshold: string;
    }>;
  }) => void;
  onClose: () => void;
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
  tray: "Tray",
};

export function AIProductSetup({ lang, onApply, onClose }: AISetupProps) {
  const tr = (key: Key) => t(lang, key);
  const [inputName, setInputName] = useState("");
  const [suggestion, setSuggestion] = useState<AIProductSuggestion | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [applied, setApplied] = useState(false);

  const generateSuggestion = useCallback(async () => {
    const name = inputName.trim();
    if (!name) return;
    setError(null);
    setLoading(true);
    try {
      const result = await suggestProductConfiguration(name, lang);
      setSuggestion(result);
    } catch (err) {
      if (err instanceof AiUnavailable) {
        setError(tr("voice.unavailable"));
      } else {
        setError(tr("errors.db"));
      }
    } finally {
      setLoading(false);
    }
  }, [inputName, lang, tr]);

  const applySuggestion = () => {
    if (!suggestion) return;
    const variants = suggestion.variants.map((v) => ({
      packageName: v.package_name,
      contentQty: String(v.content_qty),
      contentUnit: v.content_unit,
      price: v.price_paise_suggestion ?? "",
      stock: "",
      stockUnit: v.stock_unit,
      lowStockThreshold: "5",
    }));
    onApply({
      name: suggestion.name,
      name_ta: suggestion.name_ta,
      category: suggestion.category,
      price: suggestion.price_per_base_unit_suggestion ?? "",
      basePrice: suggestion.price_per_base_unit_suggestion ?? "",
      priceUnit: suggestion.base_unit,
      stock: "",
      stockUnit: suggestion.selling_unit,
      sellingMode: suggestion.selling_mode,
      packageVariants: suggestion.selling_mode === "loose" ? [] : variants,
    });
    setApplied(true);
  };

  // Applied state - show confirmation
  if (applied) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-charcoal/40 p-4 sm:p-6">
        <div className="w-full max-w-md rounded-2xl bg-card p-6 shadow-xl">
          <div className="flex items-center gap-2 mb-3">
            <CheckCircle2 size={24} className="text-forest" aria-hidden />
            <h3 className="text-base font-semibold text-forest">
              {tr("products.newProductTitle")}
            </h3>
          </div>
          <p className="text-sm text-muted mb-6">
            {tr("products.aiSuggestionsApplied")}
          </p>
          <div className="flex justify-end">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setApplied(false);
                onClose();
              }}
            >
              {tr("common.close")}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Main dialog
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-charcoal/40 p-4 sm:p-6">
      <div className="w-full max-w-2xl rounded-2xl bg-card p-6 shadow-xl flex flex-col">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-semibold text-forest flex items-center gap-2">
            <Sparkles size={18} className="text-amber-500" aria-hidden />
            {tr("products.aiAssistedSetup")}
          </h3>
          <button
            type="button"
            className="btn btn-ghost !px-2 !py-1"
            onClick={onClose}
            aria-label={tr("common.close")}
          >
            <X size={16} aria-hidden />
          </button>
        </div>

        {error && (
          <div role="alert" className="mb-4 rounded-lg border border-danger/25 bg-[#fdf1f0] px-3 py-2 text-xs text-danger">
            {error}
          </div>
        )}

        {/* Step 1: Enter product name */}
        {!suggestion && !loading && (
          <div className="space-y-4">
            <p className="text-sm text-muted">{tr("products.aiEnterProductName")}</p>
            <div className="flex gap-2">
              <input
                className="input flex-1"
                value={inputName}
                onChange={(e) => setInputName(e.target.value)}
                placeholder={tr("products.aiNamePlaceholder")}
                onKeyDown={(e) => e.key === "Enter" && generateSuggestion()}
              />
              <button
                type="button"
                className="btn btn-primary"
                disabled={!inputName.trim() || loading}
                onClick={generateSuggestion}
              >
                {loading
                  ? <Loader2 size={14} className="animate-spin" />
                  : <Sparkles size={14} aria-hidden />}
              </button>
            </div>
          </div>
        )}

        {/* Step 2: Review and edit suggestions */}
        {suggestion && !loading && !applied && (
          <div className="space-y-6 overflow-y-auto max-h-[60vh]">
            <div className="flex items-center gap-2 mb-2">
              <Edit2 size={16} className="text-forest" aria-hidden />
              <h4 className="text-sm font-semibold text-forest">
                {tr("products.aiReviewSuggestions")}
              </h4>
              <span className="ml-auto text-[10px] uppercase tracking-wider text-muted">
                {tr("products.aiSuggestionsOnly")}
              </span>
            </div>

            <div className="space-y-3">
              <div>
                <label className="label">{tr("common.name")}</label>
                <input className="input" value={suggestion.name} readOnly />
                {suggestion.name_ta && (
                  <p className="mt-1 text-[10px] text-muted">
                    {suggestion.name_ta}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="label">{tr("products.category")}</label>
                  <input className="input" value={suggestion.category} readOnly />
                </div>
                <div>
                  <label className="label">{tr("products.measurementType")}</label>
                  <input className="input" value={suggestion.measurement_type} readOnly />
                </div>
                <div>
                  <label className="label">{tr("products.baseUnit")}</label>
                  <input className="input" value={suggestion.base_unit} readOnly />
                </div>
                <div>
                  <label className="label">{tr("products.sellingMode")}</label>
                  <input className="input" value={suggestion.selling_mode} readOnly />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">{tr("products.sellingUnit")}</label>
                  <input className="input" value={suggestion.selling_unit} readOnly />
                </div>
                <div>
                  <label className="label">{tr("products.pricePerBaseUnit")}</label>
                  <div className="flex items-end gap-1">
                    {suggestion.price_per_base_unit_suggestion ? (
                      <>
                        <span>{formatMoney(Number(suggestion.price_per_base_unit_suggestion))}</span>
                        <span className="text-[10px] text-muted">/ {suggestion.base_unit}</span>
                      </>
                    ) : (
                      "—"
                    )}
                  </div>
                  <p className="mt-1 text-[10px] text-muted">
                    {tr("products.aiPriceIsSuggestion")}
                  </p>
                </div>
              </div>

              <div>
                <label className="label">{tr("products.aiStockPrompt")}</label>
                <p className="mt-1 text-[10px] text-muted italic">
                  {suggestion.stock_entry_prompt}
                </p>
              </div>

              {suggestion.variants.length > 0 && (
                <div>
                  <label className="label">{tr("products.packageVariants")}</label>
                  <p className="mt-1 text-[10px] text-muted">
                    {tr("products.aiVariantNamesEditable")}
                  </p>
                  <div className="space-y-2">
                    {suggestion.variants.map((v) => (
                      <div
                        key={`${v.package_name}|${v.content_qty}|${v.content_unit}`}
                        className="grid grid-cols-1 sm:grid-cols-4 gap-2 p-2 rounded border border-rule bg-ivory/30"
                      >
                        <div className="col-span-1 sm:col-span-2">
                          <label className="label text-[10px]">{tr("products.packageName")}</label>
                          <input className="input text-xs" value={v.package_name} readOnly />
                        </div>
                        <div>
                          <label className="label text-[10px]">{tr("products.packageContent")}</label>
                          <input
                            className="input text-xs"
                            value={`${v.content_qty} ${v.content_unit}`}
                            readOnly
                          />
                        </div>
                        <div>
                          <label className="label text-[10px]">{tr("products.packageStock")}</label>
                          <input className="input text-xs" value={v.stock_unit} readOnly />
                        </div>
                        <div>
                          <label className="label text-[10px]">{tr("products.packagePrice")}</label>
                          <div className="flex items-end gap-1">
                            {v.price_paise_suggestion ? (
                              <>
                                <span>{formatMoney(Number(v.price_paise_suggestion))}</span>
                                <span className="text-[10px] text-muted">/ {v.stock_unit}</span>
                              </>
                            ) : (
                              "—"
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <p className="mt-2 text-[10px] text-muted">
                {tr("products.aiConfirmBeforeSave")}
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-4 border-t border-rule">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setSuggestion(null)}
              >
                {tr("products.aiRestart")}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={applySuggestion}
              >
                <Save size={14} aria-hidden />
                {tr("products.aiApplyToDraft")}
              </button>
            </div>
          </div>
        )}

        {loading && !suggestion && (
          <div className="flex flex-col items-center justify-center py-10">
            <Loader2 size={24} className="animate-spin text-forest" aria-hidden />
            <p className="mt-2 text-sm text-muted">{tr("products.aiGenerating")}</p>
          </div>
        )}
      </div>
    </div>
  );
}
