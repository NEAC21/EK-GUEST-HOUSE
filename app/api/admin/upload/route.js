import { json, handle, fail } from '@/lib/http';
import { db } from '@/lib/supabase';
import { requireStaff } from '@/lib/auth';
import { IMAGE_TYPES, UPLOAD_FOLDERS, sniffImage } from '@/lib/images';
export const POST = handle(async (req) => {
  await requireStaff(['admin']);
  const form = await req.formData();
  const file = form.get('file');
  if (!file || typeof file === 'string') fail(400, 'Choose an image file.');
  if (file.size > 4 * 1024 * 1024) fail(400, 'Image is too large (max 4 MB).');
  const buf = Buffer.from(await file.arrayBuffer());
  const type = sniffImage(buf); // what the file really is, not what the browser says
  if (!type) fail(400, 'Use a JPG, PNG or WebP picture.');
  const f = form.get('folder');
  const folder = UPLOAD_FOLDERS.includes(f) ? f : 'rooms';
  const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${IMAGE_TYPES[type]}`;
  const { error } = await db().storage.from('rooms').upload(path, buf, { contentType: type });
  if (error) { console.error(error); fail(500, 'Upload failed. Check that the "rooms" storage bucket exists.'); }
  return json({ url: db().storage.from('rooms').getPublicUrl(path).data.publicUrl });
});
