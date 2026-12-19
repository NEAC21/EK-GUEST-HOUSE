import crypto from 'node:crypto';
import { db } from './supabase';
import { getSettings } from './settings';
import { notify } from './email';
import { fail } from './http';
import { verifyReceipt } from './verifyet';
import { confirmWithReceipt, receiptProblem } from './payments';

const BOOKING_COLS = 'reference, guest_name, guest_email, guest_phone, total, check_in, check_out, status, created_at, hold_expires_at, room_types(name)';
const now = () => new Date().toISOString();

async function loadOpen(id) {
  const { data: r } = await db().from('payment_reviews').select('*').eq('id', id).maybeSingle();
  if (!r) fail(404, 'Review not found.');
  if (r.state !== 'open') fail(409, `This payment was already ${r.state}.`);
  const { data: b } = await db().from('bookings').select('*').eq('id', r.booking_id).maybeSingle();
  if (!b) fail(404, 'Booking not found.');
  return { r, b };
}

const decide = (id, staff, state, note) =>
  db().from('payment_reviews').update({ state, decided_by: staff.id || null, decided_by_name: staff.name || null, decided_at: now(), decision_note: note || null, updated_at: now() }).eq('id', id);

// Open reviews first, then the last few decisions. Photos come as links that expire in 15 minutes.
export async function listReviews() {
  const sel = `*, bookings(${BOOKING_COLS})`;
  const { data: open, error } = await db().from('payment_reviews').select(sel).eq('state', 'open').order('created_at', { ascending: true });
  if (error) throw error;
  const { data: recent } = await db().from('payment_reviews').select(sel).neq('state', 'open').order('decided_at', { ascending: false }).limit(15);
  const withPhoto = async (r) => {
    let photo_url = null;
    if (r.photo_path) {
      const { data } = await db().storage.from('receipts').createSignedUrl(r.photo_path, 900);
      photo_url = data?.signedUrl || null;
    }
    const { photo_path, ...rest } = r;
    return { ...rest, has_photo: !!photo_path, photo_url };
  };
  return { open: await Promise.all((open || []).map(withPhoto)), recent: await Promise.all((recent || []).map(withPhoto)) };
}

// The admin checked the money in the bank or Telebirr app and says it is fine.
export async function approveReview(id, staff, note) {
  const { r, b } = await loadOpen(id);
  if (!['payment_review', 'pending', 'expired'].includes(b.status)) fail(409, `This booking is already ${b.status}.`);
  const c = await confirmWithReceipt(b, { bank: r.bank, reference: r.reference, method: `${r.bank}-manual`, amount: NaN });
  const roomGone = c.status !== 'confirmed';
  await decide(id, staff, 'approved', [note, roomGone ? 'The room was no longer free, so the booking was cancelled and a full refund is due.' : null].filter(Boolean).join(' '));
  return { booking: c, room_gone: roomGone };
}

// Not paid, or not a valid payment. Either cancel the booking or let the guest try again.
export async function rejectReview(id, staff, { reason, cancel }) {
  const { r, b } = await loadOpen(id);
  const why = String(reason || '').trim().slice(0, 300);
  if (!why) fail(400, 'Write a short reason. The guest will see it.');
  const s = await getSettings();
  const { data: nb, error } = await db().rpc('reject_payment_review', { p_ref: b.reference, p_cancel: !!cancel, p_hold_minutes: Number(s.hold_minutes) || 30 });
  if (error) throw error;
  await decide(id, staff, 'rejected', why);
  if (nb.guest_email) { try { await notify('rejected', nb, why); } catch (e) { console.error('reject email failed', e); } }
  return { booking: nb };
}

// Ask verify.et again (for example after an outage). Confirms by itself if every check passes.
export async function recheckReview(id, staff) {
  const { r, b } = await loadOpen(id);
  const s = await getSettings();
  const acct = (s.payment_accounts || []).find((a) => a.bank === r.bank);
  if (!acct) fail(400, 'This bank is no longer in your list of receiving accounts. Add it again in Payments, or approve by hand.');
  const idem = `rest-${b.reference}-re-${crypto.createHash('sha1').update(`${r.bank}|${r.reference}|${Date.now()}`).digest('hex').slice(0, 16)}`;
  const v = await verifyReceipt({ bank: r.bank, reference: r.reference, extra: r.extra || '', settlement: acct.account, bookingId: b.id, idem });
  const say = {
    not_found: 'verify.et could not find this receipt.',
    not_verified: `verify.et says the payment was not successful${v.reason ? ` (${v.reason})` : ''}.`,
    invalid_input: 'verify.et could not accept these details.',
    unavailable: `verify.et could not answer (${v.reason || 'unavailable'}).`,
  };
  let message = say[v.outcome] || null;
  if (v.outcome === 'verified') {
    message = receiptProblem(b, v.item);
    if (!message) {
      const stamp = v.item.timestamp ? Date.parse(v.item.timestamp) : NaN;
      const c = await confirmWithReceipt(b, {
        bank: r.bank, reference: r.reference, method: r.bank, amount: Number(v.item.amount), currency: v.item.currency,
        receiverAccount: v.item.receiverAccount, receiptTime: Number.isNaN(stamp) ? null : new Date(stamp).toISOString(), requestId: v.requestId,
      });
      await decide(id, staff, 'approved', 'Confirmed by a verify.et re-check');
      return { result: 'confirmed', booking: c };
    }
  }
  await db().from('payment_reviews').update({ verify_reason: String(message).slice(0, 300), updated_at: now() }).eq('id', id);
  return { result: 'failed', message };
}
