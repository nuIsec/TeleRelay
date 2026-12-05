import fs from 'node:fs';
import path from 'node:path';
import mysql, { type Pool, type PoolConnection, type ResultSetHeader, type RowDataPacket } from 'mysql2/promise';
import { getSubsystemConfigStatus } from './env.ts';

let poolInstance: Pool | null = null;
let schemaInitialized = false;
let schemaInitPromise: Promise<void> | null = null;

export class DatabaseNotConfiguredError extends Error {
  constructor() {
    super('قاعدة بيانات MySQL غير مهيأة بعد في متغيرات البيئة.');
    this.name = 'DatabaseNotConfiguredError';
  }
}

export function isMysqlConfigured(): boolean {
  return getSubsystemConfigStatus().mysql.configured;
}

export function getDbPool(): Pool {
  if (!isMysqlConfigured()) {
    throw new DatabaseNotConfiguredError();
  }

  if (!poolInstance) {
    poolInstance = mysql.createPool({
      host: process.env.DATABASE_HOST!.trim(),
      port: process.env.DATABASE_PORT ? Number.parseInt(process.env.DATABASE_PORT, 10) : 3306,
      user: process.env.DATABASE_USER!.trim(),
      password: process.env.DATABASE_PASSWORD!,
      database: process.env.DATABASE_NAME!.trim(),
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0,
      enableKeepAlive: true,
      keepAliveInitialDelay: 10000,
      charset: 'utf8mb4',
      timezone: 'Z',
      supportBigNumbers: true,
      bigNumberStrings: false,
    });
  }

  return poolInstance;
}

export async function ensureSchema(): Promise<void> {
  if (schemaInitialized) return;
  if (schemaInitPromise) return schemaInitPromise;

  schemaInitPromise = (async () => {
    const pool = getDbPool();
    const migrationPath = path.resolve(process.cwd(), 'migrations', '001_init.sql');
    const sql = fs.readFileSync(migrationPath, 'utf8');

    const statements = sql
      .split(/;\s*\n/)
      .map((s) =>
        s
          .split('\n')
          .filter((line) => !line.trim().startsWith('--'))
          .join('\n')
          .trim()
      )
      .filter((s) => s.length > 0);

    for (const stmt of statements) {
      await pool.query(stmt);
    }

    const [cols] = await pool.query<RowDataPacket[]>(
      `SELECT COLUMN_NAME
       FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME = 'users'
         AND COLUMN_NAME = 'password_hash'
       LIMIT 1`
    );
    if (cols.length === 0) {
      await pool.query(
        `ALTER TABLE users ADD COLUMN password_hash VARCHAR(255) NULL AFTER avatar_url`
      );
    }

    schemaInitialized = true;
  })().catch((err) => {
    schemaInitPromise = null;
    throw err;
  });

  return schemaInitPromise;
}

type SqlParam = string | number | boolean | bigint | Date | Buffer | null;

export async function queryRows<T extends RowDataPacket>(
  sql: string,
  params: SqlParam[] = []
): Promise<T[]> {
  await ensureSchema();
  const pool = getDbPool();
  const [rows] = await pool.execute<T[]>(sql, params);
  return rows;
}

export async function queryOne<T extends RowDataPacket>(
  sql: string,
  params: SqlParam[] = []
): Promise<T | null> {
  const rows = await queryRows<T>(sql, params);
  return rows[0] ?? null;
}

export async function executeSql(
  sql: string,
  params: SqlParam[] = []
): Promise<ResultSetHeader> {
  await ensureSchema();
  const pool = getDbPool();
  const [result] = await pool.execute<ResultSetHeader>(sql, params);
  return result;
}

export async function withTransaction<T>(
  fn: (conn: PoolConnection) => Promise<T>
): Promise<T> {
  await ensureSchema();
  const pool = getDbPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const res = await fn(conn);
    await conn.commit();
    return res;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

export async function pingMysql(): Promise<{ ok: boolean; error?: string }> {
  if (!isMysqlConfigured()) {
    return { ok: false, error: 'Missing DATABASE_* environment variables' };
  }
  try {
    const pool = getDbPool();
    await pool.query('SELECT 1 AS alive');
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message.slice(0, 120) : 'MySQL connection failed',
    };
  }
}

export async function writeAuditLog(params: {
  userId?: number | null;
  level: 'info' | 'warn' | 'error' | 'security';
  category: string;
  message: string;
  meta?: Record<string, unknown>;
  ipAddress?: string | null;
}): Promise<void> {
  if (!isMysqlConfigured()) return;
  try {
    await executeSql(
      `INSERT INTO audit_logs (user_id, level, category, message, meta_json, ip_address)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        params.userId ?? null,
        params.level,
        params.category.slice(0, 64),
        params.message.slice(0, 512),
        params.meta ? JSON.stringify(params.meta).slice(0, 2000) : null,
        params.ipAddress ? params.ipAddress.slice(0, 64) : null,
      ]
    );
  } catch {
    // Audit logging must never crash primary execution or log secrets
  }
}
