# HANDOFF

## Task 0 result: connect-ready repo

**Env names (lib/env.js, new).** `supabaseUrl()`, `supabaseKey()` (reads `SUPABASE_SECRET_KEY`, falls back to `SUPABASE_SERVICE_ROLE_KEY`) and `siteUrl()` (`NEXT_PUBLIC_SITE_URL`, else `https://$VERCEL_PROJECT_PRODUCTION_URL`, trailing slash removed). The Vercel variable is an optional fallback only; not verified against a live deployment.

**Files changed:** `lib/supabase.js` (clear error if not configured), `app/api/staff/login/route.js` (checks and messages), `app/api/health/route.js` (reports which key variable is set and its type, never values), `app/api/bookings/route.js` and `lib/email.js` (use `siteUrl()`), `scripts/create-admin.mjs` (inline fallback), `.env.example`, `README.md`. No UI files changed. No Chapa, booking or payment logic changed.

**Migrations.** `supabase/schema.sql` moved to `supabase/migrations/20261209120000_init_schema.sql`, byte-identical (checked with diff). Re-run safety reviewed: every create uses `if not exists` / `or replace` / `on conflict do nothing`; the only other statements are `alter table ... enable row level security` (safe to repeat) and an insert inside a function. Nothing unsafe found. `supabase/config.toml` contains only `project_id`. `supabase/.gitignore` added.

**Not done / unsure.** Nothing was run against a database, and `npm install`/build were not run (syntax of every edited JS file was checked with `node --check` only). The production branch name for the Supabase GitHub integration must match the repo default branch (probably `master`).

**Rule for later tasks.** Database changes are new files in `supabase/migrations/` named `<YYYYMMDDHHMMSS>_<name>.sql`; never edit one already pushed.

## Task A result: verify.et instead of Chapa

**Removed:** `lib/chapa.js`, `app/api/chapa/webhook`, the Chapa text in README/.env.example/i18n, the 10-minute text in the "late" email. The old `bookings.checkout_url` column is left in the database, unused.

**Flow now.** `POST /api/bookings` only creates the held booking and returns its reference; the guest lands on `/booking/<ref>?e=<email>`, which shows the guest house's accounts (copy buttons), a bank picker and a receipt field. `POST /api/bookings/pay` calls `submitReceipt` (lib/payments.js), which calls `verifyReceipt` (lib/verifyet.js). The booking is confirmed (existing `confirm_booking`, payment method = the bank id) only if verify.et says success AND currency is ETB AND amount >= total AND `settlementAccountMatch.matched` AND the receipt time is not older than the booking (10 min skew) AND the receipt was not used before. Overpayment confirms and adds a note. Max 5 failed attempts per booking. Late payments after the hold still go through `confirm_booking` (refund flagged if the room is gone).

**Database** (`supabase/migrations/20261210090000_verify_et_payments.sql`, safe to re-run): `verify_keys`, `verify_log`, `payment_attempts`, `payment_receipts` (unique per bank + lower(reference)), functions `refresh_verify_keys`, `take_verify_key`, `complete_verify_request`, `mark_verify_key`.

**Key pool.** Admin > Payments: add several keys (encrypted AES-256-GCM with `SETTINGS_ENCRYPTION_KEY` or else `JWT_SECRET`; only the last 4 characters are ever shown). First active key with credits is used until used up, then the next. A key resets to its quota (200) 30 days after its first use (checked whenever a key is picked or the list is opened, no cron). 402 marks a key used up, 401/403 turns it off, then the next key is tried. A credit is counted once per verify.et requestId, only for completed answers. Email to the contact address when the total reaches 20 and 0. Receiving accounts are saved in `settings.payment_accounts` (admin only).

**Security fixes.** `/api/health` is public only as a short status; details need an admin session. `JWT_SECRET` has no built-in fallback in production (staff cookies, QR codes, key encryption); login says so clearly.

**Checks run.** `next build` passes (scratch copy, dummy env). 22 logic checks pass against a fake database and fake verify.et (failover on 402/401, 202 polling, every rejection rule, reuse, attempt cap, bodies per bank). Both migrations ran twice on PGlite (Postgres) and the key rotation, 30-day reset, once-per-request counting and receipt uniqueness were tested there. NOT tested: a real verify.et call (no key), real Supabase, the screens in a browser.

**Unsure / for the owner to confirm with verify.et.**
- Whether "not found" or failed checks use a credit. We only count completed 200 answers.
- Whether the status endpoint plus a repeat POST with the same Idempotency-Key returns the full result after a 202 (docs imply it; unverified).
- Whether some banks omit the receiver account on the receipt: then `settlementAccountMatch.matched` is false and the payment is refused until the manual-approval task (A2) exists.
- Using several accounts to stretch a monthly allowance may be limited by verify.et's terms.
- For `cbebirr` the "phone number" field is passed as `phone`; the docs do not say whose number it must be.

**Not done (next).** A2: manual admin approval when verify.et fails. Reception form does not verify receipts yet.
