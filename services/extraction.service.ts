import os from 'node:os';
import type { RowDataPacket } from 'mysql2/promise';
import { executeSql, queryOne, queryRows, writeAuditLog } from '../lib/db.ts';
import { encryptSensitiveText } from '../lib/crypto.ts';
import { generateSingleColumnIdCsv } from '../lib/csv.ts';
import {
  getDecryptedSessionForUserAccount,
  updateEncryptedSessionForAccount,
} from './telegram-account.service.ts';
import { extractTelegramMembersInBatches } from './telegram-mtproto.service.ts';
import { sseBroker } from './sse.service.ts';

export interface ExtractionJobDTO {
  id: number;
  telegramAccountId: number;
  targetInput: string;
  targetTitle: string | null;
  targetUsername: string | null;
  targetPeerId: number | null;
  memberCount: number | null;
  accessStatus: string | null;
  status: 'pending' | 'running' | 'completed' | 'stopped' | 'failed' | 'paused_floodwait';
  extractedCount: number;
  errorMessage: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
}

interface ExtractionJobRow extends RowDataPacket {
  id: number;
  user_id: number;
  telegram_account_id: number;
  target_input: string;
  target_title: string | null;
  target_username: string | null;
  target_peer_id: number | null;
  member_count: number | null;
  access_status: string | null;
  status: ExtractionJobDTO['status'];
  extracted_count: number;
  error_message: string | null;
  started_at: Date | null;
  finished_at: Date | null;
  created_at: Date;
}

interface ExtractedIdRow extends RowDataPacket {
  telegram_user_id: number;
}

const activeExtractionControllers = new Map<number, AbortController>();
const WORKER_LOCK_ID = `${os.hostname()}-${process.pid}`;

