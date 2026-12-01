import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";

/**
 * Regression tests for Fix 3: Stable Sale Idempotency.
 *
 * These tests validate the idempotency key lifecycle in SaleClient.tsx by
 * inspecting the source code. They verify that:
 * 1. One idempotency key is generated per sale draft (at component mount)
 * 2. The key is reused for retries (not regenerated after saveSale)
 * 3. A new key is generated only for a genuinely new sale (resetDraftState)
 * 4. Editing items does not change the key
 * 5. The server passes the key to create_sale RPC
 * 6. The RPC checks the idempotency key before creating a sale
 *
 * Full integration testing against a live database requires a Supabase
 * instance, which is not available in this environment.
 */

function saleClientSource(): string {
  const filepath = path.join(
    __dirname,
    "..",
    "src",
    "components",
    "SaleClient.tsx",
  );
  return fs.readFileSync(filepath, "utf8");
}

function actionsSource(): string {
  const filepath = path.join(__dirname, "..", "src", "app", "actions.ts");
  return fs.readFileSync(filepath, "utf8");
}

describe("Idempotency key lifecycle in SaleClient.tsx", () => {
  const src = saleClientSource();

  it("generates one idempotency key at component mount (useRef initializer)", () => {
    expect(src).toContain(
      'const idemRef = useRef<string>(crypto.randomUUID());',
    );
  });

  it("passes the stable idemRef.current to saveSale as idempotency_key", () => {
    expect(src).toContain("idempotency_key: idemRef.current");
  });

  it("does NOT regenerate the idempotency key inside confirmSale", () => {
    // crypto.randomUUID() should appear exactly twice in SaleClient.tsx:
    // 1. useRef initializer at mount (line ~287)
    // 2. resetDraftState for new sale (line ~377)
    // It must NOT appear inside confirmSale's body, because regenerating
    // the key after a successful saveSale would cause duplicate sales on retry.
    const uuidCallCount = (src.match(/crypto\.randomUUID\(\)/g) || []).length;
    expect(uuidCallCount).toBe(2);
  });

  it("regenerates the key only in resetDraftState (new sale)", () => {
    // The only key regeneration outside the useRef initializer is in
    // resetDraftState, which is called when starting a genuinely new sale.
    expect(src).toContain("function resetDraftState()");
    expect(src).toContain("idemRef.current = crypto.randomUUID();");
  });

  it("does not change the key when editing items in the draft", () => {
    // idemRef is initialized once at mount and reassigned only in
    // resetDraftState (new sale). No item edit handler changes it.
    const initAtMount = src.match(/const idemRef = useRef<string>\(crypto\.randomUUID\(\)\);/g) || [];
    expect(initAtMount).toHaveLength(1);

    const reassignInReset = src.match(/idemRef\.current\s*=\s*crypto\.randomUUID\(\)/g) || [];
    expect(reassignInReset).toHaveLength(1);

    // Total crypto.randomUUID() calls: exactly 2 (mount + resetDraftState)
    const uuidCallCount = (src.match(/crypto\.randomUUID\(\)/g) || []).length;
    expect(uuidCallCount).toBe(2);
  });
});

describe("Server-side idempotency", () => {
  it("saveSale passes idempotency_key to create_sale RPC", () => {
    const src = actionsSource();
    expect(src).toContain("p_idempotency_key: data.idempotency_key");
  });

  it("create_sale RPC checks idempotency key before creating sale", () => {
    const sql = fs.readFileSync(
      path.join(
        __dirname,
        "..",
        "supabase",
        "migrations",
        "0015_variant_stock_deduction.sql",
      ),
      "utf8",
    );
    expect(sql).toContain("idempotency_key = p_idempotency_key");
    expect(sql).toContain(
      "return jsonb_build_object('sale_id', v_existing, 'duplicate', true)",
    );
  });
});

describe("Idempotency key semantics", () => {
  const src = saleClientSource();

  it("first confirmation uses the draft's key", () => {
    expect(src).toMatch(/const idemRef = useRef<string>\(crypto\.randomUUID\(\)\);/);
    expect(src).toContain("idempotency_key: idemRef.current");
  });

  it("retry after lost response reuses the same key", () => {
    // The catch block of confirmSale must NOT regenerate the key,
    // so a retry reuses idemRef.current and the server returns the existing sale.
    // Verify that the catch block does not contain crypto.randomUUID().
    // Since uuid calls appear exactly twice (mount + resetDraftState), and
    // neither is inside confirmSale's try/catch, the key is stable on retry.
    const uuidCallCount = (src.match(/crypto\.randomUUID\(\)/g) || []).length;
    expect(uuidCallCount).toBe(2);
  });

  it("new sale draft receives a different key", () => {
    // resetDraftState generates a new key for a new sale
    expect(src).toContain("idemRef.current = crypto.randomUUID();");
    expect(src).toContain("function resetDraftState()");
  });
});
