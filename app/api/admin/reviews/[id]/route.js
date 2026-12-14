import { json, handle, fail } from '@/lib/http';
import { requireStaff } from '@/lib/auth';
import { approveReview, rejectReview, recheckReview, listReviews } from '@/lib/reviews';
export const maxDuration = 30;
export const POST = handle(async (req, { params }) => {
  const { id } = await params;
  const staff = await requireStaff(['admin']);
  const b = await req.json().catch(() => ({}));
  let result = {};
  if (b.action === 'approve') result = await approveReview(id, staff, String(b.note || '').slice(0, 300));
  else if (b.action === 'reject') result = await rejectReview(id, staff, { reason: b.reason, cancel: !!b.cancel });
  else if (b.action === 'recheck') result = await recheckReview(id, staff);
  else fail(400, 'Unknown action.');
  return json({ ...result, reviews: await listReviews() });
});
