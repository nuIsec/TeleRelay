import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import type { NextRequest, NextResponse } from 'next/server';
import { OAuth2Client } from 'google-auth-library';
import type { RowDataPacket } from 'mysql2/promise';
import { executeSql, isMysqlConfigured, queryOne, writeAuditLog } from '@/lib/db';
import {
  generateSecureToken,
  hashPassword,
  hashToken,
  timingSafeEqualStrings,
  verifyPassword,
} from '@/lib/crypto';
import { getAppUrl, getSubsystemConfigStatus } from '@/lib/env';
import { getClientIp, isHttpsRequest } from '@/lib/security';

export const SESSION_COOKIE_NAME = 'tr_session';
export const OAUTH_STATE_COOKIE_NAME = 'tr_oauth_state';
const SESSION_TTL_HOURS = 24 * 7; // 7 days

export interface AuthenticatedUser {
  id: number;
  email: string;
  name: string | null;
  avatarUrl: string | null;
  role: 'user' | 'admin';
  isDisabled: boolean;
  sessionRole: 'user' | 'admin';
  sessionId: number;
}

interface SessionUserRow extends RowDataPacket {
  session_id: number;
  session_role: 'user' | 'admin';
  user_id: number;
  email: string;
  name: string | null;
  avatar_url: string | null;
  user_role: 'user' | 'admin';
  is_disabled: number;
}

interface UserRow extends RowDataPacket {
  id: number;
  google_sub: string | null;
  email: string;
  name: string | null;
  avatar_url: string | null;
  password_hash: string | null;
  role: 'user' | 'admin';
  is_disabled: number;
}

function getSessionSigningSecret(): string {
  const secret = process.env.SESSION_SECRET?.trim();
  if (!secret || secret.length < 16) {
    throw new Error('SESSION_SECRET is missing or too short.');
  }
  return secret;
}

function signCookieToken(rawToken: string): string {
  const secret = getSessionSigningSecret();
  const sig = crypto.createHmac('sha256', secret).update(rawToken, 'utf8').digest('hex');
  return `${rawToken}.${sig}`;
}

function verifySignedCookieToken(cookieValue: string | undefined): string | null {
  if (!cookieValue) return null;
  const dotIdx = cookieValue.indexOf('.');
  if (dotIdx <= 0) return null;
  const rawToken = cookieValue.slice(0, dotIdx);
  const sig = cookieValue.slice(dotIdx + 1);
  if (!/^[a-f0-9]{64}$/i.test(rawToken) || !/^[a-f0-9]{64}$/i.test(sig)) {
    return null;
  }

  try {
    const expected = crypto
      .createHmac('sha256', getSessionSigningSecret())
      .update(rawToken, 'utf8')
      .digest('hex');
    if (!timingSafeEqualStrings(sig.toLowerCase(), expected.toLowerCase())) {
      return null;
    }
    return rawToken;
  } catch {
    return null;
  }
}

export function buildCookieOptions(isHttps: boolean, maxAgeSeconds: number) {
  return {
    httpOnly: true,
    secure: isHttps,
    sameSite: (isHttps ? 'none' : 'lax') as 'none' | 'lax',
    path: '/',
    maxAge: maxAgeSeconds,
    ...(isHttps ? { partitioned: true } : {}),
  };
}

