import { NextResponse, type NextRequest } from 'next/server';
import {
  attachSessionCookie,
  registerWithEmailPassword,
} from '@/services/auth.service';
import {
  checkRateLimit,
  emailRegisterSchema,
  getClientIp,
  sanitizePublicError,
  verifySameOrigin,
} from '@/lib/security';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: 'طلب غير مصرح به.' }, { status: 403 });
  }

  const ip = getClientIp(req);
  const rl = checkRateLimit(`auth-register:${ip}`, 10, 15 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'تم تجاوز عدد محاولات التسجيل المسموح بها. حاول بعد قليل.' },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'بيانات الطلب غير صالحة.' }, { status: 400 });
  }

  const parsed = emailRegisterSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message || 'تأكد من صحة الحقول المدخلة.';
    return NextResponse.json({ error: firstIssue }, { status: 400 });
  }

  try {
    const { cookieValue, user } = await registerWithEmailPassword({
      req,
      email: parsed.data.email,
      password: parsed.data.password,
      name: parsed.data.name,
    });

    const res = NextResponse.json(
      {
        ok: true,
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.sessionRole,
        },
      },
      { status: 201 }
    );
    attachSessionCookie(res, req, cookieValue);
    return res;
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'EMAIL_ALREADY_REGISTERED') {
      return NextResponse.json(
        { error: 'هذا البريد الإلكتروني مسجل مسبقًا. يرجى تسجيل الدخول.' },
        { status: 409 }
      );
    }
    if (
      msg === 'DATABASE_NOT_CONFIGURED' ||
      msg.includes('SESSION_SECRET')
    ) {
      return NextResponse.json(
        { error: 'قاعدة بيانات MySQL أو مفتاح الجلسات غير مهيأة على الخادم حاليًا.' },
        { status: 503 }
      );
    }
    return NextResponse.json(
      { error: sanitizePublicError(err, 'تعذر إنشاء الحساب حاليًا.') },
      { status: 500 }
    );
  }
}
