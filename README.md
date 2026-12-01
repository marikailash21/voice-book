# VoiceBook

**Your Business. Your Voice. Your Books.**

Voice-first bookkeeping for small Indian shops. Speak a sale in Tamil or English, review
what the app understood, confirm it — and only then is it written to the books.

Built for the Build for Barath hackathon. Runs on free tiers only: Supabase Free, Sarvam
AI credit, Google Gemini free tier, and a single Docker container.

---

## 1. What works today

| Area | Status |
| --- | --- |
| Voice sale entry (Sarvam STT → Gemini extraction → editable review → confirm) | ✅ built, live path degrades gracefully |
| Deterministic Tamil/English parser (typed entry + labelled simulator) | ✅ tested |
| Dashboard: today's sales, expenses, purchases, gross margin, inventory value, outstanding credit, 7/30-day chart, recent entries, low stock, expiry | ✅ |
| Inventory: add / edit / soft delete, category, unit, cost, price, min stock, expiry, stock adjustments | ✅ |
| Purchases: multi-line, updates stock + weighted-average cost | ✅ |
| Expenses: categories, notes, monthly totals | ✅ |
| Accounts (customer credit): balances, repayments, history | ✅ |
| Reports: Today / 7 / 30 day filters, chart, payment split, top products, CSV export | ✅ |
| "Ask your books" assistant (Gemini over pre-computed facts, rule-based fallback) | ✅ |
| Guest Demo: no sign-up, fictional shop, sales/purchases/expenses/credit, reports, Reset Demo, Exit Demo | ✅ works with zero credentials (offline) or against the hosted demo shop |
| Email/password auth with per-shop RLS | ✅ |
| Tamil ⇄ English UI toggle (cookie + profile) | ✅ |
| Docker, CI, unit tests, setup verifier | ✅ |

### Honest limitations

- The **live** voice path needs Sarvam credit and Gemini quota. Sarvam is a one-time
  ₹100 credit, not a renewable free tier. When it runs out the app falls back to the
  deterministic parser and says so in the UI (`Simulated` / `Typed` badge).
- Gemini answers are restricted to facts computed from the database, but they are still
  generated text. Every number in the UI itself comes from SQL, never from the model.
- Gross margin = sales − cost of goods sold. It is **not** a full profit figure and is
  labelled that way everywhere.
- Sign-up auto-confirms the email through the Admin API. This is a deliberate prototype
  trade-off because Supabase's free SMTP is rate-limited; it is not production-grade.
- No backups on Supabase Free. The demo shop can always be restored with **Reset Demo**.
- The **offline Guest Demo** is a process-wide in-memory shop: it never contacts Supabase,
  and its data lasts until **Reset Demo**, **Exit Demo**, or the container/process
  restarts. That is deliberate — a judge's writes cannot leak into the hosted data.
- Without Sarvam/Gemini keys the mic is disabled and the UI says so; typed orders and the
  deterministic parser still work end to end. The assistant answers from SQL-computed
  facts with a labelled rule-based fallback.

---

## 2. Run it

### Option A — Docker (recommended for judges)

```bash
docker compose up --build
```

Open <http://localhost:3000>, press **Try Guest Demo**. No `.env` file, Supabase project,
Gemini key or Sarvam key is needed: the demo runs on a built-in in-memory sample shop.

- With **no credentials**, every demo workflow works offline: billing, stock, purchases,
  expenses, credit, reports, CSV export, and the printable invoice. AI-dependent voice
  routes report themselves as unavailable; typed entry and the labelled rule-based
  parser still work.
- If all three Supabase values are supplied (for example
  `docker compose --env-file .env.local up --build`), the same Guest Demo uses the hosted
  Supabase demo shop and can use live AI.
- **Reset Demo** restores the sample data. Restarting the container also rebuilds the
  offline demo. Offline demo data is never written to Supabase.

### Option B — local Node

```bash
npm ci
npm run dev
```

Production check:

```bash
npm run build
npm start
```

### Setup check

```bash
npm run verify
```

Prints which credentials are present (never the values), whether the database is
reachable, and how many demo products/sales exist.

### Competition demo: one voice sale

1. Open **Sales** and choose **Voice** (or **Type** if no mic/keys are available).
2. Speak a short order, for example: “two kilos of rice and one litre of milk, UPI.”
3. Review the matched products and quantities. Use **Replay bill** to hear item prices and the total.
4. Add the customer name if needed and confirm the sale (the prototype records payment as cash).
5. The saved receipt shows the shop, customer, timestamp, item prices, payment method, and total. Choose **Download PDF** and use the browser’s **Save as PDF** option.
6. Check **Sales** history and **Products** to see the transaction and adjusted stock.

Without Sarvam/Gemini keys, step 2 is replaced by typing the same sentence. The app
labels the result `Offline matching` / `Rule-based`; it never claims live AI.

