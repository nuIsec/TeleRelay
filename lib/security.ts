import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { getAppUrl, isTrustProxyEnabled } from './env.ts';

// Sliding-window in-memory rate limiter (safe for single-instance Node deployment on AlwaysData)
const rateBuckets = new Map<string, number[]>();

export function checkRateLimit(
  bucketKey: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  const windowStart = now - windowMs;
  const timestamps = (rateBuckets.get(bucketKey) || []).filter((t) => t > windowStart);

  if (timestamps.length >= maxRequests) {
    const oldest = timestamps[0];
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    rateBuckets.set(bucketKey, timestamps);
    return { allowed: false, retryAfterSeconds };
  }

  timestamps.push(now);
  rateBuckets.set(bucketKey, timestamps);

  // Periodic cleanup if map grows
  if (rateBuckets.size > 5000) {
    for (const [key, list] of rateBuckets.entries()) {
      if (list.every((t) => t <= windowStart)) {
        rateBuckets.delete(key);
      }
    }
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

export function resetRateLimitsForTests(): void {
  rateBuckets.clear();
}

export function getClientIp(req: NextRequest): string {
  if (isTrustProxyEnabled()) {
    const forwarded = req.headers.get('x-forwarded-for');
    if (forwarded) {
      const first = forwarded.split(',')[0]?.trim();
      if (first) return first.slice(0, 64);
    }
    const realIp = req.headers.get('x-real-ip')?.trim();
    if (realIp) return realIp.slice(0, 64);
  }
  return '127.0.0.1';
}

export function isHttpsRequest(req: NextRequest): boolean {
  if (isTrustProxyEnabled()) {
    const proto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
    if (proto === 'https') return true;
  }
  return req.nextUrl.protocol === 'https:';
}

/**
 * Verifies same-origin for CSRF protection on state-changing cookie-authenticated requests.
 */
export function verifySameOrigin(req: NextRequest): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }

  const origin = req.headers.get('origin');
  const referer = req.headers.get('referer');
  const host = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim() || req.headers.get('host');
  const appHost = (() => {
    try {
      return new URL(getAppUrl()).host;
    } catch {
      return null;
    }
  })();

  const allowedHosts = new Set<string>();
  if (host) allowedHosts.add(host.toLowerCase());
  if (appHost) allowedHosts.add(appHost.toLowerCase());

  if (origin) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      return allowedHosts.has(originHost);
    } catch {
      return false;
    }
  }

  if (referer) {
    try {
      const refererHost = new URL(referer).host.toLowerCase();
      return allowedHosts.has(refererHost);
    } catch {
      return false;
    }
  }

  // Allow non-browser or strict same-origin header when X-Requested-With is explicitly sent
  return req.headers.get('x-requested-with') === 'XMLHttpRequest';
}

export const phoneSchema = z
  .string()
  .trim()
  .regex(/^\+[1-9][0-9]{6,14}$/, 'أدخل رقم هاتف دولي صحيح يبدأ بعلامة + ومفتاح الدولة.');

export const otpCodeSchema = z
  .string()
  .trim()
  .regex(/^[0-9]{4,8}$/, 'كود التحقق يجب أن يتكون من أرقام فقط.');

export const twoFactorPasswordSchema = z
  .string()
  .min(1, 'كلمة مرور التحقق بخطوتين مطلوبة.')
  .max(256, 'كلمة المرور طويلة جدًا.');

export const adminEmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email('صيغة البريد الإلكتروني غير صالحة.')
  .max(254);

export const accountPasswordSchema = z
  .string()
  .min(8, 'يجب أن تتكون كلمة المرور من 8 أحرف على الأقل.')
  .max(128, 'كلمة المرور طويلة جدًا.')
  .refine(
    (val) => /[a-zA-Z\u0600-\u06FF]/.test(val) && /[0-9]/.test(val),
    'يجب أن تحتوي كلمة المرور على حرف واحد ورقم واحد على الأقل.'
  );

