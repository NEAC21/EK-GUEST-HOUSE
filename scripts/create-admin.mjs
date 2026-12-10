import { createClient } from '@supabase/supabase-js';
import bcrypt from 'bcryptjs';
const { SUPABASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME } = process.env;
// Same fallback as lib/env.js (this script cannot import it): the new name first, the older name still works.
const SUPABASE_KEY = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!ADMIN_EMAIL || !ADMIN_PASSWORD) { console.error('Set ADMIN_EMAIL and ADMIN_PASSWORD in .env.local'); process.exit(1); }
if (!SUPABASE_URL || !SUPABASE_KEY) { console.error('Set SUPABASE_URL and SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY) in .env.local'); process.exit(1); }
const db = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } });
const hash = await bcrypt.hash(ADMIN_PASSWORD, 10);
const { error } = await db.from('staff').upsert(
  { name: ADMIN_NAME || 'Admin', email: ADMIN_EMAIL.toLowerCase(), password_hash: hash, role: 'admin', active: true },
  { onConflict: 'email' });
if (error) { console.error(error.message); process.exit(1); }
console.log('Admin ready:', ADMIN_EMAIL);
