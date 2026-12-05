import { TelegramClient } from '@mtcute/node';
import { Long, MemoryStorage, tl } from '@mtcute/core';
import { getTelegramApiCredentials } from '../lib/env.ts';

export interface InspectedChatInfo {
  peerId: number;
  title: string;
  username: string | null;
  chatType: string;
  membersCount: number | null;
  isMember: boolean;
  isCreator: boolean;
  isAdmin: boolean;
  canInviteUsers: boolean;
  hasJoinRequests: boolean;
  inviteLink: string | null;
  accessStatus: 'accessible' | 'not_member' | 'insufficient_permissions' | 'unavailable';
  photoDataUrl: string | null;
}

export interface ExtractedMemberRecord {
  userId: number;
  accessHash: string | null;
  username: string | null;
}

export type InviteMemberOutcome =
  | { outcome: 'invited'; detail: string }
  | { outcome: 'already_member'; detail: string }
  | { outcome: 'privacy_restricted'; detail: string }
  | { outcome: 'invalid_user'; detail: string }
  | { outcome: 'entity_unavailable'; detail: string }
  | { outcome: 'flood_wait'; waitSeconds: number; detail: string }
  | { outcome: 'temp_error'; detail: string };

function parseRpcError(err: unknown): { code: string; message: string; floodSeconds: number | null } {
  const anyErr = err as { errorMessage?: string; text?: string; message?: string; seconds?: number };
  const raw = String(anyErr?.errorMessage || anyErr?.text || anyErr?.message || '');
  const floodMatch = raw.match(/FLOOD_WAIT_(\d+)/i);
  const floodSeconds =
    typeof anyErr?.seconds === 'number'
      ? anyErr.seconds
      : floodMatch
        ? Number.parseInt(floodMatch[1], 10)
        : null;
  return {
    code: raw.toUpperCase(),
    message: raw,
    floodSeconds,
  };
}

export function createMtprotoClient(): TelegramClient {
  const { apiId, apiHash } = getTelegramApiCredentials();
  return new TelegramClient({
    apiId,
    apiHash,
    storage: new MemoryStorage(),
    disableUpdates: true,
  });
}

export async function runWithTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error('TELEGRAM_MTPROTO_TIMEOUT'));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function withAuthorizedClient<T>(
  sessionString: string,
  fn: (client: TelegramClient) => Promise<T>
): Promise<T> {
  const client = createMtprotoClient();
  const { timeoutMs } = getTelegramApiCredentials();
  try {
    await runWithTimeout(client.importSession(sessionString, true), timeoutMs);
    await runWithTimeout(client.connect(), timeoutMs);
    return await fn(client);
  } finally {
    await client.destroy().catch(() => undefined);
  }
}

export async function sendTelegramLoginCode(phone: string): Promise<{
  phoneCodeHash: string;
  tempSession: string;
  codeType: string;
}> {
  const client = createMtprotoClient();
  const { timeoutMs } = getTelegramApiCredentials();
  try {
    await runWithTimeout(client.connect(), timeoutMs);
    const res = await runWithTimeout(client.sendCode({ phone }), timeoutMs);
    if ('id' in res) {
      throw new Error('ALREADY_AUTHORIZED_UNEXPECTED');
    }
    const tempSession = await client.exportSession();
    return {
      phoneCodeHash: res.phoneCodeHash,
      tempSession,
      codeType: String(res.type || 'app'),
    };
  } finally {
    await client.destroy().catch(() => undefined);
  }
}

export async function verifyTelegramLoginCode(params: {
  tempSession: string;
  phone: string;
  phoneCodeHash: string;
  phoneCode: string;
}): Promise<
  | { status: 'authorized'; sessionString: string; user: { id: number; displayName: string; username: string | null } }
  | { status: 'password_required'; tempSession: string }
> {
  const client = createMtprotoClient();
  const { timeoutMs } = getTelegramApiCredentials();
  try {
    await runWithTimeout(client.importSession(params.tempSession, true), timeoutMs);
    await runWithTimeout(client.connect(), timeoutMs);
    try {
      const user = await runWithTimeout(
        client.signIn({
          phone: params.phone,
          phoneCodeHash: params.phoneCodeHash,
          phoneCode: params.phoneCode,
        }),
        timeoutMs
      );
      const sessionString = await client.exportSession();
      return {
        status: 'authorized',
        sessionString,
        user: {
          id: user.id,
          displayName: user.displayName || 'Telegram User',
          username: user.username || null,
        },
      };
    } catch (err) {
      const parsed = parseRpcError(err);
      if (parsed.code.includes('SESSION_PASSWORD_NEEDED')) {
        const updatedTemp = await client.exportSession();
        return {
          status: 'password_required',
          tempSession: updatedTemp,
        };
      }
      throw err;
    }
  } finally {
    await client.destroy().catch(() => undefined);
  }
}

