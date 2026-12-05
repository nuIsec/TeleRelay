import { NextResponse, type NextRequest } from 'next/server';
import { jsonErrorResponse, requireAuthenticatedRequest } from '@/lib/api-guards';
import { listUserTelegramAccounts } from '@/services/telegram-account.service';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await requireAuthenticatedRequest(req);
  if (!auth.ok) return auth.response;

  try {
    const accounts = await listUserTelegramAccounts(auth.user.id);
    return NextResponse.json({ accounts });
  } catch (err) {
    return jsonErrorResponse(err, 500, 'تعذر تحميل حسابات Telegram.');
  }
}
