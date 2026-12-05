import { NextResponse, type NextRequest } from 'next/server';
import { getCurrentUserFromRequest, type AuthenticatedUser } from '@/services/auth.service';
import { sanitizePublicError, verifySameOrigin } from './security';

export type GuardResult =
  | { ok: true; user: AuthenticatedUser }
  | { ok: false; response: NextResponse };

export function enforceCsrfOrigin(req: NextRequest): NextResponse | null {
  if (!verifySameOrigin(req)) {
    return NextResponse.json(
      { error: 'تم رفض الطلب بسبب عدم تطابق مصدر الطلب (CSRF).' },
      { status: 403 }
    );
  }
  return null;
}

export async function requireAuthenticatedRequest(req: NextRequest): Promise<GuardResult> {
  const csrfErr = enforceCsrfOrigin(req);
  if (csrfErr) return { ok: false, response: csrfErr };

  const user = await getCurrentUserFromRequest(req);
  if (!user) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'يجب تسجيل الدخول أولًا.' }, { status: 401 }),
    };
  }
  return { ok: true, user };
}

export async function requireAdminRequest(req: NextRequest): Promise<GuardResult> {
  const auth = await requireAuthenticatedRequest(req);
  if (!auth.ok) return auth;

  if (auth.user.sessionRole !== 'admin' || auth.user.role !== 'admin') {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'غير مصرح لك بالوصول إلى مسارات الإدارة.' },
        { status: 403 }
      ),
    };
  }
  return auth;
}

export function jsonErrorResponse(err: unknown, status = 400, fallback?: string): NextResponse {
  return NextResponse.json(
    { error: sanitizePublicError(err, fallback) },
    { status }
  );
}
