# HANDOFF

## Task 0 result: connect-ready repo

**Env names (lib/env.js, new).** `supabaseUrl()`, `supabaseKey()` (reads `SUPABASE_SECRET_KEY`, falls back to `SUPABASE_SERVICE_ROLE_KEY`) and `siteUrl()` (`NEXT_PUBLIC_SITE_URL`, else `https://$VERCEL_PROJECT_PRODUCTION_URL`, trailing slash removed). The Vercel variable is an optional fallback only; not verified against a live deployment.

**Files changed:** `lib/supabase.js` (clear error if not configured), `app/api/staff/login/route.js` (checks and messages), `app/api/health/route.js` (reports which key variable is set and its type, never values), `app/api/bookings/route.js` and `lib/email.js` (use `siteUrl()`), `scripts/create-admin.mjs` (inline fallback), `.env.example`, `README.md`. No UI files changed. No Chapa, booking or payment logic changed.

**Migrations.** `supabase/schema.sql` moved to `supabase/migrations/20261209120000_init_schema.sql`, byte-identical (checked with diff). Re-run safety reviewed: every create uses `if not exists` / `or replace` / `on conflict do nothing`; the only other statements are `alter table ... enable row level security` (safe to repeat) and an insert inside a function. Nothing unsafe found. `supabase/config.toml` contains only `project_id`. `supabase/.gitignore` added.

**Not done / unsure.** Nothing was run against a database, and `npm install`/build were not run (syntax of every edited JS file was checked with `node --check` only). The production branch name for the Supabase GitHub integration must match the repo default branch (probably `master`).

**Rule for later tasks.** Database changes are new files in `supabase/migrations/` named `<YYYYMMDDHHMMSS>_<name>.sql`; never edit one already pushed.
