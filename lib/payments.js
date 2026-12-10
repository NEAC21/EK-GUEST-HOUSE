import crypto from 'node:crypto';
import { db } from './supabase';
import { getSettings } from './settings';
import { notify } from './email';
import { fail } from './http';
import { BANKS } from './banks';
import { verifyReceipt } from './verifyet';

const MAX_ATTEMPTS = 5;
const SKEW_MS = 10 * 60 * 1000;

const logAttempt = (bookingId, bank, reference, outcome, reason) =>
  db().from('payment_attempts').insert({ booking_id: bookingId, bank, reference, outcome, reason: reason ? String(reason).slice(0, 300) : null });

// The guest says "I paid with <bank>, my receipt number is <reference>".
// We ask verify.et and confirm the booking only if every check passes.
export async function submitReceipt({ ref, bank, reference, extra }) {
  const { data: b } = await db().from('bookings').select('*').eq('reference', ref).maybeSingle();
  if (!b) fail(404, 'Booking not found.');
  if (!['pending', 'expired'].includes(b.status)) return b;

  const s = await getSettings();
  const acct = (s.payment_accounts || []).find((a) => a.bank === bank);
  if (!BANKS[bank] || !acct) fail(400, 'Please choose one of the banks shown above.');

  const refTxt = String(reference || '').trim().replace(/\s+/g, '');
  if (refTxt.length < 4 || refTxt.length > 300) fail(400, 'Enter the transaction or receipt number exactly as shown on your receipt.');
  const def = BANKS[bank].extra;
  const extraTxt = String(extra || '').trim();
  if (def && !def.pattern.test(extraTxt)) fail(400, `${def.label}: please check this value.`);

  const { count: tries } = await db().from('payment_attempts').select('id', { count: 'exact', head: true })
    .eq('booking_id', b.id).neq('outcome', 'verified');
  if ((tries || 0) >= MAX_ATTEMPTS) fail(429, `Too many attempts. Please call the guest house${s.phone ? ' on ' + s.phone : ''} with your booking reference ${b.reference}.`);

  // A receipt can only be used once, for one booking.
  const { data: used } = await db().from('payment_receipts').select('id').eq('bank', bank).eq('reference', refTxt).maybeSingle();
  if (used) {
    await logAttempt(b.id, bank, refTxt, 'rejected', 'already_used');
    fail(409, 'This receipt was already used for a booking.');
  }

  const idem = `ek-${b.reference}-${crypto.createHash('sha1').update(`${bank}|${refTxt}|${extraTxt}`).digest('hex').slice(0, 20)}`;
  const v = await verifyReceipt({ bank, reference: refTxt, extra: extraTxt, settlement: acct.account, bookingId: b.id, idem });

  if (v.outcome === 'invalid_input') { await logAttempt(b.id, bank, refTxt, 'invalid_input', v.reason); fail(422, 'The bank could not accept those details. Please check the number and try again.'); }
  if (v.outcome === 'not_found') { await logAttempt(b.id, bank, refTxt, 'not_found', v.reason); fail(422, 'We could not find that receipt. Check the number and the bank, then try again. A new payment can take a minute to appear.'); }
  if (v.outcome === 'not_verified') { await logAttempt(b.id, bank, refTxt, 'not_verified', v.reason); fail(422, 'That payment was not successful, so it cannot be used.'); }
  if (v.outcome === 'unavailable') { await logAttempt(b.id, bank, refTxt, 'unavailable', v.reason); fail(503, 'The payment check is not available right now. Please try again in a few minutes.'); }

  // verify.et says the receipt is real. Now check it is the right payment.
  const it = v.item;
  const amount = Number(it.amount);
  const stamp = it.timestamp ? Date.parse(it.timestamp) : NaN;
  let problem = null;
  if (it.currency && String(it.currency).toUpperCase() !== 'ETB') problem = 'This payment is not in Ethiopian birr.';
  else if (!(amount >= Number(b.total))) problem = `The payment is ${Number.isFinite(amount) ? amount.toLocaleString() : 'less'} ETB but the booking total is ${Number(b.total).toLocaleString()} ETB.`;
  else if (!it.settlementAccountMatch?.matched) problem = 'This payment was not made to the guest house account shown above.';
  else if (!Number.isNaN(stamp) && stamp < Date.parse(b.created_at) - SKEW_MS) problem = 'This receipt is older than your booking, so it cannot be used.';
  if (problem) { await logAttempt(b.id, bank, refTxt, 'rejected', problem); fail(422, problem); }

  const { error: insErr } = await db().from('payment_receipts').insert({
    booking_id: b.id, bank, reference: refTxt, verify_request_id: v.requestId || null, amount,
    currency: it.currency || 'ETB', receiver_account: it.receiverAccount || null, receipt_time: Number.isNaN(stamp) ? null : new Date(stamp).toISOString(),
  });
  if (insErr) {
    if (insErr.code === '23505') { await logAttempt(b.id, bank, refTxt, 'rejected', 'already_used'); fail(409, 'This receipt was already used for a booking.'); }
    throw insErr;
  }
  await logAttempt(b.id, bank, refTxt, 'verified', null);

  const { data: c, error } = await db().rpc('confirm_booking', { p_ref: b.reference, p_pay_ref: refTxt, p_method: bank });
  if (error) throw error;
  if (amount > Number(b.total) + 0.009) {
    await db().from('bookings').update({ notes: `${c.notes ? c.notes + ' | ' : ''}Guest paid ${amount} ETB, ${(amount - Number(b.total)).toFixed(2)} ETB more than the total` }).eq('id', c.id);
  }
  const { data: claim } = await db().from('bookings').update({ confirmation_sent: true }).eq('id', c.id).eq('confirmation_sent', false).select().maybeSingle();
  if (claim) await notify(c.status === 'confirmed' ? 'confirmed' : 'late', c);
  return c;
}
