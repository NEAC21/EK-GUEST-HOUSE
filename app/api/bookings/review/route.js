import { json, handle, fail } from '@/lib/http';
import { db } from '@/lib/supabase';
import { getSettings } from '@/lib/settings';
import { expireHolds } from '@/lib/booking';
import { cleanReceiptInput, logAttempt, queueReview } from '@/lib/payments';
export const maxDuration = 30;
export const dynamic = 'force-dynamic';
const MAX_PHOTO = 4 * 1024 * 1024;
// The guest asks the guest house to check a payment by hand (optionally with a photo of the receipt).
export const POST = handle(async (req) => {
  const f = await req.formData().catch(() => null);
  if (!f) fail(400, 'Send the details as a form.');
  const ref = String(f.get('ref') || '').trim().toUpperCase(), email = String(f.get('email') || '').trim().toLowerCase();
  const { data: b } = await db().from('bookings').select('*').eq('reference', ref).maybeSingle();
  if (!b || (b.guest_email || '') !== email) fail(404, 'Booking not found.');
  await expireHolds();
  const { data: cur } = await db().from('bookings').select('status').eq('id', b.id).single();
  if (!['pending', 'expired', 'payment_review'].includes(cur.status)) fail(400, 'This booking is not waiting for a payment.');

  const s = await getSettings();
  const bank = String(f.get('bank') || '');
  const { refTxt, extraTxt } = cleanReceiptInput(s, bank, f.get('reference'), f.get('extra'));
  const { data: used } = await db().from('payment_receipts').select('id').eq('bank', bank).eq('reference', refTxt).maybeSingle();
  if (used) fail(409, 'This receipt was already used for a booking.');
  const { count: sent } = await db().from('payment_attempts').select('id', { count: 'exact', head: true }).eq('booking_id', b.id).eq('outcome', 'sent_to_review');
  if ((sent || 0) >= 5) fail(429, `You already sent this several times. Please call the guest house${s.phone ? ' on ' + s.phone : ''} with your booking reference ${b.reference}.`);

  let photoPath = null;
  const photo = f.get('photo');
  if (photo && typeof photo === 'object' && photo.size) {
    if (!/^image\/(jpeg|png|webp)$/.test(photo.type)) fail(400, 'The receipt photo must be a JPG, PNG or WebP image.');
    if (photo.size > MAX_PHOTO) fail(400, 'The photo is too large. Choose a smaller one (under 4 MB).');
    photoPath = `${b.id}/${Date.now()}.${photo.type === 'image/png' ? 'png' : photo.type === 'image/webp' ? 'webp' : 'jpg'}`;
    const { error } = await db().storage.from('receipts').upload(photoPath, Buffer.from(await photo.arrayBuffer()), { contentType: photo.type });
    if (error) { console.error('receipt upload failed', error); fail(500, 'We could not save the photo. Try again, or send without it.'); }
  }
  const { data: last } = await db().from('payment_attempts').select('outcome, reason').eq('booking_id', b.id).neq('outcome', 'sent_to_review').order('created_at', { ascending: false }).limit(1).maybeSingle();
  await logAttempt(b.id, bank, refTxt, 'sent_to_review', 'guest_request');
  const q = await queueReview(b, {
    bank, reference: refTxt, extra: extraTxt, reason: 'guest_request',
    verifyReason: last ? `${last.outcome}${last.reason ? ': ' + last.reason : ''}` : null, note: f.get('note'), photoPath,
  });
  return json({ status: q.booking.status });
});
