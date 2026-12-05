import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { jsonErrorResponse, requireAuthenticatedRequest } from '@/lib/api-guards';
import { checkRateLimit, getClientIp, otpCodeSchema } from '@/lib/security';
import { verifyTelegramAuthCode } from '@/services/telegram-account.service';

const verifyCodeBodySchema = z.object({
  flowToken: z.string().regex(/^[a-f0-9]{48}$/i, 'رمز الجلسة المؤقت غير صالح.'),
  code: otpCodeSchema,
});

export async function POST(req: NextRequest) {
  const auth = await requireAuthenticatedRequest(req);
  if (!auth.ok) return auth.response;

  const ip = getClientIp(req);
  const rl = checkRateLimit(`tg-otp-verify:${auth.user.id}:${ip}`, 10, 10 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'تم تجاوز عدد محاولات التحقق. حاول لاحقًا.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'تنسيق الطلب غير صالح.' }, { status: 400 });
  }

  const parsed = verifyCodeBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'بيانات التحقق غير صالحة.' },
      { status: 400 }
    );
  }

  try {
    const result = await verifyTelegramAuthCode({
      userId: auth.user.id,
      flowToken: parsed.data.flowToken,
      phoneCode: parsed.data.code,
      ipAddress: ip,
    });
    return NextResponse.json(result);
  } catch (err) {
    return jsonErrorResponse(err, 400, 'كود التحقق غير صحيح أو منتهي الصلاحية.');
  }
}
