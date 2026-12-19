import { json, handle, fail } from '@/lib/http';
import { db } from '@/lib/supabase';
import { requireStaff } from '@/lib/auth';
import { getSettings } from '@/lib/settings';
import { BANKS } from '@/lib/banks';
import { ownImage } from '@/lib/images';
const TEXT = ['name', 'tagline', 'phone', 'email', 'address', 'map_url'];
const NUM = ['hold_minutes', 'review_hold_hours', 'refund_percent', 'refund_hours'];
export const PUT = handle(async (req) => {
  await requireStaff(['admin']);
  const b = await req.json().catch(() => ({}));
  const cur = await getSettings();
  const next = { ...cur };
  for (const k of TEXT) if (b[k] !== undefined) next[k] = String(b[k]).trim();
  for (const k of NUM) if (b[k] !== undefined) next[k] = Number(b[k]);
  for (const k of ['brand_color', 'accent_color']) if (b[k] !== undefined) { if (!/^#[0-9a-fA-F]{6}$/.test(b[k])) fail(400, 'Colors must look like #0F3D36.'); next[k] = b[k]; }
  for (const k of ['check_in_time', 'check_out_time']) if (b[k] !== undefined) { if (!/^\d{2}:\d{2}$/.test(b[k])) fail(400, 'Times must look like 14:00.'); next[k] = b[k]; }
  for (const k of ['logo', 'hero_image']) if (b[k] !== undefined) {
    const u = ownImage(b[k]);
    if (u === null) fail(400, 'Pictures must be added with the upload button.');
    next[k] = u;
  }
  if (b.gallery !== undefined) {
    if (!Array.isArray(b.gallery) || b.gallery.length > 8) fail(400, 'The gallery can hold up to 8 photos.');
    next.gallery = b.gallery.map((u) => { const c = ownImage(u); if (!c) fail(400, 'Pictures must be added with the upload button.'); return c; });
  }
  if (b.logo_show_name !== undefined) next.logo_show_name = !!b.logo_show_name;
  if (b.contacts !== undefined) {
    if (!Array.isArray(b.contacts) || b.contacts.length > 12) fail(400, 'Contacts must be a list of up to 12 entries.');
    next.contacts = b.contacts.map((c) => {
      const type = String(c?.type || ''), label = String(c?.label || '').trim().slice(0, 40);
      let value = String(c?.value || '').trim();
      if (!['phone', 'whatsapp', 'telegram', 'email'].includes(type)) fail(400, 'Choose a contact type from the list.');
      if (!value) fail(400, 'Fill in or remove the empty contact.');
      if (type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) fail(400, `"${value}" is not a valid email.`);
      if (type === 'telegram') value = value.replace(/^(https?:\/\/)?(t\.me\/|@)/i, '');
      if (type === 'telegram' && !/^[A-Za-z0-9_]{4,32}$/.test(value)) fail(400, 'Telegram: enter the username (example: restguesthouse).');
      if ((type === 'phone' || type === 'whatsapp') && !/^\+?[0-9][0-9 -]{5,19}$/.test(value)) fail(400, `"${value}" is not a valid phone number.`);
      return { type, label, value };
    });
  }
  if (b.payment_accounts !== undefined) {
    if (!Array.isArray(b.payment_accounts) || b.payment_accounts.length > 12) fail(400, 'Payment accounts must be a list of up to 12 entries.');
    const seen = new Set();
    next.payment_accounts = b.payment_accounts.map((a) => {
      const bank = String(a?.bank || ''), account = String(a?.account || '').trim(), holder = String(a?.holder || '').trim();
      if (!BANKS[bank]) fail(400, 'Choose a bank or wallet from the list.');
      if (seen.has(bank)) fail(400, `${BANKS[bank].label} is listed twice. Keep one account per bank.`);
      seen.add(bank);
      if (!/^[0-9+][0-9 -]{6,24}$/.test(account)) fail(400, `${BANKS[bank].label}: enter the account number or phone number (digits only).`);
      if (holder.length < 2 || holder.length > 80) fail(400, `${BANKS[bank].label}: enter the account holder name.`);
      return { bank, account, holder };
    });
  }
  if (!(next.hold_minutes >= 1 && next.hold_minutes <= 120)) fail(400, 'Hold time must be between 1 and 120 minutes.');
  if (!(next.review_hold_hours >= 1 && next.review_hold_hours <= 72)) fail(400, 'Review hold time must be between 1 and 72 hours.');
  if (!(next.refund_percent >= 0 && next.refund_percent <= 100)) fail(400, 'Refund percent must be between 0 and 100.');
  if (!(next.refund_hours >= 0)) fail(400, 'Refund hours must be 0 or more.');
  const { error } = await db().from('settings').upsert({ id: 1, data: next });
  if (error) throw error;
  return json({ settings: next });
});
