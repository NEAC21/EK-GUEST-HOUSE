import { json, handle, fail } from '@/lib/http';
import { db } from '@/lib/supabase';
import { submitReceipt } from '@/lib/payments';
import { expireHolds } from '@/lib/booking';
import { makeCode } from '@/lib/qr';
// verify.et can take a few seconds; allow the function to wait for it.
export const maxDuration = 30;
export const dynamic = 'force-dynamic';
export const POST = handle(async (req) => {
  const { ref, email, bank, reference, extra } = await req.json().catch(() => ({}));
  const r = String(ref || '').trim().toUpperCase(), e = String(email || '').trim().toLowerCase();
  const { data: b } = await db().from('bookings').select('reference, guest_email').eq('reference', r).maybeSingle();
  if (!b || (b.guest_email || '') !== e) fail(404, 'Booking not found.');
  await expireHolds();
  const c = await submitReceipt({ ref: r, bank: String(bank || ''), reference, extra });
  return json({ status: c.status, qr_code: c.status === 'confirmed' ? makeCode(c.reference) : null });
});
