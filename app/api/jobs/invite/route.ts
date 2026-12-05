import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { jsonErrorResponse, requireAuthenticatedRequest } from '@/lib/api-guards';
import { normalizeTelegramTarget } from '@/lib/security';
import {
  createAndStartInvitationJob,
  listUserInvitationJobs,
} from '@/services/invitation.service';

export const dynamic = 'force-dynamic';

const createInviteSchema = z.object({
  telegramAccountId: z.number().int().positive('اختر حساب Telegram صالحًا.'),
  csvFileId: z.number().int().positive('اختر ملف CSV صالحًا.'),
  target: z.string().min(1, 'أدخل رابط القناة أو الجروب المستهدف.').max(200),
  intervalSeconds: z.number().int().min(2, 'أقل فاصل زمني هو ثانيتان.').max(300),
});

export async function GET(req: NextRequest) {
  const auth = await requireAuthenticatedRequest(req);
  if (!auth.ok) return auth.response;

  try {
    const jobs = await listUserInvitationJobs(auth.user.id);
    return NextResponse.json({ jobs });
  } catch (err) {
    return jsonErrorResponse(err, 500, 'تعذر تحميل عمليات الإضافة.');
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

  const parsed = createInviteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'بيانات العملية غير صالحة.' },
      { status: 400 }
    );
  }

  try {
    const normalizedTarget = normalizeTelegramTarget(parsed.data.target);
    const job = await createAndStartInvitationJob({
      userId: auth.user.id,
      telegramAccountId: parsed.data.telegramAccountId,
      csvFileId: parsed.data.csvFileId,
      targetInput: normalizedTarget,
      intervalSeconds: parsed.data.intervalSeconds,
    });

    return NextResponse.json({ job }, { status: 201 });
  } catch (err) {
    return jsonErrorResponse(err, 400, 'تعذر بدء عملية إضافة الأعضاء.');
  }
}