If a Windows OneDrive folder blocks Next.js from copying its standalone server files, build the local Node version with PowerShell:

```powershell
$env:VB_SKIP_STANDALONE = "1"
npm run build
npm start
```

Docker keeps the standalone output enabled by default.

---

## 3. Environment variables

| Variable | Scope | Required | Purpose |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | public | optional | Supabase project URL; enables hosted data |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | public | optional | Browser/server anon key, protected by RLS |
| `SUPABASE_SERVICE_ROLE_KEY` | **server only** | optional | Hosted Guest Demo + signup admin call; **not needed for the offline demo** |
| `SUPABASE_DB_URL` | server/CLI only | migrations only | Postgres pooler URL, port **5432** |
| `GEMINI_API_KEY` | **server only** | optional | Live sale extraction + question answering |
| `SARVAM_API_KEY` | **server only** | optional | Tamil speech-to-text and text-to-speech |
| `DEMO_OFFLINE` | server only | optional | `1` forces the offline demo; `0` disables the fallback |
| `SARVAM_DAILY_CALLS` | server only | optional | Daily cap, default 120 |
| `GEMINI_DAILY_CALLS` | server only | optional | Daily cap, default 120 |
| `VOICE_FIXTURE` | server only | optional | Force the offline simulator |

No secret is ever placed in a `NEXT_PUBLIC_*` variable. `.env.local` is gitignored and
excluded from the Docker build context. The offline demo needs no env file at all.

---

## 4. Does it open without keys?

Yes. This is enforced by design:

- `src/lib/env.ts` never throws — it reports empty strings.
- Every page is `force-dynamic`; nothing queries the database during `next build`.
- The welcome screen renders the product and the flow, and states that the Guest Demo
  runs fully offline when no database is configured.
- `npm run build` and CI run with **no** environment variables at all.

**Guest Demo works without any credentials.** When the Supabase service-role key is
absent, `src/lib/env.ts` enables the offline demo and `getShopContext()` returns an
in-memory, Supabase-compatible shop instead of a database client. When all three
Supabase values are present it uses the hosted demo shop as before. Set
`DEMO_OFFLINE=0` to disable the fallback and restore the old disabled-button behaviour.

---

## 5. Architecture

```
Browser
  │  (no secrets, no service-role key)
  ▼
Next.js 15 App Router  ── server actions ──►  Supabase Postgres (RLS)
  │        │                                   ├─ shops / shop_members
  │        └─ /api/voice/*  ──► Sarvam / Gemini └─ products, sales, purchases,
  │                                               expenses, khata_entries,
  │                                               stock_movements, ai_usage
  └─ /api/assistant, /api/export, /api/health
```

- **Money** is stored as integer paise (`bigint`). Quantities are `numeric(12,3)`.
- **Writes** go through atomic Postgres functions: `create_sale`, `create_purchase`,
  `create_expense`, `record_repayment`, `adjust_stock`. Each takes an idempotency key,
  so a double-tapped Confirm button cannot create two bills.
- **Demo isolation**: the hosted demo is one shop with `is_demo = true`, fixed UUID,
  **no owner and no `shop_members` rows**, so RLS hides it from every authenticated user;
  demo traffic goes through server routes that scope the service-role client to that one
  shop. The **offline** demo is a separate module-level store in
  `src/lib/demo-offline/` and never creates a Supabase client at all.
- **Offline demo**: `src/lib/demo-offline/` provides seeded products/customers/history,
  a small PostgREST-compatible query shim, and in-memory implementations of
  `create_sale`, `create_purchase`, `create_expense`, `edit_expense`,
  `record_repayment`, `adjust_stock`, `report_summary` and `reset_demo`. Server pages and
  actions call it through the same interface, so there is no second UI code path.
- **Real users** get their own shop, membership row, and RLS policies
  (`is_shop_member(shop_id)`); the RPCs additionally reject non-members when
  `auth.uid()` is present.
- Charts are hand-rolled SVG — no chart dependency.
- Fonts are loaded with `<link>` so the build never needs network access.

### Database

Two idempotent migrations:

```bash
python scripts/apply-sql.py
```

- `supabase/migrations/0001_init.sql` — 12 tables, indexes, RLS, helper functions, RPCs.
- `supabase/migrations/0002_seed_demo.sql` — `reset_demo()` plus 30 products, 6 customers,
  ~60 days of sales, purchases, expenses and credit history.

`reset_demo()` is executable by `service_role` only; it is not exposed to `anon` or
`authenticated`.

---

## 6. Security review

