import { json, handle } from '@/lib/http';
import { db } from '@/lib/supabase';
import { getStaff } from '@/lib/auth';
import { supabaseUrl, supabaseKey, siteUrl } from '@/lib/env';
export const dynamic = 'force-dynamic';
// Setup check. Anyone can see a short status; the details (which variables are set,
// database errors) are only shown to a signed-in admin.
export const GET = handle(async () => {
  const url = supabaseUrl(), key = supabaseKey();
  const keyType = !key ? 'missing' : key.startsWith('sb_secret_') ? 'secret key (ok)' : key.startsWith('sb_publishable_') ? 'PUBLISHABLE key (wrong, use the secret key)'
    : key.split('.').length === 3 ? 'legacy service_role/anon JWT' : 'unknown format';
  let db_ok = false, staff_rows = null, error = null;
  if (url && key) {
    try {
      const { count, error: e } = await db().from('staff').select('id', { count: 'exact', head: true });
      if (e) error = e.message; else { db_ok = true; staff_rows = count; }
    } catch (e) { error = String(e.message || e); }
  }
  const problem = !url || !key ? 'missing_supabase_variables' : key.startsWith('sb_publishable_') ? 'wrong_key_type' : !db_ok ? 'database_unreachable_or_not_migrated' : null;
  const staff = await getStaff();
  if (staff?.role !== 'admin') return json({ ok: db_ok && !problem, has_admin: staff_rows > 0, problem });
  return json({
    ok: db_ok && !problem, problem, db_ok, staff_rows, error,
    env: {
      SUPABASE_URL_present: !!url,
      SUPABASE_URL_looks_right: /^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url),
      supabase_key_variable: process.env.SUPABASE_SECRET_KEY ? 'SUPABASE_SECRET_KEY' : process.env.SUPABASE_SERVICE_ROLE_KEY ? 'SUPABASE_SERVICE_ROLE_KEY' : 'none',
      supabase_key_type: keyType,
      JWT_SECRET_present: !!process.env.JWT_SECRET,
      SETTINGS_ENCRYPTION_KEY_present: !!process.env.SETTINGS_ENCRYPTION_KEY,
      NEXT_PUBLIC_SITE_URL_present: !!process.env.NEXT_PUBLIC_SITE_URL,
      site_url_resolved: !!siteUrl(),
    },
  });
});
