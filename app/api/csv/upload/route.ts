import { NextResponse, type NextRequest } from 'next/server';
import { jsonErrorResponse, requireAuthenticatedRequest } from '@/lib/api-guards';
import { MAX_CSV_BYTES } from '@/lib/csv';
import { listUserCsvFiles, uploadAndStoreCsvForUser } from '@/services/invitation.service';

export const dynamic = 'force-dynamic';

const ALLOWED_CSV_MIMES = new Set([
  'text/csv',
  'application/csv',
  'application/vnd.ms-excel',
  'text/plain',
  '',
]);

export async function GET(req: NextRequest) {
  const auth = await requireAuthenticatedRequest(req);
  if (!auth.ok) return auth.response;

  try {
    const files = await listUserCsvFiles(auth.user.id);
    return NextResponse.json({ files });
  } catch (err) {
    return jsonErrorResponse(err, 500, 'تعذر تحميل ملفات CSV.');
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAuthenticatedRequest(req);
  if (!auth.ok) return auth.response;

  try {
    const formData = await req.formData();
    const file = formData.get('file');
    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'يرجى اختيار ملف CSV صالح.' }, { status: 400 });
    }

    if (!file.name.toLowerCase().endsWith('.csv')) {
      return NextResponse.json({ error: 'يُسمح برفع ملفات بامتداد .csv فقط.' }, { status: 400 });
    }

    if (!ALLOWED_CSV_MIMES.has(file.type.toLowerCase())) {
      return NextResponse.json({ error: 'نوع الملف (MIME Type) غير مسموح به.' }, { status: 400 });
    }

    if (file.size === 0 || file.size > MAX_CSV_BYTES) {
      return NextResponse.json(
        { error: 'حجم الملف غير صالح أو يتجاوز الحد الأقصى (5 ميجابايت).' },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const uploaded = await uploadAndStoreCsvForUser({
      userId: auth.user.id,
      filename: file.name,
      buffer,
    });

    return NextResponse.json({ file: uploaded }, { status: 201 });
  } catch (err) {
    return jsonErrorResponse(err, 400, 'فشل التحقق من ملف CSV.');
  }
}
