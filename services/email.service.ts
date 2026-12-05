import nodemailer from 'nodemailer';
import { getSubsystemConfigStatus } from '@/lib/env';

function createSmtpTransport() {
  const status = getSubsystemConfigStatus().smtp;
  if (!status.configured) {
    throw new Error('SMTP_NOT_CONFIGURED');
  }

  const host = process.env.SMTP_HOST!.trim();
  const port = Number.parseInt(process.env.SMTP_PORT || '587', 10);
  const user = process.env.SMTP_USER!.trim();
  const pass = process.env.SMTP_PASS!;
  const secure = port === 465;

  return nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass },
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 10000,
  });
}

export async function verifySmtpHealth(): Promise<{ ok: boolean; error?: string }> {
  const status = getSubsystemConfigStatus().smtp;
  if (!status.configured) {
    return { ok: false, error: `Missing SMTP vars: ${status.missing.join(', ')}` };
  }
  try {
    const transporter = createSmtpTransport();
    await transporter.verify();
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message.slice(0, 140) : 'SMTP verification failed',
    };
  }
}

export async function sendAdminMagicLinkEmail(params: {
  recipientEmail: string;
  magicLinkUrl: string;
  expiresMinutes: number;
}): Promise<void> {
  const transporter = createSmtpTransport();
  const from = process.env.SMTP_FROM!.trim();

  await transporter.sendMail({
    from,
    to: params.recipientEmail,
    subject: 'رابط الدخول الإداري المؤقت — TeleRelay',
    text: [
      'تم طلب رابط دخول إداري مؤقت لمنصة TeleRelay.',
      '',
      `الرابط (صالح لمرة واحدة لمدة ${params.expiresMinutes} دقائق):`,
      params.magicLinkUrl,
      '',
      'إذا لم تطلب هذا الرابط، يرجى تجاهل هذه الرسالة.',
    ].join('\n'),
    html: `
      <div dir="rtl" style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff; color: #0f172a;">
        <h2 style="margin: 0 0 12px; font-size: 20px;">رابط الدخول الإداري المؤقت</h2>
        <p style="margin: 0 0 18px; font-size: 14px; line-height: 1.7; color: #334155;">
          استخدم الزر التالي لتسجيل الدخول إلى لوحة الإدارة. هذا الرابط مخصص لاستخدام واحد فقط وتنتهي صلاحيته خلال ${params.expiresMinutes} دقائق.
        </p>
        <a href="${params.magicLinkUrl}" style="display: inline-block; padding: 12px 22px; background: #1e40af; color: #ffffff; text-decoration: none; border-radius: 8px; font-weight: bold; font-size: 14px;">
          الدخول إلى لوحة الإدارة
        </a>
        <p style="margin: 18px 0 0; font-size: 12px; color: #64748b;">
          إذا لم تطلب هذا الرابط، يمكنك تجاهل هذا البريد بأمان.
        </p>
      </div>
    `,
  });
}
