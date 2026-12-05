import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { jsonErrorResponse, requireAuthenticatedRequest } from '@/lib/api-guards';
import { normalizeTelegramTarget } from '@/lib/security';
import {
  getActiveTelegramAccount,
  getDecryptedSessionForUserAccount,
} from '@/services/telegram-account.service';
import { inspectTelegramChat } from '@/services/telegram-mtproto.service';

const channelInfoSchema = z.object({
  target: z.string().min(1, 'أدخل رابط القناة أو الجروب.').max(200),
  accountId: z.number().int().positive().optional(),
});

export async function POST(req: NextRequest) {
  const auth = await requireAuthenticatedRequest(req);
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'تنسيق الطلب غير صالح.' }, { status: 400 });
  }

  const parsed = channelInfoSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'مدخلات غير صالحة.' },
      { status: 400 }
    );
  }

  try {
    const normalizedTarget = normalizeTelegramTarget(parsed.data.target);
    let accountId = parsed.data.accountId;
    if (!accountId) {
      const active = await getActiveTelegramAccount(auth.user.id);
      if (!active) {
        return NextResponse.json(
          { error: 'قم بربط حساب Telegram الخاص بك لتفعيل وظائف المنصة.' },
          { status: 400 }
        );
      }
      accountId = active.id;
    }

    const session = await getDecryptedSessionForUserAccount(auth.user.id, accountId);
    const info = await inspectTelegramChat(session, normalizedTarget);

    return NextResponse.json({ info, normalizedTarget, accountId });
  } catch (err) {
    return jsonErrorResponse(err, 400, 'تعذر جلب معلومات القناة أو الجروب من Telegram.');
  }
}
