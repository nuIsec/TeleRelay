import { NextResponse } from 'next/server';
import { pingMysql } from '@/lib/db';
import { getAllMissingEnvVars, getSubsystemConfigStatus } from '@/lib/env';

export const dynamic = 'force-dynamic';

export async function GET() {
  const subsystems = getSubsystemConfigStatus();
  const mysqlPing = await pingMysql();
  const missingCount = getAllMissingEnvVars().length;

  return NextResponse.json({
    status: mysqlPing.ok ? 'ok' : 'degraded',
    configured: missingCount === 0,
    subsystems: {
      mysql: {
        configured: subsystems.mysql.configured,
        connected: mysqlPing.ok,
      },
      googleOAuth: { configured: subsystems.googleOAuth.configured },
      smtp: { configured: subsystems.smtp.configured },
      telegramMtproto: { configured: subsystems.telegramMtproto.configured },
      security: { configured: subsystems.security.configured },
      admin: { configured: subsystems.admin.configured },
    },
  });
}
