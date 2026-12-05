import { NextResponse, type NextRequest } from 'next/server';
import {
  buildCookieOptions,
  createGoogleAuthorizationRedirect,
  OAUTH_STATE_COOKIE_NAME,
} from '@/services/auth.service';
import { checkRateLimit, getClientIp, isHttpsRequest } from '@/lib/security';
import { getAppUrl } from '@/lib/env';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`oauth-init:${ip}`, 30, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'تم تجاوز الحد المسموح لطلبات تسجيل الدخول. حاول لاحقًا.' },
      { status: 429 }
    );
  }

  try {
    const { authUrl, signedState } = createGoogleAuthorizationRedirect(req);
    const res = NextResponse.redirect(authUrl);
    res.cookies.set(
      OAUTH_STATE_COOKIE_NAME,
      signedState,
      buildCookieOptions(isHttpsRequest(req), 600)
    );
    return res;
  } catch {
    const forwardedHost =
      req.headers.get('x-forwarded-host')?.split(',')[0]?.trim() || req.headers.get('host');
    const forwardedProto =
      req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() ||
      (isHttpsRequest(req) ? 'https' : 'http');
    const requestOrigin = forwardedHost ? `${forwardedProto}://${forwardedHost}` : req.nextUrl.origin;
    const fallbackUrl = new URL('/?auth_notice=oauth_not_configured', getAppUrl(requestOrigin));
    return NextResponse.redirect(fallbackUrl);
  }
}
