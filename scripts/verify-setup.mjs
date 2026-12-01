#!/usr/bin/env node
/**
 * VoiceBook setup check.
 *
 * Prints what is configured and whether the database is reachable, without
 * ever printing a secret. Safe to run in front of judges.
 *
 *   npm run verify
 */
import { readFileSync, existsSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const ENV_PATH = ".env.local";

function loadEnv() {
  const env = {};
  if (!existsSync(ENV_PATH)) return env;
  for (const raw of readFileSync(ENV_PATH, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#") || !line.includes("=")) continue;
    const i = line.indexOf("=");
    env[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^["']|["']$/g, "");
  }
  return env;
}

const env = loadEnv();
const has = (key) => Boolean(env[key]);

const checks = [
  ["NEXT_PUBLIC_SUPABASE_URL", has("NEXT_PUBLIC_SUPABASE_URL")],
  ["NEXT_PUBLIC_SUPABASE_ANON_KEY", has("NEXT_PUBLIC_SUPABASE_ANON_KEY")],
  ["SUPABASE_SERVICE_ROLE_KEY", has("SUPABASE_SERVICE_ROLE_KEY")],
  ["GEMINI_API_KEY", has("GEMINI_API_KEY")],
  ["SARVAM_API_KEY", has("SARVAM_API_KEY")],
];

console.log("\nVoiceBook — setup check\n");
console.log(existsSync(ENV_PATH) ? `env file: ${ENV_PATH}` : "env file: none (welcome screen only)");
for (const [name, ok] of checks) console.log(`  ${ok ? "OK  " : "MISS"}  ${name}`);

if (!has("NEXT_PUBLIC_SUPABASE_URL") || !has("NEXT_PUBLIC_SUPABASE_ANON_KEY")) {
  console.log("\nNo database configured. The app still starts and shows the welcome screen.");
  process.exit(0);
}

const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY ?? env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
  auth: { persistSession: false },
});

const { data: shop, error } = await admin
  .from("shops")
  .select("id,name,is_demo")
  .eq("is_demo", true)
  .limit(1)
  .maybeSingle();

if (error) {
  console.log(`\nDatabase: ERROR — ${error.message}`);
  process.exit(1);
}
if (!shop) {
  console.log("\nDatabase: reachable, but the demo shop is missing. Run the migrations.");
  process.exit(1);
}

const [{ count: productCount }, { count: saleCount }] = await Promise.all([
  admin.from("products").select("id", { count: "exact", head: true }).eq("shop_id", shop.id),
  admin.from("sales").select("id", { count: "exact", head: true }).eq("shop_id", shop.id),
]);

console.log(`\nDatabase: OK`);
console.log(`Demo shop: ${shop.name} (${shop.id})`);
console.log(`Demo data: ${productCount ?? 0} products, ${saleCount ?? 0} sales`);
console.log("\nOpen http://localhost:3000 and choose “Try Guest Demo”.\n");
