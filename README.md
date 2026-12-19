# REST Guest House – online booking

Next.js 15 (React 19) + Supabase (database and photo storage) + payment checks by verify.et. Needs Node 20 or newer.
One app, three parts:

| Part | Address | Who |
|---|---|---|
| Public website, 3 languages (English, አማርኛ, Afaan Oromo) | `/` | Guests |
| Reception desk | `/reception` | Receptionist and admin |
| Admin | `/admin` | Admin only |
| Staff sign-in | `/staff/login` | Staff |

## 1. Supabase
1. Create a project at supabase.com.
2. The database lives in `supabase/migrations/`. Once the Supabase **GitHub integration** is connected (Project settings → Integrations → GitHub, with *Deploy to production* on and your default branch as the production branch), every migration pushed to that branch is applied automatically. The first one creates the tables, the double-booking protection and the public `rooms` photo bucket.
   - Not connected yet? Open SQL Editor → New query, paste each file from `supabase/migrations/` in order, and Run.
   - Database changes are always **new** files named `<YYYYMMDDHHMMSS>_<name>.sql`. Never edit a migration that was already pushed.
3. Project settings → API: copy the project URL and the **secret** key (older projects: the **service_role** key) for local use.

## 2. Run locally
```bash
npm ci                          # installs the exact versions in package-lock.json
cp .env.example .env.local      # fill in the values
npm run create-admin            # creates the first admin from ADMIN_EMAIL / ADMIN_PASSWORD
npm run dev
```
Open http://localhost:3000/staff/login, sign in, then in **Admin**:
1. Settings → name, phone, address, colors, check-in/out times, refund rules, home photo.
2. Room types → name (3 languages), price, guests, amenities, photos.
3. Rooms → add each physical room number and choose its type.

## 3. Payments (verify.et)
Guests pay from their own Telebirr or bank app straight to your account, then type the receipt number. The site asks [verify.et](https://verify.et) whether that receipt is real and was paid to your account.
1. Sign in at `/staff/login`, open **Admin → Payments**.
2. **Where guests send their payment:** add each bank or wallet you accept, with the account (or phone) number and holder name. Use a phone number for Telebirr, M-Pesa and CBE Birr.
3. **verify.et API keys:** paste a key and press *Add key*. You can add several. The first key is used until its 200 checks are used up, then the next. A key's checks reset 30 days after its first use. Keys are stored encrypted and never shown again.
4. A booking is confirmed only if verify.et says the payment succeeded, the amount is at least the total, it went to one of your accounts, it is newer than the booking, and the receipt was not used before.
5. **When verify.et cannot answer** (down, timeout, no checks left on any key) the payment details go to **Admin → Payments to check** automatically, the room stays held (default 12 hours, set in Settings), and you get an email. If verify.et says a receipt is wrong, the guest sees why and can press "Send to the guest house" (with an optional receipt photo, stored in a private bucket).
6. In **Payments to check** you can *Re-check with verify.et* (uses one check and confirms by itself if all is fine), **Approve** (only after you saw the money arrive), or **Reject** (the guest can retry, or the booking is cancelled). Every decision is saved with your name.
- `JWT_SECRET` is required in production. It also encrypts the saved keys: if you change it, enter the keys again.

## 4. Deploy
- Push to GitHub → import in **Vercel**. Connect the **Vercel integration in Supabase** (organization Integrations → Vercel → Add project connection) so `SUPABASE_URL` and `SUPABASE_SECRET_KEY` are added for you. Add the other variables from `.env.example` once by hand (`JWT_SECRET`, and the email keys if you use email). `NEXT_PUBLIC_SITE_URL` is optional: without it the Vercel production address is used.
- The backend runs inside the same Vercel app (API routes), so a separate Render server is not needed.

## How it works
- Guest picks dates → system finds a free room of that type → booking is held for 30 minutes (admin can change) → guest pays from their own app and enters the receipt number → verify.et checks it → confirmed + email.
- Unpaid holds expire automatically. A guest can still submit a receipt after the hold ended. If the room is gone, the booking is cancelled and a full refund is flagged for the admin.
- Cancel: 80% refund if at least 48 hours before check-in (admin can change). Refunds are paid by the guest house outside the website; the admin marks them paid in **Admin → Bookings**.
- Reception payments: cash, Telebirr, bank transfer, POS or pay at check-in, with a receipt number.
- Emails are sent with Resend (`RESEND_API_KEY`, `EMAIL_FROM`). Without a key, bookings still work and no email is sent.

## Check-in QR code
- After payment the guest gets a QR code on their booking page and in the confirmation email.
- At reception: open `/reception` → **Verify guest QR code** → **Scan QR with camera** (the browser asks for camera permission; HTTPS is required, Vercel has it). The screen turns green when the booking is valid and paid, amber for a wrong date, red for cancelled, unpaid or fake codes. Press **Check in guest** to finish.
- If the camera is not available, type the code or the booking reference and press **Verify**.
- The code is signed with `JWT_SECRET`. If you change `JWT_SECRET`, old QR codes stop working, so keep it the same.
- After updating the code, run `npm ci`.

## Design (glass theme)
- All styling is in `app/globals.css` (plain CSS, no extra libraries). Pages keep their class names, so the whole site and the staff screens share one look.
- `lib/theme.js` turns the two colours chosen in **Admin → Settings** into the page colours: the background is always a dark version of the brand colour, and the accent is lightened automatically so text stays readable, whatever hex you pick.
- Frosted-glass panels need something behind them: without a photo the hero shows a coloured gradient. Photos set in Settings (home page photo, room photos) appear in their slots.
- Staff tables use a denser, less blurry panel. On phones the blur is lighter; browsers without blur support, and people who ask for reduced transparency or reduced motion, get solid panels and no animation.

## Logo and photos
Everything is uploaded in **Admin → Settings → Brand and photos** (pictures are resized in the browser first, so phone photos are fine; JPG, PNG or WebP):
- **Logo:** shown in the header and on the staff sign-in page, and used as the browser tab icon. A PNG with a transparent background works best. You can choose to show the guest house name next to it.
- **Home page photo:** the wide picture behind the title (at least 1600 px across). It is also the picture shown when the site link is shared in a chat.
- **Gallery:** up to 8 photos shown on the home page; tap one to open it large. The first is shown bigger. With no photos the section and its menu link are hidden.
- **Room photos:** added per room type in Admin → Room types.
Only pictures uploaded this way are accepted. The upload checks what the file really is, so SVG or other files renamed as pictures are refused.

## Security notes
- Staff sign-in is limited: 8 wrong passwords for one email, or 40 from one address, lock sign-in for 15 minutes.
- Staff cookies are HttpOnly, SameSite and (in production) Secure; they last 12 hours.
- Receipt photos are in a private bucket and are shown to the admin through links that expire after 15 minutes. Room, logo and gallery pictures are public.
- verify.et API keys are stored encrypted and are never sent to the browser (only the last 4 characters).
- Every page sends `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff` and a restrictive `Permissions-Policy` (camera only for this site, for the QR scanner); API answers are never cached.
- `/api/health` shows only a short status to visitors; details need an admin sign-in.
- Dependencies are pinned by `package-lock.json`. Run `npm audit --omit=dev` now and then; the last run (see HANDOFF.md) found nothing.

See `LAUNCH-CHECKLIST.md` for the steps to go live and the tests to do first.
