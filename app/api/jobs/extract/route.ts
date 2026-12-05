import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { jsonErrorResponse, requireAuthenticatedRequest } from '@/lib/api-guards';
import { normalizeTelegramTarget } from '@/lib/security';
import { getActiveTelegramAccount } from '@/services/telegram-account.service';
import {
  createAndStartExtractionJob,
  listUserExtractionJobs,
} from '@/services/extraction.service';

export const dynamic = 'force-dynamic';

const createExtractionSchema = z.object({
  target: z.string().min(1, 'أدخل رابط القناة أو الجروب.').max(200),
  accountId: z.number().int().positive().optional(),
});

export async function GET(req: NextRequest) {
  const auth = await requireAuthenticatedRequest(req);
  if (!auth.ok) return auth.response;

  try {
    const jobs = await listUserExtractionJobs(auth.user.id);
    return NextResponse.json({ jobs });
  } catch (err) {
    return jsonErrorResponse(err, 500, 'تعذر تحميل مهام الاستخراج.');
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAuthenticatedRequest(req);
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'تنسيق الطلب غير صالح.' }, { status: 400 });
  }

  const parsed = createExtractionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'بيانات الاستخراج غير صالحة.' },
      { status: 400 }
    );
  }

  try {
    const normalizedTarget = normalizeTelegramTarget(parsed.data.target);
    let accountId = parsed.data.accountId;
    if (!accountId) {
      const active = await getActiveTelegramAccount(auth.user.id);
      if (!active) {
        return NextResponse.json(
          { error: 'قم بربط حساب Telegram الخاص بك لتفعيل وظائف المنصة.' },
          { status: 400 }
        );
      }
      accountId = active.id;
    }

    const job = await createAndStartExtractionJob({
      userId: auth.user.id,
      telegramAccountId: accountId,
      targetInput: normalizedTarget,
    });

    return NextResponse.json({ job }, { status: 201 });
  } catch (err) {
    return jsonErrorResponse(err, 400, 'تعذر بدء عملية استخراج المعرفات.');
  }
}
