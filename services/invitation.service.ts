import os from 'node:os';
import type { RowDataPacket } from 'mysql2/promise';
import { executeSql, queryOne, queryRows, writeAuditLog } from '../lib/db.ts';
import { decryptSensitiveText, encryptSensitiveText, hashToken } from '../lib/crypto.ts';
import { parseAndValidateIdCsv } from '../lib/csv.ts';
import { sanitizeCsvFilename } from '../lib/security.ts';
import {
  getDecryptedSessionForUserAccount,
  updateEncryptedSessionForAccount,
} from './telegram-account.service.ts';
import {
  inspectTelegramChat,
  inviteMemberViaMtproto,
  withAuthorizedClient,
} from './telegram-mtproto.service.ts';
import { sseBroker } from './sse.service.ts';

export interface UploadedCsvDTO {
  id: number;
  filename: string;
  rowCount: number;
  duplicateCountRemoved?: number;
  createdAt: string;
}

export interface InvitationJobDTO {
  id: number;
  telegramAccountId: number;
  csvFileId: number;
  targetInput: string;
  targetTitle: string | null;
  targetUsername: string | null;
  targetInviteLink: string | null;
  intervalSeconds: number;
  totalCount: number;
  processedCount: number;
  invitedCount: number;
  alreadyMemberCount: number;
  privacyRestrictedCount: number;
  invalidCount: number;
  unavailableCount: number;
  failedCount: number;
  status: 'pending' | 'running' | 'completed' | 'stopped' | 'paused_floodwait' | 'failed';
  pauseReason: string | null;
  floodWaitUntil: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
}

export interface InvitationResultDTO {
  telegramUserId: number;
  outcome:
    | 'invited'
    | 'already_member'
    | 'privacy_restricted'
    | 'invalid_user'
    | 'entity_unavailable'
    | 'flood_wait'
    | 'temp_error';
  detailMessage: string | null;
  inviteLink: string | null;
  processedAt: string;
}

interface CsvFileRow extends RowDataPacket {
  id: number;
  user_id: number;
  filename: string;
  row_count: number;
  encrypted_ids_json: string;
  created_at: Date;
}

interface InvitationJobRow extends RowDataPacket {
  id: number;
  user_id: number;
  telegram_account_id: number;
  csv_file_id: number;
  target_input: string;
  target_title: string | null;
  target_username: string | null;
  target_peer_id: number | null;
  target_invite_link: string | null;
  interval_seconds: number;
  total_count: number;
  processed_count: number;
  invited_count: number;
  already_member_count: number;
  privacy_restricted_count: number;
  invalid_count: number;
  unavailable_count: number;
  failed_count: number;
  status: InvitationJobDTO['status'];
  pause_reason: string | null;
  flood_wait_until: Date | null;
  started_at: Date | null;
  finished_at: Date | null;
  created_at: Date;
}

interface EntityHashRow extends RowDataPacket {
  peer_id: number;
  encrypted_access_hash: string | null;
}

interface InvitationResultRow extends RowDataPacket {
  telegram_user_id: number;
  outcome: InvitationResultDTO['outcome'];
  detail_message: string | null;
  invite_link: string | null;
  processed_at: Date;
}

const activeInviteControllers = new Map<number, AbortController>();
const WORKER_LOCK_ID = `${os.hostname()}-${process.pid}`;