export async function createUserSession(params: {
  userId: number;
  sessionRole: 'user' | 'admin';
  ipAddress: string;
  userAgent: string;
}): Promise<{ cookieValue: string; expiresAt: Date }> {
  const rawToken = generateSecureToken(32);
  const sessionHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_HOURS * 3600 * 1000);

  await executeSql(
    `INSERT INTO user_sessions (user_id, session_hash, role, ip_address, user_agent, expires_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      params.userId,
      sessionHash,
      params.sessionRole,
      params.ipAddress.slice(0, 64),
      params.userAgent.slice(0, 512),
      expiresAt,
    ]
  );

  return {
    cookieValue: signCookieToken(rawToken),
    expiresAt,
  };
}

export async function getAuthenticatedUserFromCookieValue(
  cookieValue: string | undefined
): Promise<AuthenticatedUser | null> {
  if (!isMysqlConfigured()) return null;
  const rawToken = verifySignedCookieToken(cookieValue);
  if (!rawToken) return null;

  const sessionHash = hashToken(rawToken);
  const row = await queryOne<SessionUserRow>(
    `SELECT
       s.id AS session_id,
       s.role AS session_role,
       u.id AS user_id,
       u.email,
       u.name,
       u.avatar_url,
       u.role AS user_role,
       u.is_disabled
     FROM user_sessions s
     INNER JOIN users u ON u.id = s.user_id
     WHERE s.session_hash = ?
       AND s.revoked_at IS NULL
       AND s.expires_at > UTC_TIMESTAMP()
     LIMIT 1`,
    [sessionHash]
  );

  if (!row || row.is_disabled === 1) {
    return null;
  }

  return {
    id: Number(row.user_id),
    email: row.email,
    name: row.name,
    avatarUrl: row.avatar_url,
    role: row.user_role,
    isDisabled: row.is_disabled === 1,
    sessionRole: row.session_role,
    sessionId: Number(row.session_id),
  };
}

export async function getCurrentUserFromCookies(): Promise<AuthenticatedUser | null> {
  const cookieStore = await cookies();
  const val = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return getAuthenticatedUserFromCookieValue(val);
}

export async function getCurrentUserFromRequest(
  req: NextRequest
): Promise<AuthenticatedUser | null> {
  const val = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  return getAuthenticatedUserFromCookieValue(val);
}

export async function revokeSessionByCookieValue(cookieValue: string | undefined): Promise<void> {
  if (!isMysqlConfigured()) return;
  const rawToken = verifySignedCookieToken(cookieValue);
  if (!rawToken) return;
  const sessionHash = hashToken(rawToken);
  await executeSql(
    `UPDATE user_sessions SET revoked_at = UTC_TIMESTAMP() WHERE session_hash = ? AND revoked_at IS NULL`,
    [sessionHash]
  );
}

export function getGoogleOAuthClient(fallbackOrigin?: string): OAuth2Client {
  const status = getSubsystemConfigStatus().googleOAuth;
  if (!status.configured) {
    throw new Error('GOOGLE_OAUTH_NOT_CONFIGURED');
  }
  const clientId = process.env.GOOGLE_CLIENT_ID!.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET!.trim();
  const callbackUrl =
    process.env.GOOGLE_CALLBACK_URL?.trim() || `${getAppUrl(fallbackOrigin)}/api/auth/google/callback`;

  return new OAuth2Client(clientId, clientSecret, callbackUrl);
}

export function createGoogleAuthorizationRedirect(req: NextRequest): {
  authUrl: string;
  signedState: string;
} {
  const client = getGoogleOAuthClient(req.nextUrl.origin);
  const rawState = generateSecureToken(24);
  const signedState = signCookieToken(rawState);

  const authUrl = client.generateAuthUrl({
    access_type: 'online',
    scope: ['openid', 'email', 'profile'],
    state: rawState,
    prompt: 'select_account',
  });

  return { authUrl, signedState };
}

export async function completeGoogleOAuthCallback(params: {
  req: NextRequest;
  code: string;
  state: string;
  stateCookie: string | undefined;
}): Promise<{ cookieValue: string; user: AuthenticatedUser }> {
  const verifiedState = verifySignedCookieToken(params.stateCookie);
  if (!verifiedState || !timingSafeEqualStrings(verifiedState, params.state)) {
    throw new Error('INVALID_OAUTH_STATE');
  }

  const client = getGoogleOAuthClient(params.req.nextUrl.origin);
  const { tokens } = await client.getToken(params.code);
  if (!tokens.id_token) {
    throw new Error('MISSING_GOOGLE_ID_TOKEN');
  }

  const ticket = await client.verifyIdToken({
    idToken: tokens.id_token,
    audience: process.env.GOOGLE_CLIENT_ID!.trim(),
  });
  const payload = ticket.getPayload();
  if (!payload || !payload.sub || !payload.email || !payload.email_verified) {
    throw new Error('GOOGLE_EMAIL_NOT_VERIFIED');
  }

  const googleSub = payload.sub;
  const email = payload.email.toLowerCase();
  const name = payload.name || email.split('@')[0];
  const avatarUrl = payload.picture || null;

  // Upsert user strictly as role = 'user' (NEVER grant admin via Google OAuth)
  let existing = await queryOne<UserRow>(
    `SELECT id, google_sub, email, name, avatar_url, role, is_disabled
     FROM users
     WHERE google_sub = ? OR email = ?
     LIMIT 1`,
    [googleSub, email]
  );

  let userId: number;
  if (!existing) {
    const insertRes = await executeSql(
      `INSERT INTO users (google_sub, email, name, avatar_url, role, last_login_at)
       VALUES (?, ?, ?, ?, 'user', UTC_TIMESTAMP())`,
      [googleSub, email, name.slice(0, 255), avatarUrl ? avatarUrl.slice(0, 512) : null]
    );
    userId = Number(insertRes.insertId);
  } else {
    if (existing.is_disabled === 1) {
      throw new Error('USER_ACCOUNT_DISABLED');
    }
    userId = Number(existing.id);
    await executeSql(
      `UPDATE users
       SET google_sub = COALESCE(google_sub, ?),
           name = ?,
           avatar_url = ?,
           last_login_at = UTC_TIMESTAMP()
       WHERE id = ?`,
      [googleSub, name.slice(0, 255), avatarUrl ? avatarUrl.slice(0, 512) : null, userId]
    );
  }

  const ipAddress = getClientIp(params.req);
  const userAgent = params.req.headers.get('user-agent') || '';
  // Session Fixation prevention: always mint a brand-new session token on login
  const session = await createUserSession({
    userId,
    sessionRole: 'user',
    ipAddress,
    userAgent,
  });

  await writeAuditLog({
    userId,
    level: 'info',
    category: 'auth.google',
    message: 'User signed in via Google OAuth',
    ipAddress,
  });

  const user = await getAuthenticatedUserFromCookieValue(session.cookieValue);
  if (!user) {
    throw new Error('SESSION_CREATION_FAILED');
  }

  return { cookieValue: session.cookieValue, user };
}

export function attachSessionCookie(
  res: NextResponse,
  req: NextRequest,
  cookieValue: string
): void {
  const https = isHttpsRequest(req);
  res.cookies.set(
    SESSION_COOKIE_NAME,
    cookieValue,
    buildCookieOptions(https, SESSION_TTL_HOURS * 3600)
  );
}

export function clearSessionCookie(res: NextResponse, req: NextRequest): void {
  const https = isHttpsRequest(req);
  res.cookies.set(SESSION_COOKIE_NAME, '', buildCookieOptions(https, 0));
}

const DUMMY_PASSWORD_HASH =
  'scrypt$16384$8$1$00000000000000000000000000000000$00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000';

export async function registerWithEmailPassword(params: {
  req: NextRequest;
  email: string;
  password: string;
  name?: string;
}): Promise<{ cookieValue: string; user: AuthenticatedUser }> {
  if (!isMysqlConfigured()) {
    throw new Error('DATABASE_NOT_CONFIGURED');
  }
  getSessionSigningSecret();

  const normalizedEmail = params.email.trim().toLowerCase();
  const displayName =
    params.name && params.name.trim().length > 0
      ? params.name.trim().slice(0, 255)
      : normalizedEmail.split('@')[0].slice(0, 255);

  const existing = await queryOne<UserRow>(
    `SELECT id, google_sub, email, password_hash, is_disabled
     FROM users
     WHERE email = ?
     LIMIT 1`,
    [normalizedEmail]
  );

  if (existing) {
    throw new Error('EMAIL_ALREADY_REGISTERED');
  }

  const passwordHash = await hashPassword(params.password);
  const insertRes = await executeSql(
    `INSERT INTO users (email, name, password_hash, role, last_login_at)
     VALUES (?, ?, ?, 'user', UTC_TIMESTAMP())`,
    [normalizedEmail, displayName, passwordHash]
  );

  const userId = Number(insertRes.insertId);
  const ipAddress = getClientIp(params.req);
  const userAgent = params.req.headers.get('user-agent') || '';

  const session = await createUserSession({
    userId,
    sessionRole: 'user',
    ipAddress,
    userAgent,
  });

  await writeAuditLog({
    userId,
    level: 'info',
    category: 'auth.register_email',
    message: 'User registered via email and password',
    ipAddress,
  });

  const user = await getAuthenticatedUserFromCookieValue(session.cookieValue);
  if (!user) {
    throw new Error('SESSION_CREATION_FAILED');
  }

  return { cookieValue: session.cookieValue, user };
}

export async function loginWithEmailPassword(params: {
  req: NextRequest;
  email: string;
  password: string;
}): Promise<{ cookieValue: string; user: AuthenticatedUser }> {
  if (!isMysqlConfigured()) {
    throw new Error('DATABASE_NOT_CONFIGURED');
  }
  getSessionSigningSecret();

  const normalizedEmail = params.email.trim().toLowerCase();
  const existing = await queryOne<UserRow>(
    `SELECT id, email, name, avatar_url, password_hash, role, is_disabled
     FROM users
     WHERE email = ?
     LIMIT 1`,
    [normalizedEmail]
  );

  const hashToCheck = existing?.password_hash || DUMMY_PASSWORD_HASH;
  const passwordValid = await verifyPassword(params.password, hashToCheck);

  if (!existing || !existing.password_hash || !passwordValid) {
    throw new Error('INVALID_CREDENTIALS');
  }

  if (existing.is_disabled === 1) {
    throw new Error('USER_ACCOUNT_DISABLED');
  }

  const userId = Number(existing.id);
  const ipAddress = getClientIp(params.req);
  const userAgent = params.req.headers.get('user-agent') || '';

  await executeSql(
    `UPDATE users SET last_login_at = UTC_TIMESTAMP() WHERE id = ?`,
    [userId]
  );

  // Strictly mint 'user' session role (admins must authenticate via /login-admin)
  const session = await createUserSession({
    userId,
    sessionRole: 'user',
    ipAddress,
    userAgent,
  });

  await writeAuditLog({
    userId,
    level: 'info',
    category: 'auth.login_email',
    message: 'User signed in via email and password',
    ipAddress,
  });

  const user = await getAuthenticatedUserFromCookieValue(session.cookieValue);
  if (!user) {
    throw new Error('SESSION_CREATION_FAILED');
  }

  return { cookieValue: session.cookieValue, user };
}

