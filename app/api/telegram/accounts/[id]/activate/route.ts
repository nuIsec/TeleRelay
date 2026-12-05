import { NextResponse, type NextRequest } from 'next/server';
import { jsonErrorResponse, requireAuthenticatedRequest } from '@/lib/api-guards';
import { setActiveTelegramAccount } from '@/services/telegram-account.service';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuthenticatedRequest(req);
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const accountId = Number.parseInt(id, 10);
  if (!Number.isInteger(accountId) || accountId <= 0) {
    return NextResponse.json({ error: 'معرف الحساب غير صالح.' }, { status: 400 });
  }

  try {
    const account = await setActiveTelegramAccount(auth.user.id, accountId);
    return NextResponse.json({ account });
  } catch (err) {
    return jsonErrorResponse(err, 404, 'تعذر تفعيل حساب Telegram.');
  }
}
