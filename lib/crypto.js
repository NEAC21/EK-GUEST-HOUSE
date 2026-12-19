import crypto from 'node:crypto';
// Encrypts the verify.et API keys before they are stored in the database.
// The secret is SETTINGS_ENCRYPTION_KEY if set, otherwise JWT_SECRET.
// If that secret changes, saved keys cannot be read and must be entered again.
function secret() {
  const s = process.env.SETTINGS_ENCRYPTION_KEY || process.env.JWT_SECRET;
  if (!s) throw new Error('Set JWT_SECRET (or SETTINGS_ENCRYPTION_KEY) in Vercel before saving API keys.');
  return crypto.createHash('sha256').update('rest-verify-keys:' + s).digest();
}
export function encrypt(text) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', secret(), iv);
  const ct = Buffer.concat([c.update(String(text), 'utf8'), c.final()]);
  return ['v1', iv.toString('base64'), c.getAuthTag().toString('base64'), ct.toString('base64')].join(':');
}
export function decrypt(blob) {
  const [v, iv, tag, ct] = String(blob).split(':');
  if (v !== 'v1' || !iv || !tag || !ct) throw new Error('Unknown key format');
  const d = crypto.createDecipheriv('aes-256-gcm', secret(), Buffer.from(iv, 'base64'));
  d.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([d.update(Buffer.from(ct, 'base64')), d.final()]).toString('utf8');
}
