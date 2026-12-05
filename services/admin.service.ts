import type { RowDataPacket } from 'mysql2/promise';
import { executeSql, isMysqlConfigured, pingMysql, queryOne, queryRows, writeAuditLog } from '@/lib/db';
import { getSubsystemConfigStatus } from '@/lib/env';
import { verifySmtpHealth } from './email.service';

export interface AdminOverviewDTO {
  metrics: {
    usersCount: number;
    telegramAccountsCount: number;
    connectedTelegramAccounts: number;
    extractionJobsCount: number;
    invitationJobsCount: number;
  };
  health: {
    mysql: { configured: boolean; ok: boolean; error?: string };
    smtp: { configured: boolean; ok: boolean; error?: string };
    telegramMtproto: { configured: boolean; missing: string[] };
    googleOAuth: { configured: boolean; missing: string[] };
    security: { configured: boolean; missing: string[] };
  };
  users: Array<{
    id: number;
    email: string;
    name: string | null;
    role: 'user' | 'admin';
    isDisabled: boolean;
    telegramAccountCount: number;
    createdAt: string;
    lastLoginAt: string | null;
  }>;
  telegramAccounts: Array<{
    id: number;
    userId: number;
    userEmail: string;
    maskedPhone: string;
    connectionStatus: string;
    authStatus: string;
    lastConnectedAt: string | null;
  }>;
  auditLogs: Array<{
    id: number;
    level: string;
    category: string;
    message: string;
    ipAddress: string | null;
    createdAt: string;
  }>;
}

interface CountRow extends RowDataPacket {
  cnt: number;
}

export async function getAdminOverview(): Promise<AdminOverviewDTO> {
  const cfg = getSubsystemConfigStatus();
  const [mysqlHealth, smtpHealth] = await Promise.all([pingMysql(), verifySmtpHealth()]);

  let usersCount = 0;
  let telegramAccountsCount = 0;
  let connectedTelegramAccounts = 0;
  let extractionJobsCount = 0;
  let invitationJobsCount = 0;
  let users: AdminOverviewDTO['users'] = [];
  let telegramAccounts: AdminOverviewDTO['telegramAccounts'] = [];
  let auditLogs: AdminOverviewDTO['auditLogs'] = [];

  if (isMysqlConfigured() && mysqlHealth.ok) {
    const [uCnt, tgCnt, tgConnCnt, exCnt, invCnt] = await Promise.all([
      queryOne<CountRow>(`SELECT COUNT(*) AS cnt FROM users`),
      queryOne<CountRow>(`SELECT COUNT(*) AS cnt FROM telegram_accounts WHERE deleted_at IS NULL`),
      queryOne<CountRow>(
        `SELECT COUNT(*) AS cnt FROM telegram_accounts WHERE deleted_at IS NULL AND connection_status = 'connected'`
      ),
      queryOne<CountRow>(`SELECT COUNT(*) AS cnt FROM extraction_jobs`),
      queryOne<CountRow>(`SELECT COUNT(*) AS cnt FROM invitation_jobs`),
    ]);

    usersCount = Number(uCnt?.cnt || 0);
    telegramAccountsCount = Number(tgCnt?.cnt || 0);
    connectedTelegramAccounts = Number(tgConnCnt?.cnt || 0);
    extractionJobsCount = Number(exCnt?.cnt || 0);
    invitationJobsCount = Number(invCnt?.cnt || 0);

    const userRows = await queryRows<RowDataPacket>(
      `SELECT u.id, u.email, u.name, u.role, u.is_disabled, u.created_at, u.last_login_at,
              (SELECT COUNT(*) FROM telegram_accounts t WHERE t.user_id = u.id AND t.deleted_at IS NULL) AS tg_count
       FROM users u
       ORDER BY u.created_at DESC
       LIMIT 100`
    );

    users = userRows.map((r) => ({
      id: Number(r.id),
      email: String(r.email),
      name: r.name ? String(r.name) : null,
      role: r.role as 'user' | 'admin',
      isDisabled: Number(r.is_disabled) === 1,
      telegramAccountCount: Number(r.tg_count || 0),
      createdAt: new Date(r.created_at).toISOString(),
      lastLoginAt: r.last_login_at ? new Date(r.last_login_at).toISOString() : null,
    }));

    const tgRows = await queryRows<RowDataPacket>(
      `SELECT t.id, t.user_id, u.email AS user_email, t.masked_phone, t.connection_status, t.auth_status, t.last_connected_at
       FROM telegram_accounts t
       INNER JOIN users u ON u.id = t.user_id
       WHERE t.deleted_at IS NULL
       ORDER BY t.created_at DESC
       LIMIT 100`
    );

    telegramAccounts = tgRows.map((r) => ({
      id: Number(r.id),
      userId: Number(r.user_id),
      userEmail: String(r.user_email),
      maskedPhone: String(r.masked_phone),
      connectionStatus: String(r.connection_status),
      authStatus: String(r.auth_status),
      lastConnectedAt: r.last_connected_at ? new Date(r.last_connected_at).toISOString() : null,
    }));

    const logRows = await queryRows<RowDataPacket>(
      `SELECT id, level, category, message, ip_address, created_at
       FROM audit_logs
       ORDER BY created_at DESC
       LIMIT 60`
    );

    auditLogs = logRows.map((r) => ({
      id: Number(r.id),
      level: String(r.level),
      category: String(r.category),
      message: String(r.message),
      ipAddress: r.ip_address ? String(r.ip_address) : null,
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }

  return {
    metrics: {
      usersCount,
      telegramAccountsCount,
      connectedTelegramAccounts,
      extractionJobsCount,
      invitationJobsCount,
    },
    health: {
      mysql: { configured: cfg.mysql.configured, ...mysqlHealth },
      smtp: { configured: cfg.smtp.configured, ...smtpHealth },
      telegramMtproto: cfg.telegramMtproto,
      googleOAuth: cfg.googleOAuth,
      security: cfg.security,
    },
    users,
    telegramAccounts,
    auditLogs,
  };
}

export async function toggleUserDisabledStatus(params: {
  adminUserId: number;
  targetUserId: number;
  disabled: boolean;
  ipAddress: string;
}): Promise<void> {
  if (params.adminUserId === params.targetUserId && params.disabled) {
    throw new Error('لا يمكن تعطيل حساب الأدمن النشط حاليًا.');
  }

  await executeSql(`UPDATE users SET is_disabled = ? WHERE id = ?`, [
    params.disabled ? 1 : 0,
    params.targetUserId,
  ]);

  if (params.disabled) {
    // Revoke all active sessions for disabled user immediately
    await executeSql(
      `UPDATE user_sessions SET revoked_at = UTC_TIMESTAMP() WHERE user_id = ? AND revoked_at IS NULL`,
      [params.targetUserId]
    );
  }

  await writeAuditLog({
    userId: params.adminUserId,
    level: 'security',
    category: 'admin.user.toggle',
    message: `User #${params.targetUserId} ${params.disabled ? 'disabled' : 'enabled'} by admin`,
    ipAddress: params.ipAddress,
  });
}
