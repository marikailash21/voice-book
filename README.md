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
| Guest Demo: no sign-up, fictional shop, Reset Demo, Exit Demo, RLS-isolated | ✅ |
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

---

## 2. Run it

### Option A — Docker (recommended for judges)

```bash
docker compose --env-file .env.local up --build
```

Open <http://localhost:3000>, press **Try Guest Demo**.

- With `.env.local` present, the demo uses the owner's Supabase project. Nothing to create.
- Without any env file, `docker compose up --build` still starts and shows the welcome
  screen (the demo button is disabled and the reason is displayed).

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

1. Open **Sales** and choose **Voice**.
2. Speak a short order, for example: “two kilos of rice and one litre of milk, UPI.”
3. Review the matched products and quantities. Use **Replay bill** to hear item prices and the total.
4. Add the customer name if needed, choose Cash, UPI, or COD / Credit, then confirm the sale.
5. The saved receipt shows the shop, customer, timestamp, item prices, payment method, and total. Choose **Download PDF** and use the browser’s **Save as PDF** option.
6. Check **Sales** history and **Products** to see the transaction and adjusted stock.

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
| `NEXT_PUBLIC_SUPABASE_URL` | public | for DB features | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | public | for DB features | Browser/server anon key, protected by RLS |
| `SUPABASE_SERVICE_ROLE_KEY` | **server only** | for Guest Demo | Scoped demo reads/writes + signup admin call |
| `SUPABASE_DB_URL` | server/CLI only | migrations only | Postgres pooler URL, port **5432** |
| `GEMINI_API_KEY` | **server only** | optional | Sale extraction + question answering |
| `SARVAM_API_KEY` | **server only** | optional | Tamil speech-to-text and text-to-speech |
| `SARVAM_DAILY_CALLS` | server only | optional | Daily cap, default 120 |
| `GEMINI_DAILY_CALLS` | server only | optional | Daily cap, default 120 |
| `VOICE_FIXTURE` | server only | optional | Force the offline simulator |

No secret is ever placed in a `NEXT_PUBLIC_*` variable. `.env.local` is gitignored and
excluded from the Docker build context. The owner sends it to judges privately.

---

## 4. Does it open without keys?

Yes. This is enforced by design:

- `src/lib/env.ts` never throws — it reports empty strings.
- Every page is `force-dynamic`; nothing queries the database during `next build`.
- The welcome screen renders the product, the flow, and a clear
  "Database not configured" notice.
- `npm run build` and CI run with **no** environment variables at all.

The one thing that needs credentials is the Guest Demo itself, because it reads and
writes the shared demo shop.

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
- **Demo isolation**: one shop with `is_demo = true`, fixed UUID, **no owner and no
  `shop_members` rows**. RLS therefore hides it from every authenticated user. All demo
  traffic goes through server routes that scope the service-role client to that one shop.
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
| Demo cannot read real data | Demo shop has no members; the demo client is a server-only service-role client filtered by that shop id |
| Demo cannot weaken RLS | RLS is unchanged; demo bypass exists only inside server code |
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
| 0:20–0:35 | Try Guest Demo | "No sign-up. A fictional Madurai shop, isolated by RLS — this can never touch a real shop." |
| 0:35–1:10 | Sales → mic → say "ரெண்டு கிலோ பொன்னி அரிசி, ஒரு லிட்டர் தேங்காய் எண்ணெய், அஞ்சு பாக்கெட் பிஸ்கட் — கேஷ்" | "Sarvam transcribes, Gemini maps it to my catalogue." |
| 1:10–1:30 | Edit a quantity, change to UPI, press Confirm | "Nothing is saved until I confirm. Every line is editable." |
| 1:30–1:50 | Dashboard | "Sales, expenses, purchases, margin, stock value and credit — all from SQL, not from the model." |
| 1:50–2:15 | Inventory: low stock + expiry | "It warns me before I run out or sell expired stock." |
| 2:15–2:35 | Reports → 30 days → export CSV | "Filters, chart, top products, Excel-ready export." |
| 2:35–2:50 | Ask: "How much credit is outstanding?" | "It answers only from my records, and says so when it can't." |
| 2:50–3:00 | Reset Demo | "One tap restores the sample shop. Ready for the next judge." |

If the mic or an AI key is unavailable, press **Play sample utterance** — the flow is
identical and the badge says `Simulated`. Never claim it was live AI.

---

## 10. Remaining submission tasks

1. Record the 3-minute video with the script above.
2. Push to GitHub, confirm `.env.local` is not in the repo or its history.
3. Send the real `.env.local` to judges privately with the exact Docker command.
4. Rotate the Supabase database password and the Gemini key.
5. Add a repository description, screenshots and the live URL to the README header.
6. Double-check the demo on a clean machine (Docker, no Node installed).
7. Keep the Supabase project warm until 7 Dec (a daily `/api/health` cron is enough).

---

## 11. Project layout

```
src/app/            pages, server actions, API routes
src/components/     UI (shell, forms, charts, logo)
src/lib/            env, supabase clients, money, i18n, shop context
src/lib/ai/         parser, Gemini, Sarvam, quota
supabase/           migrations + demo seed
scripts/            migration runner, setup verifier
tests/              unit tests
Dockerfile          standalone production image
docker-compose.yaml one-command run
```
