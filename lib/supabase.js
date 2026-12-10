import { createClient } from '@supabase/supabase-js';
import { supabaseUrl, supabaseKey } from './env';
let client;
export function db() {
  if (!client) {
    const url = supabaseUrl();
    const key = supabaseKey();
    if (!url || !key) {
      throw new Error('Supabase is not configured: set SUPABASE_URL and SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY).');
    }
    client = createClient(url, key, {
      auth: { persistSession: false },
      // Next.js caches fetch() answers by default; the hotel data must always be fresh.
      global: { fetch: (input, init = {}) => fetch(input, { ...init, cache: 'no-store' }) },
    });
  }
  return client;
}
