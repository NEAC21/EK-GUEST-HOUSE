import crypto from 'node:crypto';
import { db } from './supabase';
import { getSettings } from './settings';
import { notify, notifyAdminReview } from './email';
import { fail } from './http';
import { BANKS } from './banks';
import { verifyReceipt } from './verifyet';

const MAX_ATTEMPTS = 5;
const SKEW_MS = 10 * 60 * 1000;

export const logAttempt = (bookingId, bank, reference, outcome, reason) =>
  db().from('payment_attempts').insert({ booking_id: bookingId, bank, reference, outcome, reason: reason ? String(reason).slice(0, 300) : null });

// Cleans what the guest typed. Returns the values to use, or throws a short message.
export function cleanReceiptInput(s, bank, reference, extra) {
  const acct = (s.payment_accounts || []).find((a) => a.bank === bank);
  if (!BANKS[bank] || !acct) fail(400, 'Please choose one of the banks shown above.');
  const refTxt = String(reference || '').trim().replace(/\s+/g, '');
  if (refTxt.length < 4 || refTxt.length > 300) fail(400, 'Enter the transaction or receipt number exactly as shown on your receipt.');
  const def = BANKS[bank].extra;
  const extraTxt = String(extra || '').trim();
  if (def && !def.pattern.test(extraTxt)) fail(400, `${def.label}: please check this value.`);
  return { acct, refTxt, extraTxt };
}

// null when the receipt passes every rule, otherwise one sentence saying what is wrong.
export function receiptProblem(b, it) {
  const amount = Number(it.amount);
  const stamp = it.timestamp ? Date.parse(it.timestamp) : NaN;
  if (it.currency && String(it.currency).toUpperCase() !== 'ETB') return 'This payment is not in Ethiopian birr.';
  if (!(amount >= Number(b.total))) return `The payment is ${Number.isFinite(amount) ? amount.toLocaleString() : 'less'} ETB but the booking total is ${Number(b.total).toLocaleString()} ETB.`;
  if (!it.settlementAccountMatch?.matched) return 'This payment was not made to the guest house account shown above.';
  if (!Number.isNaN(stamp) && stamp < Date.parse(b.created_at) - SKEW_MS) return 'This receipt is older than your booking, so it cannot be used.';
  return null;
}

// Saves the receipt (one use only), confirms the booking and emails the guest.
// Throws a 409 response if the receipt number was already used for another booking.
export async function confirmWithReceipt(b, { bank, reference, method, amount, currency, receiverAccount, receiptTime, requestId }) {
  const { error: insErr } = await db().from('payment_receipts').insert({
    booking_id: b.id, bank, reference, verify_request_id: requestId || null, amount: Number.isFinite(amount) ? amount : null,
    currency: currency || 'ETB', receiver_account: receiverAccount || null, receipt_time: receiptTime || null,
  });
  if (insErr) {
    if (insErr.code === '23505') fail(409, 'This receipt was already used for a booking.');
    throw insErr;
  }
  const { data: c, error } = await db().rpc('confirm_booking', { p_ref: b.reference, p_pay_ref: reference, p_method: method });
  if (error) throw error;
  if (Number.isFinite(amount) && amount > Number(b.total) + 0.009) {
    await db().from('bookings').update({ notes: `${c.notes ? c.notes + ' | ' : ''}Paid ${amount} ETB, ${(amount - Number(b.total)).toFixed(2)} ETB more than the total` }).eq('id', c.id);
  }
  const { data: claim } = await db().from('bookings').update({ confirmation_sent: true }).eq('id', c.id).eq('confirmation_sent', false).select().maybeSingle();
  if (claim) await notify(c.status === 'confirmed' ? 'confirmed' : 'late', c);
  return c;
}