export async function verifyTelegramTwoFactorPassword(params: {
  tempSession: string;
  password: string;
}): Promise<{
  sessionString: string;
  user: { id: number; displayName: string; username: string | null };
}> {
  const client = createMtprotoClient();
  const { timeoutMs } = getTelegramApiCredentials();
  try {
    await runWithTimeout(client.importSession(params.tempSession, true), timeoutMs);
    await runWithTimeout(client.connect(), timeoutMs);
    const user = await runWithTimeout(client.checkPassword({ password: params.password }), timeoutMs);
    const sessionString = await client.exportSession();
    return {
      sessionString,
      user: {
        id: user.id,
        displayName: user.displayName || 'Telegram User',
        username: user.username || null,
      },
    };
  } finally {
    await client.destroy().catch(() => undefined);
  }
}

export async function checkTelegramSessionAlive(sessionString: string): Promise<{
  connected: boolean;
  displayName?: string;
  username?: string | null;
  error?: string;
}> {
  try {
    return await withAuthorizedClient(sessionString, async (client) => {
      const me = await client.getMe();
      return {
        connected: true,
        displayName: me.displayName,
        username: me.username || null,
      };
    });
  } catch (err) {
    const parsed = parseRpcError(err);
    return {
      connected: false,
      error: parsed.code || 'CONNECTION_FAILED',
    };
  }
}

export async function inspectTelegramChat(
  sessionString: string,
  targetInput: string
): Promise<InspectedChatInfo> {
  return withAuthorizedClient(sessionString, async (client) => {
    const chat = await client.getChat(targetInput);
    let membersCount = chat.membersCount ?? null;
    let inviteLink: string | null = null;
    let photoDataUrl: string | null = null;

    try {
      const fullChat = await client.getFullChat(chat.id);
      if (fullChat.membersCount !== null && fullChat.membersCount !== undefined) {
        membersCount = fullChat.membersCount;
      }
      if (fullChat.inviteLink?.link) {
        inviteLink = fullChat.inviteLink.link;
      }
    } catch {
      // Optional full metadata
    }

    if (chat.photo?.small) {
      try {
        const buf = await client.downloadAsBuffer(chat.photo.small);
        if (buf.length > 0 && buf.length < 256 * 1024) {
          photoDataUrl = `data:image/jpeg;base64,${Buffer.from(buf).toString('base64')}`;
        }
      } catch {
        photoDataUrl = null;
      }
    }

    let canInviteUsers = false;
    if (chat.isMember) {
      if (chat.isCreator) {
        canInviteUsers = true;
      } else if (chat.isAdmin && chat.adminRights?.inviteUsers) {
        canInviteUsers = true;
      } else if (chat.isGroup && chat.defaultPermissions?.canInviteUsers) {
        canInviteUsers = true;
      } else {
        try {
          const selfMember = await client.getChatMember({ chatId: chat.id, userId: 'self' });
          if (selfMember?.status === 'creator') {
            canInviteUsers = true;
          } else if (selfMember?.status === 'admin' && selfMember.permissions?.inviteUsers) {
            canInviteUsers = true;
          }
        } catch {
          // Leave false
        }
      }
    }

    let accessStatus: InspectedChatInfo['accessStatus'] = 'unavailable';
    if (chat.isBanned || chat.isLikelyUnavailable) {
      accessStatus = 'unavailable';
    } else if (!chat.isMember && chat.chatType === 'channel') {
      accessStatus = 'not_member';
    } else if (chat.isMember || chat.username) {
      accessStatus = canInviteUsers ? 'accessible' : 'insufficient_permissions';
    }

    return {
      peerId: chat.id,
      title: chat.title || targetInput,
      username: chat.username || null,
      chatType: chat.chatType,
      membersCount,
      isMember: chat.isMember,
      isCreator: chat.isCreator,
      isAdmin: chat.isAdmin,
      canInviteUsers,
      hasJoinRequests: chat.hasJoinRequests,
      inviteLink,
      accessStatus,
      photoDataUrl,
    };
  });
}

/**
 * Paginated MTProto member extraction inspired by Amanbytes/mtcute.
 * Yields batches cleanly to prevent unbounded memory consumption on large channels/groups.
 */