function mapJobRow(row: InvitationJobRow): InvitationJobDTO {
  return {
    id: Number(row.id),
    telegramAccountId: Number(row.telegram_account_id),
    csvFileId: Number(row.csv_file_id),
    targetInput: row.target_input,
    targetTitle: row.target_title,
    targetUsername: row.target_username,
    targetInviteLink: row.target_invite_link,
    intervalSeconds: Number(row.interval_seconds),
    totalCount: Number(row.total_count),
    processedCount: Number(row.processed_count),
    invitedCount: Number(row.invited_count),
    alreadyMemberCount: Number(row.already_member_count),
    privacyRestrictedCount: Number(row.privacy_restricted_count),
    invalidCount: Number(row.invalid_count),
    unavailableCount: Number(row.unavailable_count),
    failedCount: Number(row.failed_count),
    status: row.status,
    pauseReason: row.pause_reason,
    floodWaitUntil: row.flood_wait_until ? new Date(row.flood_wait_until).toISOString() : null,
    startedAt: row.started_at ? new Date(row.started_at).toISOString() : null,
    finishedAt: row.finished_at ? new Date(row.finished_at).toISOString() : null,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

export async function uploadAndStoreCsvForUser(params: {
  userId: number;
  filename: string;
  buffer: Buffer;
}): Promise<UploadedCsvDTO> {
  const safeName = sanitizeCsvFilename(params.filename);
  const parsed = parseAndValidateIdCsv(params.buffer);
  const sha256 = hashToken(params.buffer.toString('utf8'));
  const { ciphertext } = encryptSensitiveText(JSON.stringify(parsed.ids));

  const insertRes = await executeSql(
    `INSERT INTO csv_files (user_id, filename, sha256_hash, row_count, encrypted_ids_json, source_type)
     VALUES (?, ?, ?, ?, ?, 'upload')`,
    [params.userId, safeName, sha256, parsed.ids.length, ciphertext]
  );

  return {
    id: Number(insertRes.insertId),
    filename: safeName,
    rowCount: parsed.ids.length,
    duplicateCountRemoved: parsed.duplicateCount,
    createdAt: new Date().toISOString(),
  };
}

export async function listUserCsvFiles(userId: number): Promise<UploadedCsvDTO[]> {
  const rows = await queryRows<CsvFileRow>(
    `SELECT id, filename, row_count, created_at
     FROM csv_files
     WHERE user_id = ?
     ORDER BY created_at DESC
     LIMIT 20`,
    [userId]
  );
  return rows.map((r) => ({
    id: Number(r.id),
    filename: r.filename,
    rowCount: Number(r.row_count),
    createdAt: new Date(r.created_at).toISOString(),
  }));
}

export async function listUserInvitationJobs(userId: number): Promise<InvitationJobDTO[]> {
  const rows = await queryRows<InvitationJobRow>(
    `SELECT * FROM invitation_jobs WHERE user_id = ? ORDER BY created_at DESC LIMIT 20`,
    [userId]
  );
  return rows.map(mapJobRow);
}

export async function getUserInvitationJob(
  userId: number,
  jobId: number
): Promise<InvitationJobDTO | null> {
  const row = await queryOne<InvitationJobRow>(
    `SELECT * FROM invitation_jobs WHERE id = ? AND user_id = ? LIMIT 1`,
    [jobId, userId]
  );
  return row ? mapJobRow(row) : null;
}

export async function getUserInvitationJobResults(
  userId: number,
  jobId: number
): Promise<InvitationResultDTO[]> {
  const job = await getUserInvitationJob(userId, jobId);
  if (!job) throw new Error('عملية الإضافة غير موجودة.');

  const rows = await queryRows<InvitationResultRow>(
    `SELECT telegram_user_id, outcome, detail_message, invite_link, processed_at
     FROM invitation_results
     WHERE job_id = ?
     ORDER BY id DESC
     LIMIT 100`,
    [jobId]
  );

  return rows.map((r) => ({
    telegramUserId: Number(r.telegram_user_id),
    outcome: r.outcome,
    detailMessage: r.detail_message,
    inviteLink: r.invite_link,
    processedAt: new Date(r.processed_at).toISOString(),
  }));
}

export async function createAndStartInvitationJob(params: {
  userId: number;
  telegramAccountId: number;
  csvFileId: number;
  targetInput: string;
  intervalSeconds: number;
}): Promise<InvitationJobDTO> {
  if (params.intervalSeconds < 2 || params.intervalSeconds > 300) {
    throw new Error('يجب أن يكون الفاصل الزمني ثانيتين على الأقل.');
  }

  // Verify user owns CSV file
  const csvRow = await queryOne<CsvFileRow>(
    `SELECT id, row_count, encrypted_ids_json FROM csv_files WHERE id = ? AND user_id = ? LIMIT 1`,
    [params.csvFileId, params.userId]
  );
  if (!csvRow) {
    throw new Error('ملف CSV غير موجود أو لا تملك صلاحية استخدامه.');
  }

  // Ensure no concurrent invitation job on same account
  const runningSameAcc = await queryOne<RowDataPacket>(
    `SELECT id FROM invitation_jobs
     WHERE user_id = ? AND telegram_account_id = ? AND status IN ('pending', 'running')
     LIMIT 1`,
    [params.userId, params.telegramAccountId]
  );
  if (runningSameAcc) {
    throw new Error('يوجد بالفعل عملية إضافة قيد التشغيل على هذا الحساب.');
  }

  // Verify account ownership & channel permissions via MTProto BEFORE starting job
  const sessionString = await getDecryptedSessionForUserAccount(
    params.userId,
    params.telegramAccountId
  );
  const chatInfo = await inspectTelegramChat(sessionString, params.targetInput);

  if (!chatInfo.isMember) {
    throw new Error('حساب Telegram المحدد ليس عضوًا في القناة أو الجروب المستهدف.');
  }
  if (!chatInfo.canInviteUsers) {
    throw new Error('حساب Telegram المحدد لا يملك صلاحية دعوة الأعضاء في هذه القناة أو الجروب.');
  }

  const insertRes = await executeSql(
    `INSERT INTO invitation_jobs
       (user_id, telegram_account_id, csv_file_id, target_input, target_title, target_username,
        target_peer_id, target_invite_link, interval_seconds, total_count, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
    [
      params.userId,
      params.telegramAccountId,
      params.csvFileId,
      params.targetInput,
      chatInfo.title.slice(0, 255),
      chatInfo.username ? chatInfo.username.slice(0, 128) : null,
      chatInfo.peerId,
      chatInfo.inviteLink ? chatInfo.inviteLink.slice(0, 255) : null,
      params.intervalSeconds,
      csvRow.row_count,
    ]
  );

  const jobId = Number(insertRes.insertId);
  const job = await getUserInvitationJob(params.userId, jobId);
  if (!job) throw new Error('تعذر إنشاء عملية الإضافة.');

  void runInvitationWorker(jobId, params.userId);
  return job;
}

export async function stopUserInvitationJob(
  userId: number,
  jobId: number
): Promise<InvitationJobDTO> {
  const job = await getUserInvitationJob(userId, jobId);
  if (!job) throw new Error('عملية الإضافة غير موجودة.');

  const controller = activeInviteControllers.get(jobId);
  if (controller) controller.abort();

  await executeSql(
    `UPDATE invitation_jobs
     SET status = 'stopped',
         pause_reason = 'تم إيقاف العملية بواسطة المستخدم.',
         finished_at = COALESCE(finished_at, UTC_TIMESTAMP()),
         lock_owner = NULL
     WHERE id = ? AND user_id = ? AND status IN ('pending', 'running')`,
    [jobId, userId]
  );

  const updated = (await getUserInvitationJob(userId, jobId))!;
  sseBroker.emitToUser(userId, 'invitation:update', updated);
  return updated;
}

function sleepAbortable(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

async function runInvitationWorker(jobId: number, userId: number): Promise<void> {
  const lockRes = await executeSql(
    `UPDATE invitation_jobs
     SET status = 'running', lock_owner = ?, locked_at = UTC_TIMESTAMP(), started_at = COALESCE(started_at, UTC_TIMESTAMP())
     WHERE id = ? AND user_id = ? AND status = 'pending' AND lock_owner IS NULL`,
    [WORKER_LOCK_ID, jobId, userId]
  );

  if (lockRes.affectedRows !== 1) return;

  const controller = new AbortController();
  activeInviteControllers.set(jobId, controller);

  try {
    const jobRow = await queryOne<InvitationJobRow>(
      `SELECT * FROM invitation_jobs WHERE id = ? AND user_id = ? LIMIT 1`,
      [jobId, userId]
    );
    if (!jobRow) return;

    const csvRow = await queryOne<CsvFileRow>(
      `SELECT encrypted_ids_json FROM csv_files WHERE id = ? AND user_id = ? LIMIT 1`,
      [jobRow.csv_file_id, userId]
    );
    if (!csvRow) throw new Error('ملف CSV غير متاح.');

    const allIds = JSON.parse(decryptSensitiveText(csvRow.encrypted_ids_json)) as string[];

    // Skip IDs already processed in this job (safe resume & strict deduplication)
    const processedRows = await queryRows<RowDataPacket>(
      `SELECT telegram_user_id FROM invitation_results WHERE job_id = ?`,
      [jobId]
    );
    const alreadyProcessed = new Set(processedRows.map((r) => String(r.telegram_user_id)));

    const sessionString = await getDecryptedSessionForUserAccount(
      userId,
      Number(jobRow.telegram_account_id)
    );

    const emitUpdate = async () => {
      const fresh = await getUserInvitationJob(userId, jobId);
      const results = await getUserInvitationJobResults(userId, jobId);
      if (fresh) {
        sseBroker.emitToUser(userId, 'invitation:update', { job: fresh, results });
      }
    };

    await emitUpdate();

    await withAuthorizedClient(sessionString, async (client) => {
      const chat = await client.getChat(jobRow.target_input);

      for (const rawId of allIds) {
        if (controller.signal.aborted) break;
        if (alreadyProcessed.has(rawId)) continue;
        alreadyProcessed.add(rawId);

        const userIdNum = Number.parseInt(rawId, 10);
        if (!Number.isSafeInteger(userIdNum) || userIdNum <= 0) continue;

        // Look up encrypted access_hash from telegram_entities if legitimately obtained during extraction
        const entityRow = await queryOne<EntityHashRow>(
          `SELECT peer_id, encrypted_access_hash
           FROM telegram_entities
           WHERE telegram_account_id = ? AND peer_id = ?
           LIMIT 1`,
          [jobRow.telegram_account_id, userIdNum]
        );
        const accessHash = entityRow?.encrypted_access_hash
          ? decryptSensitiveText(entityRow.encrypted_access_hash)
          : null;

        const outcome = await inviteMemberViaMtproto({
          client,
          chatId: chat.id,
          userId: userIdNum,
          accessHash,
        });

        const inviteLinkToShare =
          outcome.outcome === 'privacy_restricted' ? jobRow.target_invite_link : null;

        await executeSql(
          `INSERT IGNORE INTO invitation_results (job_id, telegram_user_id, outcome, detail_message, invite_link)
           VALUES (?, ?, ?, ?, ?)`,
          [jobId, userIdNum, outcome.outcome, outcome.detail.slice(0, 512), inviteLinkToShare]
        );

        const columnMap: Record<string, string> = {
          invited: 'invited_count',
          already_member: 'already_member_count',
          privacy_restricted: 'privacy_restricted_count',
          invalid_user: 'invalid_count',
          entity_unavailable: 'unavailable_count',
          flood_wait: 'failed_count',
          temp_error: 'failed_count',
        };
        const incCol = columnMap[outcome.outcome] || 'failed_count';

        if (outcome.outcome === 'flood_wait') {
          const waitUntil = new Date(Date.now() + outcome.waitSeconds * 1000);
          await executeSql(
            `UPDATE invitation_jobs
             SET processed_count = processed_count + 1,
                 ${incCol} = ${incCol} + 1,
                 status = 'paused_floodwait',
                 pause_reason = ?,
                 flood_wait_until = ?,
                 finished_at = UTC_TIMESTAMP(),
                 lock_owner = NULL
             WHERE id = ?`,
            [outcome.detail.slice(0, 512), waitUntil, jobId]
          );
          await emitUpdate();
          return;
        }

        await executeSql(
          `UPDATE invitation_jobs
           SET processed_count = processed_count + 1,
               ${incCol} = ${incCol} + 1
           WHERE id = ?`,
          [jobId]
        );

        await emitUpdate();

        // Check DB stop flag as well
        const statusCheck = await queryOne<RowDataPacket>(
          `SELECT status FROM invitation_jobs WHERE id = ? LIMIT 1`,
          [jobId]
        );
        if (statusCheck?.status !== 'running') {
          break;
        }

        await sleepAbortable(jobRow.interval_seconds * 1000, controller.signal);
      }

      const exportedSession = await client.exportSession();
      await updateEncryptedSessionForAccount(Number(jobRow.telegram_account_id), exportedSession);
    });

    if (controller.signal.aborted) {
      await executeSql(
        `UPDATE invitation_jobs
         SET status = 'stopped', finished_at = UTC_TIMESTAMP(), lock_owner = NULL
         WHERE id = ? AND status = 'running'`,
        [jobId]
      );
    } else {
      await executeSql(
        `UPDATE invitation_jobs
         SET status = 'completed', finished_at = UTC_TIMESTAMP(), lock_owner = NULL
         WHERE id = ? AND status = 'running'`,
        [jobId]
      );
    }

    await emitUpdate();
  } catch (err) {
    const msg = err instanceof Error ? err.message.slice(0, 480) : 'فشلت عملية إضافة الأعضاء.';
    await executeSql(
      `UPDATE invitation_jobs
       SET status = IF(status = 'paused_floodwait', 'paused_floodwait', 'failed'),
           pause_reason = COALESCE(pause_reason, ?),
           finished_at = UTC_TIMESTAMP(),
           lock_owner = NULL
       WHERE id = ?`,
      [msg, jobId]
    );
    await writeAuditLog({
      userId,
      level: 'error',
      category: 'invitation.worker',
      message: msg,
    });
    const fresh = await getUserInvitationJob(userId, jobId);
    if (fresh) sseBroker.emitToUser(userId, 'invitation:update', { job: fresh, results: [] });
  } finally {
    activeInviteControllers.delete(jobId);
  }
}

export async function recoverInterruptedInvitationJobs(): Promise<void> {
  try {
    await executeSql(
      `UPDATE invitation_jobs
       SET status = 'stopped',
           pause_reason = COALESCE(pause_reason, 'تم إيقاف المهمة تلقائيًا بسبب إعادة تشغيل الخادم.'),
           finished_at = COALESCE(finished_at, UTC_TIMESTAMP()),
           lock_owner = NULL
       WHERE status IN ('running', 'pending')`,
      []
    );
  } catch {
    // Ignore if DB not configured
  }
}
