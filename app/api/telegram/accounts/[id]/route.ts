import { NextResponse, type NextRequest } from 'next/server';
import { jsonErrorResponse, requireAuthenticatedRequest } from '@/lib/api-guards';
import { getClientIp } from '@/lib/security';
import { deleteUserTelegramAccount } from '@/services/telegram-account.service';

export async function DELETE(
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

  const confirmed = req.nextUrl.searchParams.get('confirm') === 'true';
  if (!confirmed) {
    return NextResponse.json(
      { error: 'يجب تأكيد حذف جلسة حساب Telegram أولًا.' },
      { status: 400 }
    );
  }

  try {
    await deleteUserTelegramAccount(auth.user.id, accountId, getClientIp(req));
    return NextResponse.json({ ok: true });
  } catch (err) {
    return jsonErrorResponse(err, 404, 'تعذر حذف حساب Telegram.');
  }
}
