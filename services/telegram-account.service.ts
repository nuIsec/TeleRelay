import type { RowDataPacket } from 'mysql2/promise';
import { executeSql, queryOne, queryRows, withTransaction, writeAuditLog } from '../lib/db.ts';
import {
  decryptSensitiveText,
  encryptSensitiveText,
  generateSecureToken,
  hashToken,
  maskPhoneNumber,
} from '../lib/crypto.ts';
import {
  checkTelegramSessionAlive,
  sendTelegramLoginCode,
  verifyTelegramLoginCode,
  verifyTelegramTwoFactorPassword,
} from './telegram-mtproto.service.ts';

export interface PublicTelegramAccount {
  id: number;
  telegramUserId: number | null;
  maskedPhone: string;
  displayName: string | null;
  username: string | null;
  connectionStatus: 'connected' | 'disconnected' | 'reauth_required' | 'error';
  authStatus: 'authorized' | 'pending_code' | 'pending_2fa' | 'revoked';
  isActiveForOps: boolean;
  lastConnectedAt: string | null;
  createdAt: string;
}

interface AccountRow extends RowDataPacket {
  id: number;
  user_id: number;
  telegram_user_id: number | null;
  masked_phone: string;
  display_name: string | null;
  username: string | null;
  connection_status: 'connected' | 'disconnected' | 'reauth_required' | 'error';
  auth_status: 'authorized' | 'pending_code' | 'pending_2fa' | 'revoked';
  is_active_for_ops: number;
  last_connected_at: Date | null;
  created_at: Date;
}

interface EncryptedSessionRow extends RowDataPacket {
  telegram_account_id: number;
  encrypted_session: string;
}

interface AuthFlowRow extends RowDataPacket {
  id: number;
  user_id: number;
  encrypted_phone: string;
  masked_phone: string;
  encrypted_phone_code_hash: string;
  encrypted_temp_session: string;
  status: 'code_sent' | 'password_required' | 'completed' | 'expired' | 'cancelled';
  attempts: number;
}

