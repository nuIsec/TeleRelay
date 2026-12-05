import { NextResponse, type NextRequest } from 'next/server';
import { enforceCsrfOrigin } from '@/lib/api-guards';
import { adminEmailSchema, checkRateLimit, getClientIp } from '@/lib/security';
import {
  ADMIN_GENERIC_RESPONSE_MESSAGE,
  requestAdminMagicLink,
} from '@/services/admin-auth.service';

export async function POST(req: NextRequest) {
  const csrfErr = enforceCsrfOrigin(req);
  if (csrfErr) return csrfErr;

  const ip = getClientIp(req);
  const rl = checkRateLimit(`admin-magic:${ip}`, 5, 15 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'تم تجاوز عدد المحاولات المسموح به. يرجى الانتظار قبل المحاولة مجددًا.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'تنسيق البيانات غير صالح.' }, { status: 400 });
  }

  const parsed = adminEmailSchema.safeParse((body as { email?: unknown })?.email);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'صيغة البريد الإلكتروني غير صالحة.' },
      { status: 400 }
    );
  }

  const result = await requestAdminMagicLink({
    email: parsed.data,
    ipAddress: ip,
    requestOrigin: req.nextUrl.origin,
  });

  return NextResponse.json({
    ok: true,
    message: result.message || ADMIN_GENERIC_RESPONSE_MESSAGE,
  });
}
