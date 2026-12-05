import { NextResponse, type NextRequest } from 'next/server';
import { jsonErrorResponse, requireAuthenticatedRequest } from '@/lib/api-guards';
import { checkRateLimit, getClientIp, phoneSchema } from '@/lib/security';
import { startTelegramAuthFlow } from '@/services/telegram-account.service';

export async function POST(req: NextRequest) {
  const auth = await requireAuthenticatedRequest(req);
  if (!auth.ok) return auth.response;

  const ip = getClientIp(req);
  const rl = checkRateLimit(`tg-otp-send:${auth.user.id}:${ip}`, 5, 10 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'تم تجاوز الحد المسموح لطلبات إرسال كود التحقق. حاول لاحقًا.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'تنسيق الطلب غير صالح.' }, { status: 400 });
  }

  const parsed = phoneSchema.safeParse((body as { phone?: unknown })?.phone);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'رقم الهاتف غير صالح.' },
      { status: 400 }
    );
  }

  try {
    const result = await startTelegramAuthFlow({
      userId: auth.user.id,
      phone: parsed.data,
      ipAddress: ip,
    });
    return NextResponse.json(result);
  } catch (err) {
    return jsonErrorResponse(err, 400, 'تعذر إرسال كود التحقق عبر Telegram.');
  }
}
