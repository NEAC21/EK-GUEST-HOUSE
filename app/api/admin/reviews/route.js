import { json, handle } from '@/lib/http';
import { requireStaff } from '@/lib/auth';
import { listReviews } from '@/lib/reviews';
export const dynamic = 'force-dynamic';
export const GET = handle(async () => { await requireStaff(['admin']); return json(await listReviews()); });
