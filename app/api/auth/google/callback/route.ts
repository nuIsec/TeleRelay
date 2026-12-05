import { NextResponse, type NextRequest } from 'next/server';
import {
  attachSessionCookie,
  buildCookieOptions,
  completeGoogleOAuthCallback,
  OAUTH_STATE_COOKIE_NAME,
} from '@/services/auth.service';
import { getAppUrl } from '@/lib/env';
import { isHttpsRequest } from '@/lib/security';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const forwardedHost =
    req.headers.get('x-forwarded-host')?.split(',')[0]?.trim() || req.headers.get('host');
  const forwardedProto =
    req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() ||
    (isHttpsRequest(req) ? 'https' : 'http');
  const requestOrigin = forwardedHost ? `${forwardedProto}://${forwardedHost}` : req.nextUrl.origin;
  const baseUrl = getAppUrl(requestOrigin);
  const code = req.nextUrl.searchParams.get('code');
  const state = req.nextUrl.searchParams.get('state');
  const errorParam = req.nextUrl.searchParams.get('error');

  if (errorParam || !code || !state) {
    return NextResponse.redirect(new URL('/?auth_notice=oauth_cancelled', baseUrl));
  }

  const stateCookie = req.cookies.get(OAUTH_STATE_COOKIE_NAME)?.value;

  try {
    const { cookieValue } = await completeGoogleOAuthCallback({
      req,
      code,
      state,
      stateCookie,
    });

    const res = NextResponse.redirect(new URL('/dashboard', baseUrl));
    // Clear one-time state cookie and attach new authenticated session cookie
    res.cookies.set(OAUTH_STATE_COOKIE_NAME, '', buildCookieOptions(isHttpsRequest(req), 0));
    attachSessionCookie(res, req, cookieValue);
    return res;
  } catch (err) {
    const codeKey =
      err instanceof Error && err.message === 'USER_ACCOUNT_DISABLED'
        ? 'account_disabled'
        : 'oauth_failed';
    const res = NextResponse.redirect(new URL(`/?auth_notice=${codeKey}`, baseUrl));
    res.cookies.set(OAUTH_STATE_COOKIE_NAME, '', buildCookieOptions(isHttpsRequest(req), 0));
    return res;
  }
}
