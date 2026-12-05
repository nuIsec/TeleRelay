import { NextResponse, type NextRequest } from 'next/server';
import { jsonErrorResponse, requireAdminRequest } from '@/lib/api-guards';
import { getAdminOverview } from '@/services/admin.service';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await requireAdminRequest(req);
  if (!auth.ok) return auth.response;

  try {
    const overview = await getAdminOverview();
    return NextResponse.json(overview);
  } catch (err) {
    return jsonErrorResponse(err, 500, 'تعذر تحميل بيانات لوحة الإدارة.');
  }
}