export async function extractTelegramMembersInBatches(params: {
  sessionString: string;
  targetInput: string;
  abortSignal: AbortSignal;
  onChatMeta: (meta: InspectedChatInfo) => Promise<void>;
  onBatch: (members: ExtractedMemberRecord[]) => Promise<void>;
  onFloodWait: (seconds: number) => Promise<void>;
}): Promise<{ exportedSession: string }> {
  return withAuthorizedClient(params.sessionString, async (client) => {
    const chat = await client.getChat(params.targetInput);
    let membersCount = chat.membersCount ?? null;
    try {
      const fullChat = await client.getFullChat(chat.id);
      if (fullChat.membersCount !== null) membersCount = fullChat.membersCount;
    } catch {
      // Ignore optional full chat failure
    }

    await params.onChatMeta({
      peerId: chat.id,
      title: chat.title || params.targetInput,
      username: chat.username || null,
      chatType: chat.chatType,
      membersCount,
      isMember: chat.isMember,
      isCreator: chat.isCreator,
      isAdmin: chat.isAdmin,
      canInviteUsers: Boolean(chat.isCreator || chat.adminRights?.inviteUsers),
      hasJoinRequests: chat.hasJoinRequests,
      inviteLink: null,
      accessStatus: chat.isLikelyUnavailable ? 'unavailable' : 'accessible',
      photoDataUrl: null,
    });

    const seenIds = new Set<number>();
    const batch: ExtractedMemberRecord[] = [];
    const BATCH_FLUSH_SIZE = 100;

    const flushBatch = async () => {
      if (batch.length > 0) {
        const copy = batch.splice(0, batch.length);
        await params.onBatch(copy);
      }
    };

    try {
      for await (const member of client.iterChatMembers(chat.id, {
        type: 'all',
        chunkSize: 200,
      })) {
        if (params.abortSignal.aborted) {
          break;
        }
        const user = member.user;
        if (!user || user.isDeleted || user.id <= 0 || seenIds.has(user.id)) {
          continue;
        }
        seenIds.add(user.id);
        const rawAccessHash = user.raw.accessHash ? user.raw.accessHash.toString() : null;
        batch.push({
          userId: user.id,
          accessHash: rawAccessHash,
          username: user.username || null,
        });

        if (batch.length >= BATCH_FLUSH_SIZE) {
          await flushBatch();
        }
      }
      await flushBatch();
    } catch (err) {
      await flushBatch();
      const parsed = parseRpcError(err);
      if (parsed.floodSeconds !== null) {
        await params.onFloodWait(parsed.floodSeconds);
      }
      throw err;
    }

    const exportedSession = await client.exportSession();
    return { exportedSession };
  });
}

/**
 * Invites a single member using official MTProto addChatMembers.
 * Uses decrypted accessHash from telegram_entities when available, never invents fake hashes,
 * never sends automated DMs, and strictly honors Telegram privacy & FloodWait rules.
 */
export async function inviteMemberViaMtproto(params: {
  client: TelegramClient;
  chatId: number;
  userId: number;
  accessHash: string | null;
}): Promise<InviteMemberOutcome> {
  try {
    let targetPeer: number | tl.RawInputPeerUser = params.userId;
    if (params.accessHash) {
      targetPeer = {
        _: 'inputPeerUser',
        userId: params.userId,
        accessHash: Long.fromString(params.accessHash),
      };
    }

    const missing = await params.client.addChatMembers(params.chatId, targetPeer, {
      forwardCount: 0,
    });

    if (missing.length > 0) {
      const m = missing[0];
      if (m.premiumWouldAllowInvite || m.premiumRequiredForPm) {
        return {
          outcome: 'privacy_restricted',
          detail: 'رفضت Telegram الدعوة المباشرة بسبب إعدادات الخصوصية أو قيود الحساب.',
        };
      }
      return {
        outcome: 'privacy_restricted',
        detail: 'إعدادات خصوصية المستخدم تمنع الدعوة المباشرة؛ يمكن مشاركة رابط الدعوة يدويًا فقط.',
      };
    }

    return {
      outcome: 'invited',
      detail: 'تمت الدعوة بنجاح عبر Telegram MTProto.',
    };
  } catch (err) {
    const parsed = parseRpcError(err);

    if (parsed.floodSeconds !== null) {
      return {
        outcome: 'flood_wait',
        waitSeconds: parsed.floodSeconds,
        detail: `أرجعت Telegram قيد FloodWait لمدة ${parsed.floodSeconds} ثانية.`,
      };
    }

    if (parsed.code.includes('PEER_FLOOD')) {
      return {
        outcome: 'flood_wait',
        waitSeconds: 900,
        detail: 'أرجعت Telegram قيد PEER_FLOOD مؤقت على الحساب. تم إيقاف العملية احترامًا للقيود.',
      };
    }

    if (parsed.code.includes('USER_ALREADY_PARTICIPANT')) {
      return {
        outcome: 'already_member',
        detail: 'المستخدم موجود بالفعل في القناة أو الجروب.',
      };
    }

    if (
      parsed.code.includes('USER_PRIVACY_RESTRICTED') ||
      parsed.code.includes('USER_NOT_MUTUAL_CONTACT') ||
      parsed.code.includes('USER_CHANNELS_TOO_MUCH')
    ) {
      return {
        outcome: 'privacy_restricted',
        detail: 'رفضت Telegram الدعوة بسبب إعدادات الخصوصية أو قيود المستخدم.',
      };
    }

    if (
      parsed.code.includes('USER_ID_INVALID') ||
      parsed.code.includes('INPUT_USER_DEACTIVATED')
    ) {
      return {
        outcome: 'invalid_user',
        detail: 'معرف المستخدم غير صالح أو الحساب محذوف.',
      };
    }

    if (
      parsed.code.includes('PEER_ID_INVALID') ||
      parsed.code.includes('MtPeerNotFoundError') ||
      err instanceof Error && err.name === 'MtPeerNotFoundError'
    ) {
      return {
        outcome: 'entity_unavailable',
        detail: 'بيانات الكيان (Access Hash) غير متاحة لهذا المعرف حاليًا.',
      };
    }

    return {
      outcome: 'temp_error',
      detail: `خطأ مؤقت من Telegram: ${parsed.code || 'UNKNOWN_ERROR'}`,
    };
  }
}
