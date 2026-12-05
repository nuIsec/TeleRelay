import { NextResponse, type NextRequest } from 'next/server';
import { jsonErrorResponse, requireAuthenticatedRequest } from '@/lib/api-guards';
import { getUserInvitationJobResults } from '@/services/invitation.service';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuthenticatedRequest(req);
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const jobId = Number.parseInt(id, 10);
  if (!Number.isInteger(jobId) || jobId <= 0) {
    return NextResponse.json({ error: 'معرف العملية غير صالح.' }, { status: 400 });
  }

  try {
    const results = await getUserInvitationJobResults(auth.user.id, jobId);
    return NextResponse.json({ results });
  } catch (err) {
    return jsonErrorResponse(err, 404, 'تعذر جلب نتائج العملية.');
  }
}
