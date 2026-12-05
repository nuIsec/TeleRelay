import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { jsonErrorResponse, requireAdminRequest } from '@/lib/api-guards';
import { getClientIp } from '@/lib/security';
import { toggleUserDisabledStatus } from '@/services/admin.service';

const toggleUserSchema = z.object({
  disabled: z.boolean(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminRequest(req);
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const targetUserId = Number.parseInt(id, 10);
  if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
    return NextResponse.json({ error: 'معرف المستخدم غير صالح.' }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'تنسيق الطلب غير صالح.' }, { status: 400 });
  }

  const parsed = toggleUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'قيمة الحالة غير صالحة.' }, { status: 400 });
  }

  try {
    await toggleUserDisabledStatus({
      adminUserId: auth.user.id,
      targetUserId,
      disabled: parsed.data.disabled,
      ipAddress: getClientIp(req),
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return jsonErrorResponse(err, 400, 'تعذر تحديث حالة المستخدم.');
  }
}