// Sends the payment to the admin: keeps the room held and records what the guest sent.
export async function queueReview(b, { bank, reference, extra, reason, verifyReason, note, photoPath }) {
  const s = await getSettings();
  const until = new Date(Date.now() + (Number(s.review_hold_hours) || 12) * 3600e3).toISOString();
  const { data: open } = await db().from('payment_reviews').select('*').eq('booking_id', b.id).eq('state', 'open').maybeSingle();
  const row = {
    bank, reference, extra: extra || null, reason, verify_reason: verifyReason ? String(verifyReason).slice(0, 300) : null,
    note: note !== undefined && note !== null && note !== '' ? String(note).slice(0, 500) : open?.note || null,
    photo_path: photoPath || open?.photo_path || null, updated_at: new Date().toISOString(),
  };
  let review;
  if (open) {
    const { data, error } = await db().from('payment_reviews').update(row).eq('id', open.id).select().single();
    if (error) throw error; review = data;
  } else {
    const { data, error } = await db().from('payment_reviews').insert({ booking_id: b.id, ...row }).select().single();
    if (error) throw error; review = data;
  }
  const { data: nb, error: e2 } = await db().rpc('start_payment_review', { p_ref: b.reference, p_hold_until: until });
  if (e2) throw e2;
  if (!open) {
    try { await notifyAdminReview(nb, review); if (nb.guest_email && nb.status === 'payment_review') await notify('review', nb); }
    catch (e) { console.error('review emails failed', e); }
  }
  return { booking: nb, review };
}

// The guest says "I paid with <bank>, my receipt number is <reference>".
// We ask verify.et and confirm the booking only if every check passes.
// If verify.et cannot answer, the payment is sent to the admin instead.
export async function submitReceipt({ ref, bank, reference, extra }) {
  const { data: b } = await db().from('bookings').select('*').eq('reference', ref).maybeSingle();
  if (!b) fail(404, 'Booking not found.');
  if (!['pending', 'expired'].includes(b.status)) return b;

  const s = await getSettings();
  const { acct, refTxt, extraTxt } = cleanReceiptInput(s, bank, reference, extra);

  const { count: tries } = await db().from('payment_attempts').select('id', { count: 'exact', head: true })
    .eq('booking_id', b.id).neq('outcome', 'verified').neq('outcome', 'sent_to_review');
  if ((tries || 0) >= MAX_ATTEMPTS) fail(429, `Too many attempts. You can send your payment to the guest house to check by hand${s.phone ? ', or call ' + s.phone : ''} with your booking reference ${b.reference}.`);

  // A receipt can only be used once, for one booking.
  const { data: used } = await db().from('payment_receipts').select('id').eq('bank', bank).eq('reference', refTxt).maybeSingle();
  if (used) { await logAttempt(b.id, bank, refTxt, 'rejected', 'already_used'); fail(409, 'This receipt was already used for a booking.'); }

  const idem = `rest-${b.reference}-${crypto.createHash('sha1').update(`${bank}|${refTxt}|${extraTxt}`).digest('hex').slice(0, 20)}`;
  const v = await verifyReceipt({ bank, reference: refTxt, extra: extraTxt, settlement: acct.account, bookingId: b.id, idem });

  if (v.outcome === 'invalid_input') { await logAttempt(b.id, bank, refTxt, 'invalid_input', v.reason); fail(422, 'The bank could not accept those details. Please check the number and try again.'); }
  if (v.outcome === 'not_found') { await logAttempt(b.id, bank, refTxt, 'not_found', v.reason); fail(422, 'We could not find that receipt. Check the number and the bank, then try again. A new payment can take a minute to appear.'); }
  if (v.outcome === 'not_verified') { await logAttempt(b.id, bank, refTxt, 'not_verified', v.reason); fail(422, 'That payment was not successful, so it cannot be used.'); }
  if (v.outcome === 'unavailable') {
    // verify.et could not answer: the admin decides.
    await logAttempt(b.id, bank, refTxt, 'sent_to_review', `verify_unavailable:${v.reason}`);
    const q = await queueReview(b, { bank, reference: refTxt, extra: extraTxt, reason: 'verify_unavailable', verifyReason: `verify.et could not check it (${v.reason})` });
    return q.booking;
  }

  // verify.et says the receipt is real. Now check it is the right payment.
  const it = v.item;
  const problem = receiptProblem(b, it);
  if (problem) { await logAttempt(b.id, bank, refTxt, 'rejected', problem); fail(422, problem); }
  const stamp = it.timestamp ? Date.parse(it.timestamp) : NaN;
  const c = await confirmWithReceipt(b, {
    bank, reference: refTxt, method: bank, amount: Number(it.amount), currency: it.currency, receiverAccount: it.receiverAccount,
    receiptTime: Number.isNaN(stamp) ? null : new Date(stamp).toISOString(), requestId: v.requestId,
  });
  await logAttempt(b.id, bank, refTxt, 'verified', null);
  return c;
}
