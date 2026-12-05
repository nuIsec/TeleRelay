import { NextResponse, type NextRequest } from 'next/server';
import {
  attachSessionCookie,
  loginWithEmailPassword,
} from '@/services/auth.service';
import {
  checkRateLimit,
  emailLoginSchema,
  getClientIp,
  sanitizePublicError,
  verifySameOrigin,
} from '@/lib/security';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: 'طلب غير مصرح به.' }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'بيانات الطلب غير صالحة.' }, { status: 400 });
  }

  const parsed = emailLoginSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message || 'أدخل البريد الإلكتروني وكلمة المرور.';
    return NextResponse.json({ error: firstIssue }, { status: 400 });
  }

  const ip = getClientIp(req);
  const rl = checkRateLimit(`auth-login:${ip}:${parsed.data.email}`, 15, 15 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'تم تجاوز عدد محاولات تسجيل الدخول المسموح بها. انتظر قليلًا.' },
      { status: 429 }
    );
  }

  try {
    const { cookieValue, user } = await loginWithEmailPassword({
      req,
      email: parsed.data.email,
      password: parsed.data.password,
    });

    const res = NextResponse.json({
      ok: true,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.sessionRole,
      },
    });
    attachSessionCookie(res, req, cookieValue);
    return res;
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'INVALID_CREDENTIALS') {
      return NextResponse.json(
        { error: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.' },
        { status: 401 }
      );
    }
    if (msg === 'USER_ACCOUNT_DISABLED') {
      return NextResponse.json(
        { error: 'تم تعطيل هذا الحساب من قبل إدارة المنصة.' },
        { status: 403 }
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
      { error: sanitizePublicError(err, 'تعذر تسجيل الدخول حاليًا.') },
      { status: 500 }
    );
  }
}
