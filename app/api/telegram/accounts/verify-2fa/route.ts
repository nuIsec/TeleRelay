import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { jsonErrorResponse, requireAuthenticatedRequest } from '@/lib/api-guards';
import { checkRateLimit, getClientIp, twoFactorPasswordSchema } from '@/lib/security';
import { verifyTelegramAuth2FA } from '@/services/telegram-account.service';

const verify2faSchema = z.object({
  flowToken: z.string().regex(/^[a-f0-9]{48}$/i, 'رمز الجلسة المؤقت غير صالح.'),
  password: twoFactorPasswordSchema,
});

export async function POST(req: NextRequest) {
  const auth = await requireAuthenticatedRequest(req);
  if (!auth.ok) return auth.response;

  const ip = getClientIp(req);
  const rl = checkRateLimit(`tg-2fa:${auth.user.id}:${ip}`, 10, 10 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'تم تجاوز عدد محاولات التحقق بخطوتين.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'تنسيق الطلب غير صالح.' }, { status: 400 });
  }

  const parsed = verify2faSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'كلمة المرور غير صالحة.' },
      { status: 400 }
    );
  }

  try {
    const result = await verifyTelegramAuth2FA({
      userId: auth.user.id,
      flowToken: parsed.data.flowToken,
      password: parsed.data.password,
      ipAddress: ip,
    });
    return NextResponse.json(result);
  } catch (err) {
    return jsonErrorResponse(err, 400, 'كلمة مرور التحقق بخطوتين غير صحيحة.');
  }
}
