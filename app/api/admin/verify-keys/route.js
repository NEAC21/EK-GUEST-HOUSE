import { json, handle, fail } from '@/lib/http';
import { db } from '@/lib/supabase';
import { requireStaff } from '@/lib/auth';
import { encrypt } from '@/lib/crypto';
export const dynamic = 'force-dynamic';

const COLS = 'id,label,key_last4,position,quota,remaining,cycle_started_at,active,last_error,last_used_at';
const CYCLE_MS = 30 * 864e5;

// Never returns the key itself, only its last 4 characters.
export async function listKeys() {
  await db().rpc('refresh_verify_keys');
  const { data, error } = await db().from('verify_keys').select(COLS).order('position').order('created_at');
  if (error) throw error;
  // Pick the fields one by one so the stored (encrypted) key can never be sent to the browser.
  const keys = (data || []).map((k) => ({
    id: k.id, label: k.label, key_last4: k.key_last4, position: k.position, quota: k.quota, remaining: k.remaining,
    cycle_started_at: k.cycle_started_at, active: k.active, last_error: k.last_error, last_used_at: k.last_used_at,
    resets_at: k.cycle_started_at ? new Date(Date.parse(k.cycle_started_at) + CYCLE_MS).toISOString() : null,
  }));
  const usable = keys.filter((k) => k.active);
  return { keys, total_left: usable.reduce((n, k) => n + k.remaining, 0), usable_keys: usable.filter((k) => k.remaining > 0).length };
}

export const GET = handle(async () => { await requireStaff(['admin']); return json(await listKeys()); });

export const POST = handle(async (req) => {
  await requireStaff(['admin']);
  const b = await req.json().catch(() => ({}));
  const key = String(b.key || '').trim(), label = String(b.label || '').trim().slice(0, 60) || 'verify.et key';
  if (key.length < 12 || /\s/.test(key)) fail(400, 'Paste the full verify.et API key (no spaces).');
  if (!process.env.SETTINGS_ENCRYPTION_KEY && !process.env.JWT_SECRET) fail(500, 'JWT_SECRET is missing in Vercel. Add it and redeploy before saving API keys.');
  const { data: last } = await db().from('verify_keys').select('position').order('position', { ascending: false }).limit(1).maybeSingle();
  const { error } = await db().from('verify_keys').insert({
    label, key_enc: encrypt(key), key_last4: key.slice(-4), position: (last?.position ?? -1) + 1,
  });
  if (error) throw error;
  return json(await listKeys());
});