function mapExtractionRow(row: ExtractionJobRow): ExtractionJobDTO {
  return {
    id: Number(row.id),
    telegramAccountId: Number(row.telegram_account_id),
    targetInput: row.target_input,
    targetTitle: row.target_title,
    targetUsername: row.target_username,
    targetPeerId: row.target_peer_id ? Number(row.target_peer_id) : null,
    memberCount: row.member_count !== null ? Number(row.member_count) : null,
    accessStatus: row.access_status,
    status: row.status,
    extractedCount: Number(row.extracted_count),
    errorMessage: row.error_message,
    startedAt: row.started_at ? new Date(row.started_at).toISOString() : null,
    finishedAt: row.finished_at ? new Date(row.finished_at).toISOString() : null,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

export async function listUserExtractionJobs(userId: number): Promise<ExtractionJobDTO[]> {
  const rows = await queryRows<ExtractionJobRow>(
    `SELECT id, user_id, telegram_account_id, target_input, target_title, target_username,
            target_peer_id, member_count, access_status, status, extracted_count,
            error_message, started_at, finished_at, created_at
     FROM extraction_jobs
     WHERE user_id = ?
     ORDER BY created_at DESC
     LIMIT 20`,
    [userId]
  );
  return rows.map(mapExtractionRow);
}

export async function getUserExtractionJob(
  userId: number,
  jobId: number
): Promise<ExtractionJobDTO | null> {
  const row = await queryOne<ExtractionJobRow>(
    `SELECT id, user_id, telegram_account_id, target_input, target_title, target_username,
            target_peer_id, member_count, access_status, status, extracted_count,
            error_message, started_at, finished_at, created_at
     FROM extraction_jobs
     WHERE id = ? AND user_id = ?
     LIMIT 1`,
    [jobId, userId]
  );
  return row ? mapExtractionRow(row) : null;
}

export async function createAndStartExtractionJob(params: {
  userId: number;
  telegramAccountId: number;
  targetInput: string;
}): Promise<ExtractionJobDTO> {
  // Prevent concurrent extraction job on the same Telegram account
  const runningSameAccount = await queryOne<RowDataPacket>(
    `SELECT id FROM extraction_jobs
     WHERE user_id = ? AND telegram_account_id = ? AND status IN ('pending', 'running')
     LIMIT 1`,
    [params.userId, params.telegramAccountId]
  );

  if (runningSameAccount) {
    throw new Error('يوجد بالفعل عملية استخراج قيد التشغيل على هذا الحساب.');
  }

  // Verify account ownership upfront
  await getDecryptedSessionForUserAccount(params.userId, params.telegramAccountId);

  const insertRes = await executeSql(
    `INSERT INTO extraction_jobs (user_id, telegram_account_id, target_input, status)
     VALUES (?, ?, ?, 'pending')`,
    [params.userId, params.telegramAccountId, params.targetInput]
  );

  const jobId = Number(insertRes.insertId);
  const job = await getUserExtractionJob(params.userId, jobId);
  if (!job) throw new Error('تعذر إنشاء مهمة الاستخراج.');

  // Launch asynchronously off the HTTP request lifecycle
  void runExtractionWorker(jobId, params.userId);

  return job;
}

export async function stopUserExtractionJob(
  userId: number,
  jobId: number
): Promise<ExtractionJobDTO> {
  const job = await getUserExtractionJob(userId, jobId);
  if (!job) {
    throw new Error('عملية الاستخراج غير موجودة.');
  }

  const controller = activeExtractionControllers.get(jobId);
  if (controller) {
    controller.abort();
  }

  await executeSql(
    `UPDATE extraction_jobs
     SET status = 'stopped', finished_at = COALESCE(finished_at, UTC_TIMESTAMP()), lock_owner = NULL
     WHERE id = ? AND user_id = ? AND status IN ('pending', 'running')`,
    [jobId, userId]
  );

  const updated = (await getUserExtractionJob(userId, jobId))!;
  sseBroker.emitToUser(userId, 'extraction:update', updated);
  return updated;
}

export async function exportExtractionJobCsv(
  userId: number,
  jobId: number
): Promise<{ csvText: string; filename: string }> {
  const job = await getUserExtractionJob(userId, jobId);
  if (!job) {
    throw new Error('عملية الاستخراج غير موجودة.');
  }

  const rows = await queryRows<ExtractedIdRow>(
    `SELECT telegram_user_id FROM extraction_results WHERE job_id = ? ORDER BY id ASC`,
    [jobId]
  );

  const csvText = generateSingleColumnIdCsv(rows.map((r) => String(r.telegram_user_id)));
  return {
    csvText,
    filename: 'telegram-ids.csv',
  };
}

async function runExtractionWorker(jobId: number, userId: number): Promise<void> {
  // Atomic MySQL lock to prevent duplicate execution
  const lockRes = await executeSql(
    `UPDATE extraction_jobs
     SET status = 'running', lock_owner = ?, locked_at = UTC_TIMESTAMP(), started_at = UTC_TIMESTAMP()
     WHERE id = ? AND user_id = ? AND status = 'pending' AND lock_owner IS NULL`,
    [WORKER_LOCK_ID, jobId, userId]
  );

  if (lockRes.affectedRows !== 1) {
    return;
  }

  const controller = new AbortController();
  activeExtractionControllers.set(jobId, controller);

  try {
    const jobRow = await queryOne<ExtractionJobRow>(
      `SELECT * FROM extraction_jobs WHERE id = ? AND user_id = ? LIMIT 1`,
      [jobId, userId]
    );
    if (!jobRow) return;

    const sessionString = await getDecryptedSessionForUserAccount(
      userId,
      Number(jobRow.telegram_account_id)
    );

    const emitSnapshot = async () => {
      const fresh = await getUserExtractionJob(userId, jobId);
      if (fresh) sseBroker.emitToUser(userId, 'extraction:update', fresh);
    };

    await emitSnapshot();

    const { exportedSession } = await extractTelegramMembersInBatches({
      sessionString,
      targetInput: jobRow.target_input,
      abortSignal: controller.signal,
      onChatMeta: async (meta) => {
        await executeSql(
          `UPDATE extraction_jobs
           SET target_title = ?, target_username = ?, target_peer_id = ?, member_count = ?, access_status = ?
           WHERE id = ?`,
          [
            meta.title.slice(0, 255),
            meta.username ? meta.username.slice(0, 128) : null,
            meta.peerId,
            meta.membersCount,
            meta.accessStatus,
            jobId,
          ]
        );
        await emitSnapshot();
      },
      onBatch: async (members) => {
        if (members.length === 0) return;

        // Batch insert deduplicated IDs into extraction_results
        const placeholders = members.map(() => '(?, ?)').join(', ');
        const values: number[] = [];
        for (const m of members) {
          values.push(jobId, m.userId);
        }
        await executeSql(
          `INSERT IGNORE INTO extraction_results (job_id, telegram_user_id) VALUES ${placeholders}`,
          values
        );

        // Store legitimately obtained access hashes encrypted in telegram_entities (never in CSV)
        const withHash = members.filter((m) => m.accessHash !== null);
        if (withHash.length > 0) {
          for (const m of withHash) {
            const encHash = encryptSensitiveText(m.accessHash!).ciphertext;
            await executeSql(
              `INSERT INTO telegram_entities (telegram_account_id, peer_id, peer_type, encrypted_access_hash, username)
               VALUES (?, ?, 'user', ?, ?)
               ON DUPLICATE KEY UPDATE encrypted_access_hash = VALUES(encrypted_access_hash), username = VALUES(username)`,
              [jobRow.telegram_account_id, m.userId, encHash, m.username]
            );
          }
        }

        const countRow = await queryOne<RowDataPacket>(
          `SELECT COUNT(*) AS cnt FROM extraction_results WHERE job_id = ?`,
          [jobId]
        );
        const totalExtracted = Number(countRow?.cnt || 0);
        await executeSql(
          `UPDATE extraction_jobs SET extracted_count = ? WHERE id = ?`,
          [totalExtracted, jobId]
        );
        await emitSnapshot();
      },
      onFloodWait: async (seconds) => {
        await executeSql(
          `UPDATE extraction_jobs
           SET status = 'paused_floodwait',
               error_message = ?,
               finished_at = UTC_TIMESTAMP(),
               lock_owner = NULL
           WHERE id = ?`,
          [`أرجعت Telegram قيد FloodWait لمدة ${seconds} ثانية. تم إيقاف الاستخراج لحماية الحساب.`, jobId]
        );
      },
    });

    await updateEncryptedSessionForAccount(Number(jobRow.telegram_account_id), exportedSession);

    if (controller.signal.aborted) {
      await executeSql(
        `UPDATE extraction_jobs
         SET status = 'stopped', finished_at = UTC_TIMESTAMP(), lock_owner = NULL
         WHERE id = ?`,
        [jobId]
      );
    } else {
      await executeSql(
        `UPDATE extraction_jobs
         SET status = 'completed', finished_at = UTC_TIMESTAMP(), lock_owner = NULL
         WHERE id = ? AND status = 'running'`,
        [jobId]
      );
    }
    await emitSnapshot();
  } catch (err) {
    const msg = err instanceof Error ? err.message.slice(0, 480) : 'فشل الاستخراج من Telegram.';
    await executeSql(
      `UPDATE extraction_jobs
       SET status = IF(status = 'paused_floodwait', 'paused_floodwait', 'failed'),
           error_message = COALESCE(error_message, ?),
           finished_at = UTC_TIMESTAMP(),
           lock_owner = NULL
       WHERE id = ?`,
      [msg, jobId]
    );
    await writeAuditLog({
      userId,
      level: 'error',
      category: 'extraction.worker',
      message: msg,
    });
    const fresh = await getUserExtractionJob(userId, jobId);
    if (fresh) sseBroker.emitToUser(userId, 'extraction:update', fresh);
  } finally {
    activeExtractionControllers.delete(jobId);
  }
}

export async function recoverInterruptedExtractionJobs(): Promise<void> {
  try {
    await executeSql(
      `UPDATE extraction_jobs
       SET status = 'stopped',
           error_message = COALESCE(error_message, 'تم إيقاف المهمة تلقائيًا بسبب إعادة تشغيل الخادم.'),
           finished_at = COALESCE(finished_at, UTC_TIMESTAMP()),
           lock_owner = NULL
       WHERE status IN ('running', 'pending')`,
      []
    );
  } catch {
    // Ignore if DB not yet configured
  }
}
