import bcrypt from 'bcryptjs';
import { json, handle, fail } from '@/lib/http';
import { db } from '@/lib/supabase';
import { signStaff } from '@/lib/auth';
import { supabaseUrl, supabaseKey } from '@/lib/env';
// Failed sign-ins in the last 15 minutes: 8 per email, 40 per address. Then the page asks to wait.
const WINDOW_MS = 15 * 60e3, MAX_EMAIL = 8, MAX_IP = 40;
export const POST = handle(async (req) => {
  const { email, password } = await req.json().catch(() => ({}));
  if (!supabaseUrl() || !supabaseKey()) {
    fail(500, 'Server setup problem: SUPABASE_URL or SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY) is missing in Vercel. Add it, then redeploy.');
  }
  if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET) {
    fail(500, 'Server setup problem: JWT_SECRET is missing in Vercel. Add a long random value, then redeploy.');
  }
  const mail = String(email || '').toLowerCase().trim().slice(0, 200);
  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim().slice(0, 64) || 'unknown';
  const since = new Date(Date.now() - WINDOW_MS).toISOString();
  const [byMail, byIp] = await Promise.all([
    db().from('login_attempts').select('id', { count: 'exact', head: true }).eq('email', mail).gte('created_at', since),
    db().from('login_attempts').select('id', { count: 'exact', head: true }).eq('ip', ip).gte('created_at', since),
  ]);
  // If the table is missing (migration not applied yet) do not lock everybody out.
  if ((!byMail.error && byMail.count >= MAX_EMAIL) || (!byIp.error && byIp.count >= MAX_IP)) fail(429, 'Too many sign-in attempts. Please wait 15 minutes and try again.');
  const { data: s, error } = await db().from('staff').select('*').eq('email', mail).eq('active', true).maybeSingle();
  if (error) {
    console.error('login db error', error);
    fail(500, 'Cannot read the database. Check that SUPABASE_URL and the secret key in Vercel belong to the project where the migration in supabase/migrations was applied.');
  }
  if (!s || !(await bcrypt.compare(String(password || ''), s.password_hash))) {
    await db().from('login_attempts').insert({ email: mail, ip });
    await db().from('login_attempts').delete().lt('created_at', new Date(Date.now() - 864e5).toISOString());
    fail(401, 'Wrong email or password.');
  }
  await db().from('login_attempts').delete().eq('email', mail);
  const res = json({ name: s.name, role: s.role });
  res.cookies.set('staff_token', await signStaff(s), { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 43200 });
  return res;
});
