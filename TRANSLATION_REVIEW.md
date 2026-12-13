# Translation review (Task A)

The Amharic and Afaan Oromo text below was written by an AI and has not been checked by a native speaker. Please have each line read before launch. English is the reference.

Keys: `pay_now`, `payment_note`, `pay_title`, `pay_step1`, `pay_account`, `pay_holder`, `copy`, `copied`, `pay_step2`, `pay_bank`, `pay_choose`, `pay_reference`, `pay_submit`, `pay_checking`, `pay_no_accounts`, `pay_expired_note`, `pay_amount_note` (in `lib/i18n.js`, `am` and `om` blocks).

Also (Task A2): `status_payment_review`, `review_wait`, `review_help`, `review_note`, `review_photo`, `review_send`, `review_sending`.

Also (Task C): `step_details`, `step_payment`, `step_done`, `find_help`, `amenities_title`.

Also (Task E): `nav_gallery`, `gallery_title`, `lb_close`, `lb_prev`, `lb_next`.

Points to check:
- "receipt number" / "transaction number": the exact word people use for a Telebirr or bank receipt.
- "wallet" in Afaan Oromo (`Wallet` is used as a loan word).
- Bank names (Telebirr, CBE, ...) are shown in English everywhere on purpose; they come from `lib/banks.js`.
- Messages from the server (for example "This receipt was already used") and the whole admin screen are English only, as before.
