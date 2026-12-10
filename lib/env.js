// One place that knows the environment variable names.
// Supabase's Vercel integration provides SUPABASE_URL and SUPABASE_SECRET_KEY.
// SUPABASE_SERVICE_ROLE_KEY is the older name and still works.
export function supabaseUrl() {
  return process.env.SUPABASE_URL || '';
}
export function supabaseKey() {
  return process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
}
// Public address of the site, without a trailing slash.
// Uses NEXT_PUBLIC_SITE_URL if set, otherwise the address Vercel provides.
export function siteUrl() {
  const fromEnv = process.env.NEXT_PUBLIC_SITE_URL;
  const fromVercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const url = fromEnv || (fromVercel ? `https://${fromVercel}` : '');
  return url.replace(/\/+$/, '');
}
// Secret used to sign staff cookies and check-in QR codes.
// In production a missing secret is an error: a built-in fallback would let anyone forge both.
export function jwtSecret() {
  const s = process.env.JWT_SECRET;
  if (s) return s;
  if (process.env.NODE_ENV === 'production') throw new Error('JWT_SECRET is missing. Add it in Vercel, then redeploy.');
  return 'dev-only-secret';
}
