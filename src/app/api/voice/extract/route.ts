import { NextResponse } from "next/server";
import { getShopContext } from "@/lib/shop";
import { geminiConfigured } from "@/lib/env";
import { extractWithGemini, AiUnavailable } from "@/lib/ai/gemini";
import { parseUtterance, type RuleResult } from "@/lib/ai/extract";
import { breakerOpen, recordUsage, tripBreaker } from "@/lib/ai/quota";
import type { Customer, Product, ProductPackageVariant } from "@/lib/types";
import { filterSalesCatalogue } from "@/lib/ai/catalogue";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/voice/extract
 *
 * One utterance → one Gemini call (whole transcript + full catalogue). If
 * Gemini is unavailable we fall back to the deterministic offline parser and
 * report `engine: "rule"` truthfully, so the UI never claims "Live AI" for a
 * rule-based result.
 */
export async function POST(req: Request) {
  const startedAt = Date.now();
  const ctx = await getShopContext();
  if (!ctx) return NextResponse.json({ ok: false, code: "unauthorized" }, { status: 401 });

  let body: { transcript?: unknown; simulated?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, code: "bad_request" }, { status: 400 });
  }

  const transcript = typeof body.transcript === "string" ? body.transcript.trim() : "";
  const simulated = body.simulated === true;

  if (!transcript || transcript.length > 600) {
    return NextResponse.json({ ok: false, code: "bad_request" }, { status: 400 });
  }

  const catalogueStarted = Date.now();
  const [{ data: products }, { data: customers }, { data: variants }] =
    await Promise.all([
      ctx.supabase
        .from("products")
        .select("*")
        .eq("shop_id", ctx.shopId)
        .eq("is_active", true)
        .limit(300),
      ctx.supabase.from("customers").select("*").eq("shop_id", ctx.shopId).limit(200),
      ctx.supabase
        .from("product_package_variants")
        .select("*")
        .eq("shop_id", ctx.shopId)
        .eq("is_active", true),
    ]);
  const catalogueMs = Date.now() - catalogueStarted;

  const inventoryProducts = (products ?? []) as Product[];
  const productList = ctx.isDemo ? filterSalesCatalogue(inventoryProducts) : inventoryProducts;
  const allowedProductIds = new Set(productList.map((product) => product.id));
  const productVariants = (variants ?? []).filter((variant) => allowedProductIds.has(variant.product_id));
  const customerList = (customers ?? []) as Customer[];

  const geminiReady = geminiConfigured() && !simulated && !breakerOpen("gemini");

  let draft: RuleResult;
  let engine: "live" | "rule" | "simulated";
  let aiNote: string | null = null;
  let model: string | null = null;
  let geminiMs = 0;

  if (geminiReady) {
    const geminiStarted = Date.now();
    try {
      const extracted = await extractWithGemini(
        transcript,
        productList,
        customerList,
        ctx.shopId,
        productVariants,
      );
      geminiMs = Date.now() - geminiStarted;

      if (extracted.items.length > 0 || extracted.unmatchedSegments.length > 0) {
        draft = extracted;
        engine = "live";
        model = extracted.model;
        await recordUsage("gemini", "extract", 1, 0, ctx.shopId);
      } else {
        draft = parseUtterance(transcript, productList, customerList, productVariants);
        engine = "rule";
        aiNote = "empty_interpretation";
      }
    } catch (err) {
      geminiMs = Date.now() - geminiStarted;
      const code = err instanceof AiUnavailable ? err.code : "unavailable";
      if (code === "quota" || code === "unavailable") tripBreaker("gemini");
        draft = parseUtterance(transcript, productList, customerList, productVariants);
        engine = "rule";
        aiNote = code;
    }
  } else {
    draft = parseUtterance(transcript, productList, customerList, productVariants);
    engine = simulated ? "simulated" : "rule";
    aiNote = simulated
      ? "simulated"
      : geminiConfigured()
        ? "circuit_open"
        : "not_configured";
  }

  return NextResponse.json({
    ok: true,
    engine,
    aiNote,
    model,
    draft,
    timings: {
      catalogueMs,
      geminiMs,
      totalMs: Date.now() - startedAt,
    },
  });
}
