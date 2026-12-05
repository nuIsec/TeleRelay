import { NextResponse, type NextRequest } from 'next/server';
import { jsonErrorResponse, requireAuthenticatedRequest } from '@/lib/api-guards';
import { exportExtractionJobCsv } from '@/services/extraction.service';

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
    const { csvText, filename } = await exportExtractionJobCsv(auth.user.id, jobId);
    return new NextResponse(csvText, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    return jsonErrorResponse(err, 404, 'تعذر تصدير ملف CSV.');
  }
}
