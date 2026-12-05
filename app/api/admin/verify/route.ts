import { NextResponse, type NextRequest } from 'next/server';
import { attachSessionCookie } from '@/services/auth.service';
import { verifyAndConsumeAdminMagicToken } from '@/services/admin-auth.service';
import { getAppUrl } from '@/lib/env';
import { checkRateLimit, getClientIp } from '@/lib/security';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const ip = getClientIp(req);
  const baseUrl = getAppUrl(req.nextUrl.origin);
  const rl = checkRateLimit(`admin-verify:${ip}`, 15, 15 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.redirect(new URL('/login-admin?status=rate_limited', baseUrl));
  }

  const token = req.nextUrl.searchParams.get('token') || '';

  try {
    const { cookieValue } = await verifyAndConsumeAdminMagicToken({
      rawToken: token,
      ipAddress: ip,
      userAgent: req.headers.get('user-agent') || '',
    });

    const res = NextResponse.redirect(new URL('/admin', baseUrl));
    attachSessionCookie(res, req, cookieValue);
    return res;
  } catch {
    return NextResponse.redirect(new URL('/login-admin?status=invalid_or_expired', baseUrl));
  }
}
