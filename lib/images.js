import { supabaseUrl } from './env';
// Uploaded pictures: what we accept and what we trust.
export const IMAGE_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
export const UPLOAD_FOLDERS = ['rooms', 'site', 'brand', 'gallery'];

// Looks at the first bytes of the file, not at what the browser claims it is.
export function sniffImage(buf) {
  const b = Buffer.from(buf.subarray ? buf.subarray(0, 12) : buf.slice(0, 12));
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 8 && b[0] === 0x89 && b.toString('latin1', 1, 4) === 'PNG') return 'image/png';
  if (b.length >= 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

// A picture URL we accept in Settings: empty, or a file in our own public "rooms" bucket.
// Returns the cleaned URL, '' for empty, or null if it is not acceptable.
export function ownImage(url) {
  const s = String(url ?? '').trim();
  if (!s) return '';
  const base = `${supabaseUrl().replace(/\/+$/, '')}/storage/v1/object/public/rooms/`;
  return s.startsWith(base) && s.length < 500 && !/[\s"'()<>\\]/.test(s) ? s : null;
}
