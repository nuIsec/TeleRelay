import { NextResponse, type NextRequest } from 'next/server';
import { enforceCsrfOrigin } from '@/lib/api-guards';
import {
  clearSessionCookie,
  revokeSessionByCookieValue,
  SESSION_COOKIE_NAME,
} from '@/services/auth.service';

export async function POST(req: NextRequest) {
  const csrfErr = enforceCsrfOrigin(req);
  if (csrfErr) return csrfErr;

  const cookieVal = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  await revokeSessionByCookieValue(cookieVal);

  const res = NextResponse.json({ ok: true });
  clearSessionCookie(res, req);
  return res;
}
