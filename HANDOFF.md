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

## Task D result: staff pages

**What changed (no feature removed).** `StaffShell`: loading skeleton, header with "name · role" chip, ghost sign-out button, nav pills with the active page marked. Login: centred branded card, show/hide password, error announced as an alert, link back to the website. Reception: stats row (arrivals, departures, guests in house, rooms free tonight; all derived from the data already loaded), arrivals/departures as cards (Paid / Collect chips) instead of a table, QR result as a large green / amber / red verdict card with a big icon, scanner with a corner frame, calendar with weekday + day number, today highlighted, weekends tinted, hover on free cells, and a colour key. Admin: bookings table shows status chips; tab bar scrolls sideways on phones. Tables in admin (bookings, room types, rooms, staff) and the reception free-rooms table carry `data-label` on each cell and the `stack` class, so on screens under 700px each row turns into a labelled card. Dialogs rise from the bottom on phones; buttons and inputs are at least 44px tall on touch screens. Staff text stays English (as before). New CSS block "Staff screens (Task D)" at the end of `app/globals.css`.

**Checks run.** `next build` passes without warnings. 16 simulated-browser checks (jsdom + React, fake server) for login (toggle, credentials, redirect to /admin, wrong password alert), reception (header, stats 2/1/2/1, arrival cards with Paid/Collect, Check in sends the right PATCH, calendar heads/today/weekend/legend, booking cells, free cell opens the booking form, free-rooms table labels, QR verdicts ok/early/invalid with the right buttons and Clear) and admin (labelled cells, status chip, "Payments to check" badge and checks-left chip, review card actions, key pool). All earlier suites still pass: 10 guest UI, 22 payment logic, 12 review logic, and the three migrations on Postgres (PGlite). NOT done: no real browser, so the look, touch behaviour, the camera scanner and the bottom-sheet dialogs are unchecked by eye; nothing ran against the real server.

**Not in this task.** Task E: photos and logo slots. Task F: final check.

## Task E result: logo and photo slots

**No photos were provided, so the slots are built and empty.** Upload in Admin > Settings > Brand and photos. Until then the site shows the gradient hero, room placeholders and no gallery.

**Added.** Settings `logo`, `logo_show_name` (default true), `gallery` (max 8) with a Brand and photos card in the admin Settings (logo PNG at 640 px, home photo at 2200 px, gallery photos at 1800 px; hints; the gallery upload locks at 8). Header shows the logo (name beside it, or hidden visually but kept as the link's label); the staff login shows the logo; the logo is also the favicon and apple icon; the home photo (or logo) is the social-share image (`openGraph`). Home gallery section with `components/PhotoGrid.js`: frosted photo tiles (first one large), lightbox with focus on Close, arrow keys, Esc, backdrop click, counter, scroll lock and focus returning to the tile; "Gallery" menu link only when photos exist. Lazy loading on gallery and room images. Strings `nav_gallery`, `gallery_title`, `lb_close`, `lb_prev`, `lb_next` in en/am/om (in TRANSLATION_REVIEW.md). Hero URL is now written as `url("...")`.

**Security.** New `lib/images.js`. The upload route no longer trusts the browser's file type: it reads the first bytes and accepts only real JPEG, PNG or WebP, stores them with that type and extension (an SVG could carry a script), allows only the folders rooms, site, brand, gallery and keeps the 4 MB limit. Settings only accept picture URLs that point to our own public "rooms" bucket (no external hosts, no quotes or brackets that could break the CSS), and the gallery is capped at 8.

**Checks run.** `next build` passes without warnings. 9 checks for the image helpers and the real upload and settings routes (fake database): sniffing, URL rules, refused external or oversize input, PNG sent as jpeg stored as PNG, unknown folder falls back, WebP and gallery folder, photos removable, other settings untouched. 8 simulated-browser checks: header with no logo / logo + name / logo only, gallery link only with photos, login logo, gallery grid, hero URL, lightbox (open, focus, arrows wrap, Esc, scroll lock, focus return, Close, backdrop, single photo has no arrows), no gallery when empty, admin cards with hints and the 8/8 lock, removing the logo and saving. Earlier suites re-run: guest UI 10, staff UI 16, payments 22, reviews 12, three migrations on Postgres. NOT done: no real browser (look, touch, real photos), the actual file upload from a phone, the favicon and share image in a real chat.

**Left.** Task F: final check (a last read of all pages, README accuracy, a clean install and build).

## Task F result: final check and hardening

**Dependencies (important).** `npm audit` showed many known problems in Next.js 14, and no 14.x release (even the newest, 14.2.35) fixes them; the fixes are in 15.5 and later. The app now uses **Next 15.5.29 with React 19.1.10**, plus an `overrides` entry for the build-time PostCSS (`^8.5.23`). `npm audit --omit=dev` now reports **0 vulnerabilities**. `package-lock.json` is included (there was none before, so Vercel would have installed whatever versions were newest that day) and `engines` requires Node 20.9 or newer. Code changes for Next 15: `await cookies()` in `lib/auth.js` and `await params` in the six `[id]` route files (both also work on Next 14). No other code needed changing; `next build` passes without warnings from a clean `npm ci`.

**Hardening added.** Staff sign-in throttle (migration `20261213090000_login_throttle.sql`, table `login_attempts`): 8 failures per email or 40 per address in 15 minutes gives a 429; successful sign-in clears that email; if the table is missing the check is skipped so nobody is locked out. Security headers and `Cache-Control: no-store` on API routes (`next.config.mjs`), `poweredByHeader` off, image optimizer off (the site does not use `next/image`). `/api/admin/verify-keys` now picks the fields it returns one by one, so the stored encrypted key can never leave the server even if the query changes.

**Review results.** All 29 API routes listed with their guard: every `/api/admin/*` requires an admin, every `/api/staff/*` a signed-in staff member, the rest are public by design (availability, settings, booking create / lookup / cancel / pay / review, QR image, health). Translation keys: every key used on screen exists in English, Amharic and Afaan Oromo; one unused string removed. No Chapa, schema.sql, built-in secret or debug output left (the only Chapa mention is a comment in an old migration, which must not be edited).

**Checks run (final code).** Clean `npm ci` + audit + `next build`. 83 logic and screen checks: payments 22, reviews 12, images and upload 9, sign-in throttle 6, guest screens 10, staff screens 16, photo screens 8. Both migration suites on Postgres (PGlite): 11 + 9 checks, all four migrations applied twice without error. **End-to-end smoke test: 26 checks against the real production server (`next start`) with a mock Supabase**: pages served, security headers, anonymous refusal, sign-in, HttpOnly Secure cookie, role checks (403 for a receptionist), the stored key never returned, dynamic `[id]` routes on Next 15, settings validation, the 429 throttle.

**NOT verified (needs your real accounts / a browser).** Anything against the real Supabase (migrations through the GitHub integration, storage upload and signed links, emails) or the real verify.et service (billing of failed checks, the "queued" answer, banks that hide the receiver account). How the pages look and feel in a real browser and on phones, the camera scanner, touch behaviour, and uploads from a phone. Server logs on Vercel. Follow LAUNCH-CHECKLIST.md step 6 before opening to guests.

**Known leftovers.** Staff screens are English only. The Amharic and Afaan Oromo text is AI-written and needs a native reader (TRANSLATION_REVIEW.md). Receptionists cannot open Payments to check. The reception form does not check receipts with verify.et. A guest can look up a booking with its reference plus email; there is no rate limit on that lookup or on the pay endpoint (the pay endpoint is limited to 5 failed tries per booking).
