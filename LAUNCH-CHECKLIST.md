# Launch checklist

Tick each line in order. Nothing here has been run against your real Supabase or verify.et account yet, so the tests in step 6 matter.

## 1. Code and database
- [ ] Push this folder to GitHub (the branch must match the production branch in the Supabase integration; the default is probably `master`).
- [ ] Supabase → Database → Migrations lists all four files (`init_schema`, `verify_et_payments`, `payment_review`, `login_throttle`). If not, paste them in order into the SQL Editor.
- [ ] Storage has two buckets: `rooms` (public) and `receipts` (private).

## 2. Vercel
- [ ] Supabase integration connected (or add `SUPABASE_URL` and `SUPABASE_SECRET_KEY` by hand).
- [ ] `JWT_SECRET` added: a random string of 40+ characters. Never change it later without re-entering the verify.et keys (it encrypts them) and knowing old QR codes stop working.
- [ ] Optional: `RESEND_API_KEY` and `EMAIL_FROM` for emails; `NEXT_PUBLIC_SITE_URL` if you use your own domain.
- [ ] Redeploy, then open `/api/health`: it should say `"ok": true`.

## 3. First admin
- [ ] On your computer: `npm ci`, create `.env.local` with the Supabase values and `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, run `npm run create-admin` once, then delete the password from the file.
- [ ] Sign in at `/staff/login`.

## 4. Set up the guest house (Admin)
- [ ] Settings: name, tagline, phone, email (the email gets payment alerts), address, map link, colours, times, refund rules, hold times.
- [ ] Settings → Brand and photos: logo, home photo, gallery.
- [ ] Room types (3 languages, price, photos) and Rooms.
- [ ] Staff: add receptionists.
- [ ] Payments: add your receiving accounts (exact numbers) and at least one verify.et key.

## 5. Check the look
- [ ] Open the site on a phone and on a computer: home, booking, payment, my booking, reception, admin. Tell the developer anything that looks off.
- [ ] Switch the three languages. Have a native speaker read `TRANSLATION_REVIEW.md`.

## 6. Test the money flow with small real payments
- [ ] Book a cheap room, pay with Telebirr, enter the receipt number. Expect: confirmed, email, QR code.
- [ ] Try the same receipt for a second booking. Expect: refused ("already used").
- [ ] Try a wrong receipt number. Expect: an error and a "Send to the guest house" box.
- [ ] Send that to the guest house. Expect: "being checked", an email to you, an item in Payments to check.
- [ ] Approve it, then reject another one. Expect: confirmation or reason emails.
- [ ] Turn the only verify.et key off, make a booking and pay. Expect: it goes to Payments to check automatically. Turn the key back on.
- [ ] Reception: scan the QR code, check in, check out.
- [ ] Cancel a booking and check the refund amount.

## 7. After launch
- [ ] Check Payments to check every day.
- [ ] Watch the "checks left" number at the top of Admin; add a key before it runs out.
- [ ] Run `npm audit --omit=dev` monthly and update when it reports problems.
