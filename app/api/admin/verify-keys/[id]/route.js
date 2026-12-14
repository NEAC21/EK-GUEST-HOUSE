import { json, handle, fail } from '@/lib/http';
import { db } from '@/lib/supabase';
import { requireStaff } from '@/lib/auth';
import { listKeys } from '../route';

export const PATCH = handle(async (req, { params }) => {
  const { id } = await params;
  await requireStaff(['admin']);
  const b = await req.json().catch(() => ({}));
  const { data: k } = await db().from('verify_keys').select('id,quota').eq('id', id).maybeSingle();
  if (!k) fail(404, 'Key not found.');
  const patch = {};
  if (b.label !== undefined) patch.label = String(b.label).trim().slice(0, 60) || 'verify.et key';
  if (b.active !== undefined) { patch.active = !!b.active; if (b.active) patch.last_error = null; }
  if (b.move === 'up' || b.move === 'down') {
    const { data: all } = await db().from('verify_keys').select('id').order('position').order('created_at');
    const ids = (all || []).map((x) => x.id), i = ids.indexOf(id), j = b.move === 'up' ? i - 1 : i + 1;
    if (i >= 0 && j >= 0 && j < ids.length) {
      [ids[i], ids[j]] = [ids[j], ids[i]];
      for (let n = 0; n < ids.length; n++) await db().from('verify_keys').update({ position: n }).eq('id', ids[n]);
    }
  }
  if (b.quota !== undefined) { const q = Math.floor(Number(b.quota)); if (!(q >= 0 && q <= 100000)) fail(400, 'Credits per cycle must be a number from 0 to 100000.'); patch.quota = q; }
  if (b.remaining !== undefined) {
    const r = Math.floor(Number(b.remaining)), q = patch.quota ?? k.quota;
    if (!(r >= 0 && r <= q)) fail(400, `Credits left must be between 0 and ${q}.`);
    patch.remaining = r;
  }
  if (b.resetNow) { patch.remaining = patch.quota ?? k.quota; patch.cycle_started_at = null; patch.last_error = null; }
  if (Object.keys(patch).length) { const { error } = await db().from('verify_keys').update(patch).eq('id', id); if (error) throw error; }
  return json(await listKeys());
});

export const DELETE = handle(async (_req, { params }) => {
  const { id } = await params;
  await requireStaff(['admin']);
  const { error } = await db().from('verify_keys').delete().eq('id', id);
  if (error) throw error;
  return json(await listKeys());
});