function mapAccountRow(row: AccountRow): PublicTelegramAccount {
  return {
    id: Number(row.id),
    telegramUserId: row.telegram_user_id ? Number(row.telegram_user_id) : null,
    maskedPhone: row.masked_phone,
    displayName: row.display_name,
    username: row.username,
    connectionStatus: row.connection_status,
    authStatus: row.auth_status,
    isActiveForOps: row.is_active_for_ops === 1,
    lastConnectedAt: row.last_connected_at ? new Date(row.last_connected_at).toISOString() : null,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

export async function listUserTelegramAccounts(userId: number): Promise<PublicTelegramAccount[]> {
  const rows = await queryRows<AccountRow>(
    `SELECT id, user_id, telegram_user_id, masked_phone, display_name, username,
            connection_status, auth_status, is_active_for_ops, last_connected_at, created_at
     FROM telegram_accounts
     WHERE user_id = ? AND deleted_at IS NULL
     ORDER BY is_active_for_ops DESC, created_at DESC`,
    [userId]
  );
  return rows.map(mapAccountRow);
}

export async function getUserTelegramAccountById(
  userId: number,
  accountId: number
): Promise<PublicTelegramAccount | null> {
  const row = await queryOne<AccountRow>(
    `SELECT id, user_id, telegram_user_id, masked_phone, display_name, username,
            connection_status, auth_status, is_active_for_ops, last_connected_at, created_at
     FROM telegram_accounts
     WHERE id = ? AND user_id = ? AND deleted_at IS NULL
     LIMIT 1`,
    [accountId, userId]
  );
  return row ? mapAccountRow(row) : null;
}

export async function getActiveTelegramAccount(userId: number): Promise<PublicTelegramAccount | null> {
  const row = await queryOne<AccountRow>(
    `SELECT id, user_id, telegram_user_id, masked_phone, display_name, username,
            connection_status, auth_status, is_active_for_ops, last_connected_at, created_at
     FROM telegram_accounts
     WHERE user_id = ? AND deleted_at IS NULL AND auth_status = 'authorized'
     ORDER BY is_active_for_ops DESC, id DESC
     LIMIT 1`,
    [userId]
  );
  return row ? mapAccountRow(row) : null;
}

/**
 * Internal server-only helper: decrypts session strictly after verifying userId ownership.
 * Never exposed in API responses or logs.
 */
export async function getDecryptedSessionForUserAccount(
  userId: number,
  accountId: number
): Promise<string> {
  const row = await queryOne<EncryptedSessionRow>(
    `SELECT s.telegram_account_id, s.encrypted_session
     FROM telegram_encrypted_sessions s
     INNER JOIN telegram_accounts a ON a.id = s.telegram_account_id
     WHERE a.id = ? AND a.user_id = ? AND a.deleted_at IS NULL AND a.auth_status = 'authorized'
     LIMIT 1`,
    [accountId, userId]
  );

  if (!row) {
    throw new Error('TELEGRAM_ACCOUNT_NOT_FOUND_OR_UNAUTHORIZED');
  }

  return decryptSensitiveText(row.encrypted_session);
}

export async function updateEncryptedSessionForAccount(
  accountId: number,
  sessionString: string
): Promise<void> {
  const { ciphertext, keyVersion } = encryptSensitiveText(sessionString);
  await executeSql(
    `UPDATE telegram_encrypted_sessions
     SET encrypted_session = ?, key_version = ?, updated_at = UTC_TIMESTAMP()
     WHERE telegram_account_id = ?`,
    [ciphertext, keyVersion, accountId]
  );
}

export async function startTelegramAuthFlow(params: {
  userId: number;
  phone: string;
  ipAddress: string;
}): Promise<{ flowToken: string; maskedPhone: string; codeType: string }> {
  // Validate encryption key upfront before sending OTP
  encryptSensitiveText('preflight-check');

  const result = await sendTelegramLoginCode(params.phone);
  const flowToken = generateSecureToken(24);
  const flowTokenHash = hashToken(flowToken);
  const maskedPhone = maskPhoneNumber(params.phone);

  const encPhone = encryptSensitiveText(params.phone).ciphertext;
  const encCodeHash = encryptSensitiveText(result.phoneCodeHash).ciphertext;
  const encTempSession = encryptSensitiveText(result.tempSession).ciphertext;

  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

  await executeSql(
    `INSERT INTO telegram_auth_flows
       (user_id, flow_token_hash, encrypted_phone, masked_phone, encrypted_phone_code_hash, encrypted_temp_session, status, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, 'code_sent', ?)`,
    [params.userId, flowTokenHash, encPhone, maskedPhone, encCodeHash, encTempSession, expiresAt]
  );

  await writeAuditLog({
    userId: params.userId,
    level: 'info',
    category: 'telegram.auth.send_code',
    message: `Verification code sent for ${maskedPhone}`,
    ipAddress: params.ipAddress,
  });

  return {
    flowToken,
    maskedPhone,
    codeType: result.codeType,
  };
}

async function persistAuthorizedAccount(params: {
  userId: number;
  flowId: number;
  maskedPhone: string;
  telegramUser: { id: number; displayName: string; username: string | null };
  sessionString: string;
  ipAddress: string;
}): Promise<PublicTelegramAccount> {
  const { ciphertext, keyVersion } = encryptSensitiveText(params.sessionString);

  const accountId = await withTransaction(async (conn) => {
    await conn.execute(
      `UPDATE telegram_auth_flows SET status = 'completed' WHERE id = ?`,
      [params.flowId]
    );

    // Make newly linked account active for ops if user doesn't have an active one yet
    const [existingActive] = await conn.execute<RowDataPacket[]>(
      `SELECT id FROM telegram_accounts WHERE user_id = ? AND deleted_at IS NULL AND is_active_for_ops = 1 LIMIT 1`,
      [params.userId]
    );
    const shouldBeActive = existingActive.length === 0 ? 1 : 0;

    const [insertAcc] = await conn.execute<import('mysql2/promise').ResultSetHeader>(
      `INSERT INTO telegram_accounts
         (user_id, telegram_user_id, masked_phone, display_name, username, connection_status, auth_status, is_active_for_ops, last_connected_at)
       VALUES (?, ?, ?, ?, ?, 'connected', 'authorized', ?, UTC_TIMESTAMP())`,
      [
        params.userId,
        params.telegramUser.id,
        params.maskedPhone,
        params.telegramUser.displayName.slice(0, 255),
        params.telegramUser.username ? params.telegramUser.username.slice(0, 128) : null,
        shouldBeActive,
      ]
    );

    const newAccId = Number(insertAcc.insertId);

    await conn.execute(
      `INSERT INTO telegram_encrypted_sessions (telegram_account_id, encrypted_session, key_version)
       VALUES (?, ?, ?)`,
      [newAccId, ciphertext, keyVersion]
    );

    return newAccId;
  });

  await writeAuditLog({
    userId: params.userId,
    level: 'info',
    category: 'telegram.auth.linked',
    message: `Telegram account linked (${params.maskedPhone})`,
    ipAddress: params.ipAddress,
  });

  const acc = await getUserTelegramAccountById(params.userId, accountId);
  if (!acc) throw new Error('ACCOUNT_PERSIST_ERROR');
  return acc;
}

export async function verifyTelegramAuthCode(params: {
  userId: number;
  flowToken: string;
  phoneCode: string;
  ipAddress: string;
}): Promise<
  | { status: 'authorized'; account: PublicTelegramAccount }
  | { status: 'password_required' }
> {
  const flowHash = hashToken(params.flowToken);
  const flow = await queryOne<AuthFlowRow>(
    `SELECT id, user_id, encrypted_phone, masked_phone, encrypted_phone_code_hash,
            encrypted_temp_session, status, attempts
     FROM telegram_auth_flows
     WHERE flow_token_hash = ? AND user_id = ? AND status = 'code_sent' AND expires_at > UTC_TIMESTAMP()
     LIMIT 1`,
    [flowHash, params.userId]
  );

  if (!flow) {
    throw new Error('انتهت صلاحية جلسة التحقق أو الرمز غير صالح.');
  }

  if (flow.attempts >= 5) {
    await executeSql(`UPDATE telegram_auth_flows SET status = 'expired' WHERE id = ?`, [flow.id]);
    throw new Error('تم تجاوز عدد محاولات إدخال الكود المسموح بها.');
  }

  await executeSql(`UPDATE telegram_auth_flows SET attempts = attempts + 1 WHERE id = ?`, [flow.id]);

  const phone = decryptSensitiveText(flow.encrypted_phone);
  const phoneCodeHash = decryptSensitiveText(flow.encrypted_phone_code_hash);
  const tempSession = decryptSensitiveText(flow.encrypted_temp_session);

  const outcome = await verifyTelegramLoginCode({
    tempSession,
    phone,
    phoneCodeHash,
    phoneCode: params.phoneCode,
  });

  if (outcome.status === 'password_required') {
    const updatedTemp = encryptSensitiveText(outcome.tempSession).ciphertext;
    await executeSql(
      `UPDATE telegram_auth_flows
       SET status = 'password_required', encrypted_temp_session = ?, attempts = 0
       WHERE id = ?`,
      [updatedTemp, flow.id]
    );
    return { status: 'password_required' };
  }

  const account = await persistAuthorizedAccount({
    userId: params.userId,
    flowId: Number(flow.id),
    maskedPhone: flow.masked_phone,
    telegramUser: outcome.user,
    sessionString: outcome.sessionString,
    ipAddress: params.ipAddress,
  });

  return { status: 'authorized', account };
}

export async function verifyTelegramAuth2FA(params: {
  userId: number;
  flowToken: string;
  password: string;
  ipAddress: string;
}): Promise<{ account: PublicTelegramAccount }> {
  const flowHash = hashToken(params.flowToken);
  const flow = await queryOne<AuthFlowRow>(
    `SELECT id, user_id, masked_phone, encrypted_temp_session, status, attempts
     FROM telegram_auth_flows
     WHERE flow_token_hash = ? AND user_id = ? AND status = 'password_required' AND expires_at > UTC_TIMESTAMP()
     LIMIT 1`,
    [flowHash, params.userId]
  );

  if (!flow) {
    throw new Error('انتهت صلاحية جلسة التحقق بخطوتين.');
  }

  if (flow.attempts >= 5) {
    await executeSql(`UPDATE telegram_auth_flows SET status = 'expired' WHERE id = ?`, [flow.id]);
    throw new Error('تم تجاوز عدد محاولات كلمة المرور المسموح بها.');
  }

  await executeSql(`UPDATE telegram_auth_flows SET attempts = attempts + 1 WHERE id = ?`, [flow.id]);

  const tempSession = decryptSensitiveText(flow.encrypted_temp_session);
  const res = await verifyTelegramTwoFactorPassword({
    tempSession,
    password: params.password,
  });

  const account = await persistAuthorizedAccount({
    userId: params.userId,
    flowId: Number(flow.id),
    maskedPhone: flow.masked_phone,
    telegramUser: res.user,
    sessionString: res.sessionString,
    ipAddress: params.ipAddress,
  });

  return { account };
}

export async function setActiveTelegramAccount(
  userId: number,
  accountId: number
): Promise<PublicTelegramAccount> {
  const acc = await getUserTelegramAccountById(userId, accountId);
  if (!acc) {
    throw new Error('حساب Telegram غير موجود.');
  }

  await withTransaction(async (conn) => {
    await conn.execute(
      `UPDATE telegram_accounts SET is_active_for_ops = 0 WHERE user_id = ? AND deleted_at IS NULL`,
      [userId]
    );
    await conn.execute(
      `UPDATE telegram_accounts SET is_active_for_ops = 1 WHERE id = ? AND user_id = ? AND deleted_at IS NULL`,
      [accountId, userId]
    );
  });

  const updated = await getUserTelegramAccountById(userId, accountId);
  if (!updated) throw new Error('حساب Telegram غير موجود.');
  return updated;
}

export async function refreshTelegramAccountStatus(
  userId: number,
  accountId: number
): Promise<PublicTelegramAccount> {
  const session = await getDecryptedSessionForUserAccount(userId, accountId);
  const check = await checkTelegramSessionAlive(session);

  if (check.connected) {
    await executeSql(
      `UPDATE telegram_accounts
       SET connection_status = 'connected',
           auth_status = 'authorized',
           display_name = COALESCE(?, display_name),
           username = COALESCE(?, username),
           last_connected_at = UTC_TIMESTAMP()
       WHERE id = ? AND user_id = ?`,
      [check.displayName || null, check.username || null, accountId, userId]
    );
  } else {
    const isRevoked = check.error?.includes('AUTH_KEY') || check.error?.includes('SESSION_REVOKED');
    await executeSql(
      `UPDATE telegram_accounts
       SET connection_status = ?,
           auth_status = ?
       WHERE id = ? AND user_id = ?`,
      [isRevoked ? 'reauth_required' : 'disconnected', isRevoked ? 'revoked' : 'authorized', accountId, userId]
    );
  }

  const acc = await getUserTelegramAccountById(userId, accountId);
  if (!acc) throw new Error('حساب Telegram غير موجود.');
  return acc;
}

export async function deleteUserTelegramAccount(
  userId: number,
  accountId: number,
  ipAddress: string
): Promise<void> {
  const acc = await getUserTelegramAccountById(userId, accountId);
  if (!acc) {
    throw new Error('حساب Telegram غير موجود.');
  }

  await withTransaction(async (conn) => {
    // Delete encrypted session & mark account deleted while preserving audit trail
    await conn.execute(
      `DELETE FROM telegram_encrypted_sessions WHERE telegram_account_id = ?`,
      [accountId]
    );
    await conn.execute(
      `UPDATE telegram_accounts
       SET deleted_at = UTC_TIMESTAMP(),
           is_active_for_ops = 0,
           connection_status = 'disconnected',
           auth_status = 'revoked'
       WHERE id = ? AND user_id = ?`,
      [accountId, userId]
    );

    if (acc.isActiveForOps) {
      const [nextAcc] = await conn.execute<RowDataPacket[]>(
        `SELECT id FROM telegram_accounts
         WHERE user_id = ? AND deleted_at IS NULL AND auth_status = 'authorized'
         ORDER BY created_at DESC LIMIT 1`,
        [userId]
      );
      if (nextAcc.length > 0) {
        await conn.execute(
          `UPDATE telegram_accounts SET is_active_for_ops = 1 WHERE id = ?`,
          [nextAcc[0].id]
        );
      }
    }
  });

  await writeAuditLog({
    userId,
    level: 'info',
    category: 'telegram.account.deleted',
    message: `Telegram account disconnected and session purged (${acc.maskedPhone})`,
    ipAddress,
  });
}