export const emailRegisterSchema = z.object({
  email: adminEmailSchema,
  password: accountPasswordSchema,
  name: z
    .string()
    .trim()
    .max(120, 'الاسم طويل جدًا.')
    .optional(),
});

export const emailLoginSchema = z.object({
  email: adminEmailSchema,
  password: z.string().min(1, 'كلمة المرور مطلوبة.').max(128),
});

/**
 * Parses and normalizes Telegram channel/group targets while blocking SSRF/arbitrary URLs.
 */
export function normalizeTelegramTarget(rawInput: string): string {
  const input = rawInput.trim();
  if (!input || input.length > 200) {
    throw new Error('رابط القناة أو الجروب غير صالح.');
  }

  // Reject any non-Telegram URL or internal IP/localhost attempts
  if (/^(javascript|data|file|ftp):/i.test(input)) {
    throw new Error('صيغة الرابط غير مسموحة.');
  }

  // @username
  if (/^@[a-zA-Z][a-zA-Z0-9_]{3,31}$/.test(input)) {
    return input.slice(1);
  }

  // Plain username
  if (/^[a-zA-Z][a-zA-Z0-9_]{3,31}$/.test(input)) {
    return input;
  }

  // Marked numeric chat/channel ID (e.g. -1001234567890)
  if (/^-100[0-9]{5,15}$/.test(input) || /^-[0-9]{5,15}$/.test(input)) {
    return input;
  }

  // Full URL: strictly allow t.me or telegram.me only (SSRF guard)
  const withScheme = input.startsWith('http://') || input.startsWith('https://')
    ? input
    : `https://${input}`;

  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    throw new Error('أدخل رابط t.me صالح أو @username.');
  }

  const host = parsed.hostname.toLowerCase();
  if (host !== 't.me' && host !== 'telegram.me' && host !== 'www.t.me') {
    throw new Error('يُسمح فقط بروابط Telegram الرسمية (t.me).');
  }

  const cleanPath = parsed.pathname.replace(/^\/+|\/+$/g, '');
  if (!cleanPath || cleanPath.includes('..')) {
    throw new Error('مسار رابط Telegram غير صالح.');
  }

  // Invite link: t.me/+HASH or t.me/joinchat/HASH
  if (cleanPath.startsWith('+') && /^\+[a-zA-Z0-9_-]{8,64}$/.test(cleanPath)) {
    return `https://t.me/${cleanPath}`;
  }
  if (cleanPath.startsWith('joinchat/')) {
    const hash = cleanPath.slice('joinchat/'.length);
    if (/^[a-zA-Z0-9_-]{8,64}$/.test(hash)) {
      return `https://t.me/joinchat/${hash}`;
    }
  }

  // Public username path: t.me/username(/postId)?
  const firstSegment = cleanPath.split('/')[0];
  if (/^[a-zA-Z][a-zA-Z0-9_]{3,31}$/.test(firstSegment)) {
    return firstSegment;
  }

  throw new Error('تعذر استخراج معرف القناة أو الجروب من الرابط.');
}

export function sanitizeCsvFilename(name: string): string {
  const base = name.split(/[/\\]/).pop() || 'upload.csv';
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
  if (!cleaned.toLowerCase().endsWith('.csv')) {
    return `${cleaned}.csv`;
  }
  return cleaned;
}

export function sanitizePublicError(err: unknown, fallback = 'حدث خطأ غير متوقع أثناء تنفيذ الطلب.'): string {
  if (!err) return fallback;
  const msg = err instanceof Error ? err.message : String(err);

  // Never leak stack traces, SQL errors, filesystem paths, or env secrets
  if (
    /ECONNREFUSED|ER_|SELECT |INSERT |UPDATE |DELETE |password|secret|ENCRYPTION_KEY|SESSION_SECRET|at Object\.|\/app\//i.test(
      msg
    )
  ) {
    return fallback;
  }

  return msg.slice(0, 260);
}
