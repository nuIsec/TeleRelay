export interface SubsystemConfigStatus {
  mysql: { configured: boolean; missing: string[] };
  googleOAuth: { configured: boolean; missing: string[] };
  smtp: { configured: boolean; missing: string[] };
  telegramMtproto: { configured: boolean; missing: string[] };
  security: { configured: boolean; missing: string[] };
  admin: { configured: boolean; missing: string[] };
}

function isSet(name: string): boolean {
  const val = process.env[name];
  if (!val) return false;
  const trimmed = val.trim();
  if (!trimmed) return false;
  // Reject obvious unconfigured placeholders from .env.example
  if (trimmed === 'mysql-' || trimmed === 'smtp-' || trimmed === 'https://') {
    return false;
  }
  return true;
}

export function getPort(): number {
  const raw = process.env.PORT;
  if (!raw) return 3000;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isInteger(parsed) || parsed <= 0 || parsed > 65535) {
    return 3000;
  }
  return parsed;
}

export function getHost(): string {
  return process.env.HOST?.trim() || '0.0.0.0';
}

export function isTrustProxyEnabled(): boolean {
  const val = process.env.TRUST_PROXY?.trim();
  return val === '1' || val === 'true';
}

export function getAppUrl(fallbackOrigin?: string): string {
  const raw = process.env.APP_URL?.trim();
  if (raw && raw !== 'https://' && (raw.startsWith('http://') || raw.startsWith('https://'))) {
    return raw.replace(/\/+$/, '');
  }
  if (fallbackOrigin) {
    return fallbackOrigin.replace(/\/+$/, '');
  }
  return `http://localhost:${getPort()}`;
}

export function getSubsystemConfigStatus(): SubsystemConfigStatus {
  const check = (keys: string[]) => {
    const missing = keys.filter((k) => !isSet(k));
    return { configured: missing.length === 0, missing };
  };

  return {
    mysql: check(['DATABASE_HOST', 'DATABASE_USER', 'DATABASE_NAME', 'DATABASE_PASSWORD']),
    googleOAuth: check(['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET']),
    smtp: check(['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM']),
    telegramMtproto: check(['TELEGRAM_API_ID', 'TELEGRAM_API_HASH']),
    security: check(['SESSION_SECRET', 'ENCRYPTION_KEY']),
    admin: check(['ADMIN_EMAIL']),
  };
}

export function getAllMissingEnvVars(): string[] {
  const status = getSubsystemConfigStatus();
  return [
    ...status.mysql.missing,
    ...status.googleOAuth.missing,
    ...status.smtp.missing,
    ...status.telegramMtproto.missing,
    ...status.security.missing,
    ...status.admin.missing,
  ];
}

export function logStartupEnvStatus(): void {
  const missing = getAllMissingEnvVars();
  if (missing.length > 0) {
    console.warn(
      `[TeleRelay] Missing environment variables (${missing.length}): ${missing.join(', ')}. Sensitive subsystems requiring these variables will remain guarded until configured.`
    );
  } else {
    console.info('[TeleRelay] Environment configuration verified.');
  }
}

export function getTelegramApiCredentials(): {
  apiId: number;
  apiHash: string;
  timeoutMs: number;
} {
  const rawId = process.env.TELEGRAM_API_ID?.trim();
  const apiHash = process.env.TELEGRAM_API_HASH?.trim();
  if (!rawId || !apiHash) {
    throw new Error('TELEGRAM_MTPROTO_NOT_CONFIGURED');
  }
  const apiId = Number.parseInt(rawId, 10);
  if (!Number.isInteger(apiId) || apiId <= 0) {
    throw new Error('TELEGRAM_API_ID_INVALID');
  }
  const rawTimeout = Number.parseInt(process.env.TELEGRAM_MTPROTO_TIMEOUT_MS || '10000', 10);
  const timeoutMs = Number.isInteger(rawTimeout) && rawTimeout >= 2000 ? rawTimeout : 10000;
  return { apiId, apiHash, timeoutMs };
}
