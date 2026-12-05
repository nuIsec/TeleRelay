import { NextResponse, type NextRequest } from 'next/server';
import { getCurrentUserFromRequest } from '@/services/auth.service';
import { listUserTelegramAccounts } from '@/services/telegram-account.service';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const user = await getCurrentUserFromRequest(req);
  if (!user) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }

  const accounts = await listUserTelegramAccounts(user.id);
  const authorizedAccounts = accounts.filter((a) => a.authStatus === 'authorized');

  return NextResponse.json({
    authenticated: true,
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      avatarUrl: user.avatarUrl,
      role: user.sessionRole,
      hasTelegramAccount: authorizedAccounts.length > 0,
    },
  });
}
