import type { RowDataPacket } from 'mysql2/promise';
import { executeSql, isMysqlConfigured, queryOne, writeAuditLog } from '@/lib/db';
import { generateSecureToken, hashToken, timingSafeEqualStrings } from '@/lib/crypto';
import { getAppUrl } from '@/lib/env';
import { sendAdminMagicLinkEmail } from './email.service';
import { createUserSession, type AuthenticatedUser, getAuthenticatedUserFromCookieValue } from './auth.service';

export const ADMIN_GENERIC_RESPONSE_MESSAGE =
  'إذا كان البريد الإلكتروني مؤهلًا لاستقبال رابط الدخول، فسيتم إرسال تعليمات الدخول إليه.';

const MAGIC_LINK_TTL_MINUTES = 10;

interface AdminUserRow extends RowDataPacket {
  id: number;
  email: string;
  is_disabled: number;
}

interface MagicTokenRow extends RowDataPacket {
  id: number;
  email: string;
}

export function isMatchingAdminEmail(inputEmail: string): boolean {
  const configured = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  if (!configured) return false;
  return timingSafeEqualStrings(inputEmail.trim().toLowerCase(), configured);
}

/**
 * Generates and emails a single-use 10-minute admin magic link ONLY if email matches ADMIN_EMAIL.
 * Never reveals whether the email matched in its return value.
 */
export async function requestAdminMagicLink(params: {
  email: string;
  ipAddress: string;
  requestOrigin?: string;
}): Promise<{ message: string }> {
  const normalizedEmail = params.email.trim().toLowerCase();

  if (!isMysqlConfigured()) {
    // Still return generic non-enumerating message
    return { message: ADMIN_GENERIC_RESPONSE_MESSAGE };
  }

  if (!isMatchingAdminEmail(normalizedEmail)) {
    await writeAuditLog({
      level: 'security',
      category: 'admin.magic_link.non_match',
      message: 'Admin magic link requested for non-admin email',
      ipAddress: params.ipAddress,
    });
    return { message: ADMIN_GENERIC_RESPONSE_MESSAGE };
  }

  const rawToken = generateSecureToken(32);
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + MAGIC_LINK_TTL_MINUTES * 60 * 1000);

  await executeSql(
    `INSERT INTO admin_magic_tokens (email, token_hash, expires_at, created_ip)
     VALUES (?, ?, ?, ?)`,
    [normalizedEmail, tokenHash, expiresAt, params.ipAddress.slice(0, 64)]
  );

  const baseUrl = getAppUrl(params.requestOrigin);
  const magicLinkUrl = `${baseUrl}/api/admin/verify?token=${encodeURIComponent(rawToken)}`;

  try {
    await sendAdminMagicLinkEmail({
      recipientEmail: normalizedEmail,
      magicLinkUrl,
      expiresMinutes: MAGIC_LINK_TTL_MINUTES,
    });

    await writeAuditLog({
      level: 'security',
      category: 'admin.magic_link.sent',
      message: 'Admin magic link issued and emailed',
      ipAddress: params.ipAddress,
    });
  } catch (err) {
    await writeAuditLog({
      level: 'error',
      category: 'admin.magic_link.smtp_error',
      message: err instanceof Error ? err.message.slice(0, 300) : 'Failed to send admin email',
      ipAddress: params.ipAddress,
    });
  }

  return { message: ADMIN_GENERIC_RESPONSE_MESSAGE };
}

/**
 * Atomically consumes a single-use magic link token, verifies against ADMIN_EMAIL,
 * and issues a fresh Admin session.
 */
export async function verifyAndConsumeAdminMagicToken(params: {
  rawToken: string;
  ipAddress: string;
  userAgent: string;
}): Promise<{ cookieValue: string; user: AuthenticatedUser }> {
  if (!params.rawToken || !/^[a-f0-9]{64}$/i.test(params.rawToken)) {
    throw new Error('INVALID_OR_EXPIRED_ADMIN_TOKEN');
  }

  const configuredAdminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  if (!configuredAdminEmail) {
    throw new Error('ADMIN_NOT_CONFIGURED');
  }

  const tokenHash = hashToken(params.rawToken);

  // Lookup matching valid token first
  const tokenRow = await queryOne<MagicTokenRow>(
    `SELECT id, email
     FROM admin_magic_tokens
     WHERE token_hash = ?
       AND used_at IS NULL
       AND expires_at > UTC_TIMESTAMP()
     LIMIT 1`,
    [tokenHash]
  );

  if (!tokenRow || !isMatchingAdminEmail(tokenRow.email)) {
    await writeAuditLog({
      level: 'security',
      category: 'admin.magic_link.invalid',
      message: 'Invalid, expired, or already used admin magic link attempted',
      ipAddress: params.ipAddress,
    });
    throw new Error('INVALID_OR_EXPIRED_ADMIN_TOKEN');
  }

  // Atomic single-use consumption to prevent race conditions / replay
  const consumeRes = await executeSql(
    `UPDATE admin_magic_tokens
     SET used_at = UTC_TIMESTAMP()
     WHERE id = ? AND used_at IS NULL AND expires_at > UTC_TIMESTAMP()`,
    [tokenRow.id]
  );

  if (consumeRes.affectedRows !== 1) {
    throw new Error('INVALID_OR_EXPIRED_ADMIN_TOKEN');
  }

  // Ensure admin user record exists (NEVER created via Google OAuth)
  let adminUser = await queryOne<AdminUserRow>(
    `SELECT id, email, is_disabled FROM users WHERE email = ? LIMIT 1`,
    [configuredAdminEmail]
  );

  let adminUserId: number;
  if (!adminUser) {
    const insertRes = await executeSql(
      `INSERT INTO users (email, name, role, last_login_at)
       VALUES (?, 'Platform Admin', 'admin', UTC_TIMESTAMP())`,
      [configuredAdminEmail]
    );
    adminUserId = Number(insertRes.insertId);
  } else {
    if (adminUser.is_disabled === 1) {
      throw new Error('ADMIN_ACCOUNT_DISABLED');
    }
    adminUserId = Number(adminUser.id);
    await executeSql(
      `UPDATE users SET role = 'admin', last_login_at = UTC_TIMESTAMP() WHERE id = ?`,
      [adminUserId]
    );
  }

  const session = await createUserSession({
    userId: adminUserId,
    sessionRole: 'admin',
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  await writeAuditLog({
    userId: adminUserId,
    level: 'security',
    category: 'admin.login.success',
    message: 'Administrator authenticated via single-use magic link',
    ipAddress: params.ipAddress,
  });

  const user = await getAuthenticatedUserFromCookieValue(session.cookieValue);
  if (!user || user.sessionRole !== 'admin') {
    throw new Error('ADMIN_SESSION_FAILED');
  }

  return { cookieValue: session.cookieValue, user };
}