| Control | Implementation |
| --- | --- |
| Secrets never reach the browser | Service-role/Sarvam/Gemini keys are read only in server modules; no `NEXT_PUBLIC_*` secret exists |
| RLS on every user-data table | 12 tables, policies keyed on `is_shop_member(shop_id)` or ownership |
| Never trust a browser-supplied user id | Every action resolves the shop server-side from the session cookie; ids are re-checked against the shop |
| Demo cannot read real data | Hosted demo shop has no members and is scoped by shop id; the offline demo uses an in-memory client with no network access |
| Demo cannot weaken RLS | RLS is unchanged; the hosted bypass exists only inside server code, and the offline store is never connected to Postgres |
| AI output is untrusted | Extraction is schema-constrained, then mapped against the real catalogue; unknown products are dropped; prices are never invented |
| Confirmation required | No write happens until the user presses Confirm; the draft is editable first |
| Input limits | Transcript ≤ 600 chars, audio ≤ 6 MB, question ≤ 300 chars, note ≤ 300 chars, Zod-validated numbers |
| Idempotency | Unique `(shop_id, idempotency_key)` on sales, purchases, expenses, repayments |
| Export safety | CSV cells are quoted; UTF-8 BOM for Excel |
| Logging | Usage rows store provider, operation, units and cost — never keys or transcripts |

**Known gap to fix before public launch:** rotate the database password and the Gemini
key (the current key uses a non-standard prefix), and replace auto-confirmed signup with
a verified email flow.

---

## 7. AI cost protection

- Hard daily caps per provider (`ai_usage` table, 120/day by default).
- A 10-minute in-memory circuit breaker after a 429/timeout.
- `maxOutputTokens` capped (1024 extraction, 300 answers), temperature 0.1.
- The assistant receives pre-computed facts, not the database.
- Any failure falls back to the deterministic parser or rule-based answer.
- The UI labels every result: `Live AI`, `Simulated`, or `Typed`.

---

## 8. Tests

```bash
npm test        # 20 unit tests
npm run typecheck
npm run build
```

Covered: paise conversion and formatting, IST date ranges, translation completeness,
brand/claim wording, the rule-based parser (Tamil, mixed, credit, unknown product, no
invented price), and quota caps/breaker.

CI (`.github/workflows/ci.yml`) runs typecheck, tests and a **no-secret** build on every
push and pull request.

---

## 9. Three-minute demo script

| Time | Do | Say |
| --- | --- | --- |
| 0:00–0:20 | Welcome screen | "VoiceBook. Your Business. Your Voice. Your Books. Built for shops that keep books in their head." |
| 0:20–0:35 | Try Guest Demo | "No sign-up. A fictional Madurai shop — offline it lives only in memory, so it can never touch a real shop." |
| 0:35–1:10 | Sales → mic → say "ரெண்டு கிலோ பொன்னி அரிசி, ஒரு லிட்டர் தேங்காய் எண்ணெய், அஞ்சு பாக்கெட் பிஸ்கட் — கேஷ்" | "Sarvam transcribes, Gemini maps it to my catalogue." (No keys? Type the same sentence.) |
| 1:10–1:30 | Edit a quantity, change to UPI, press Confirm | "Nothing is saved until I confirm. Every line is editable." |
| 1:30–1:50 | Dashboard | "Sales, expenses, purchases, margin, stock value and credit — all from SQL, not from the model." |
| 1:50–2:15 | Inventory: low stock + expiry | "It warns me before I run out or sell expired stock." |
| 2:15–2:35 | Reports → 30 days → export CSV | "Filters, chart, top products, Excel-ready export." |
| 2:35–2:50 | Ask: "How much credit is outstanding?" | "It answers only from my records, and says so when it can't." |
| 2:50–3:00 | Reset Demo | "One tap restores the sample shop. Ready for the next judge." |

If the mic or an AI key is unavailable, type the order instead (or press **Play sample
utterance** where offered). The flow is identical and the badge says `Typed` / `Offline
matching`. Never claim it was live AI.

---

## 10. Remaining submission tasks

1. Record the 3-minute video with the script above.
2. Push to GitHub, confirm `.env.local` is not in the repo or its history.
3. `.env.local` is optional for judges: send it privately only if you want the hosted demo
   and live AI; the offline demo needs nothing.
4. Rotate the Supabase database password and the Gemini key.
5. Add a repository description, screenshots and the live URL to the README header.
6. Double-check the demo on a clean machine (Docker, no Node installed, no env file).
7. Keep the Supabase project warm until 7 Dec if you are demoing the hosted path
   (a daily `/api/health` cron is enough).

---

## 11. Project layout

```
src/app/            pages, server actions, API routes
src/components/     UI (shell, forms, charts, logo)
src/lib/            env, supabase clients, money, i18n, shop context
src/lib/ai/         parser, Gemini, Sarvam, quota
src/lib/demo-offline/  seeded in-memory shop, query shim and RPCs for Guest Demo
supabase/           migrations + demo seed
scripts/            migration runner, setup verifier
tests/              unit tests
Dockerfile          standalone production image
docker-compose.yaml one-command run
```
