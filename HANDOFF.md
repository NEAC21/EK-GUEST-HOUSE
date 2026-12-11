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

**Not done (next).** Reception form does not verify receipts yet. (A2 below is now done.)

## Task A2 result: manual approval when verify.et fails

**Migration** `20261210120000_payment_review.sql` (safe to re-run): booking status `payment_review`; table `payment_reviews` (one open review per booking); private storage bucket `receipts`; `is_room_busy` and `confirm_booking` replaced so a booking under review holds its room until `hold_expires_at` and can still be confirmed; new functions `start_payment_review` and `reject_payment_review` (both take the same advisory lock as booking creation).

**Triggers.** (1) Automatic: if `verifyReceipt` returns `unavailable` (down, timeout, rate limit, queued too long, no credits on any key), `submitReceipt` calls `queueReview` and the guest sees "payment being checked". (2) Guest choice: after any failed attempt the guest sees "Send to the guest house" with an optional note and receipt photo (`POST /api/bookings/review`, max 5 sends per booking, photo JPG/PNG/WebP up to 4 MB, compressed in the browser). A review holds the room for `review_hold_hours` (Settings, default 12). Expiry follows the normal rule: after it the room is free again, but the review stays open and approving it still works (if the room was taken, `confirm_booking` cancels and flags a full refund).

**Admin.** New tab "Payments to check" (badge with the open count, polled every minute). Per item: guest, dates, expected total, bank, receipt number the guest typed, why it is there, the guest's note and photo (signed link valid 15 minutes). Actions: *Re-check with verify.et* (uses a check; confirms by itself if every rule passes), *Approve* (confirms; payment method saved as `<bank>-manual`; the receipt number is locked so it cannot be reused; refused with 409 if the number was already used for another booking), *Reject, let guest retry* (booking back to pending with a new `hold_minutes` hold, or expired if the room was taken meanwhile), *Reject and cancel booking*. A reason is required and is emailed to the guest. Last 15 decisions are listed with who decided. Admin only. Staff cancelling a booking closes its open review.

**Emails.** Guest: "We are checking your payment", "We could not confirm your payment (reason)". Admin (contact email in Settings): "Payment to check: <ref>".

**Checks run.** `next build` passes. 22 + 12 logic checks (fake database/verify.et) including: verify.et down goes to review, repeat submit ignored, approve/reject/recheck paths, duplicate receipt refused, short payment refused on re-check. All three migrations ran twice on Postgres (PGlite) and the state functions were tested: hold while under review, release after the hold, late approval with room taken (refund due), reject retry/cancel, one open review per booking, private bucket, status constraint. NOT tested: real verify.et, real Supabase storage upload and signed links, screens in a browser, emails.

**Unsure.** Photo upload to Supabase Storage and signed links use the standard supabase-js calls but were only tested with a stub. Receptionists cannot see or open the review queue (admin only). Reception booking form still has no receipt check.

## Task B result: glass design system

**What changed.** `app/globals.css` fully rewritten (same class names, so every page and staff screen picks up the new look; no page logic changed). New `lib/theme.js`; `app/layout.js` now writes the colour variables from it and sets `theme-color`. `components/SiteChrome.js`: sticky glass header, active-link state, skip link, content wrapped in `<main id="main">`. `components/StaffShell.js`: active-link state. `app/admin/page.js`: two hard-coded light colours replaced with theme variables.

**Design.** Dark brand-tinted backdrop with soft glows (fixed layer behind everything); frosted-glass cards, header, footer, dock, room cards; gradient accent buttons (`.btn`, `.btn.gold`), glass secondary (`.btn.ghost`), danger; tinted status chips; staff tables/stat tiles/calendar on a denser panel with less blur; calendar cells use solid colours; modal on a stronger scrim. Rise animation on hero/rooms/section titles, hover lift on room cards and buttons.

**Colours.** `themeVars()` derives deep background, glow, and a readable accent from the admin's two hex colours (accent lightened until contrast >= 4.5/6 on the brightest glow, button text chosen dark or white by contrast). Computed worst-case contrast for six colour pairs including extreme ones (white/black/red/green): body text 6.0 to 7.8, muted text 4.3 to 5.6, button text 9 to 17, status colours 5.6 to 7.9 (all against the brightest glow plus a glass panel). The default gold is therefore a lighter gold than before.

**Fallbacks.** Lighter blur under 640px; solid panels where `backdrop-filter` is unsupported; solid panels under `prefers-reduced-transparency`; stronger borders under `prefers-contrast: more`; no animation or transitions under `prefers-reduced-motion`.

**Checks run.** `next build` passes with no CSS warnings. NOT done: I could not open the site in a browser here (no browser available), so the look has not been checked by eye and mobile layouts are unverified. A standalone `glass-preview.html` (same CSS, sample markup) is delivered separately to look at without deploying.

**Not in this task (next).** Task C: page-level polish for guest pages (home, booking, payment, my booking, QR). Task D: staff pages. Task E: photo slots (hero, ambience, rooms) and logo.

## Task C result: guest pages

**What changed (no feature removed).** New `components/Steps.js` (progress: details, payment, confirmed). Home: hero chips with address and check-in time (only shown when set), strip of the amenities that really exist on the room types, shimmer placeholders while rooms load, contact card with icons. Book page: steps (step 1), shimmer loading, sticky price summary. Lookup page: one help line, full-width button. Booking page: steps (step 2 while paying or under review, step 3 once confirmed, none when cancelled), hold countdown as a progress bar (turns amber under 20%), summary in a grid, payment accounts as tappable cards with a copy button instead of a table, QR in a glowing card. New CSS block "Guest pages (Task C)" at the end of `app/globals.css`. New strings `step_details`, `step_payment`, `step_done`, `find_help`, `amenities_title` in en/am/om (also listed in TRANSLATION_REVIEW.md).

**Not invented.** No marketing text or feature claims were added: everything shown comes from Settings, room types or the booking.

**Checks run.** `next build` passes without warnings. 10 simulated-browser checks (jsdom + React, fake server): home renders hero chips, amenity strip, room card and contact icons; lookup page; book page sends the booking with the right fields and goes to the booking page; booking page shows steps, a 50% hold bar and both accounts for a pending booking; paying sends bank + receipt and shows the error, then the "send to the guest house" box appears; sending it posts the form data and switches the page to "being checked"; confirmed shows step 3 and the QR card without the payment form; cancelled shows no steps or form; expired shows the late-payment note and the form. NOT done: no real browser was available, so the visual result and mobile layout are unchecked by eye (see glass-preview.html), and nothing ran against the real server.
