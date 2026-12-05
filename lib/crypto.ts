import crypto from 'node:crypto';

export class EncryptionConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EncryptionConfigError';
  }
}

const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;
const KEY_BYTES = 32;
const CURRENT_ENVELOPE_PREFIX = 'v1';

/**
 * Decodes a 32-byte key from either 64-char hex or base64 encoding.
 * Never falls back to a hardcoded constant.
 */
export function decodeKeyMaterial(rawKey: string | undefined): Buffer {
  if (!rawKey || !rawKey.trim()) {
    throw new EncryptionConfigError('ENCRYPTION_KEY is missing from environment.');
  }
  const trimmed = rawKey.trim();

  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    return Buffer.from(trimmed, 'hex');
  }

  // Try strict base64 decoding
  const b64Buf = Buffer.from(trimmed, 'base64');
  if (b64Buf.length === KEY_BYTES && b64Buf.toString('base64').replace(/=+$/, '') === trimmed.replace(/=+$/, '')) {
    return b64Buf;
  }

  throw new EncryptionConfigError(
    'ENCRYPTION_KEY must be exactly 32 random bytes encoded as 64 hex chars or base64.'
  );
}

function getActiveKeyVersion(): string {
  const ver = process.env.ENCRYPTION_KEY_VERSION?.trim();
  return ver && /^[a-zA-Z0-9_-]{1,16}$/.test(ver) ? ver : 'k1';
}

function resolveKeyForVersion(version: string): Buffer {
  const activeVersion = getActiveKeyVersion();
  if (version === activeVersion) {
    return decodeKeyMaterial(process.env.ENCRYPTION_KEY);
  }
  // Support key rotation via ENCRYPTION_KEY_PREVIOUS (optional)
  if (process.env.ENCRYPTION_KEY_PREVIOUS?.trim()) {
    return decodeKeyMaterial(process.env.ENCRYPTION_KEY_PREVIOUS);
  }
  throw new EncryptionConfigError(`No decryption key configured for key version "${version}".`);
}

export function encryptSensitiveText(plaintext: string): {
  ciphertext: string;
  keyVersion: string;
} {
  if (typeof plaintext !== 'string' || plaintext.length === 0) {
    throw new Error('Cannot encrypt empty sensitive payload.');
  }

  const keyVersion = getActiveKeyVersion();
  const key = decodeKeyMaterial(process.env.ENCRYPTION_KEY);
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  // Bind envelope metadata as AAD so version tampering is detected
  cipher.setAAD(Buffer.from(`${CURRENT_ENVELOPE_PREFIX}:${keyVersion}`, 'utf8'));

  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  const envelope = [
    CURRENT_ENVELOPE_PREFIX,
    keyVersion,
    iv.toString('base64'),
    authTag.toString('base64'),
    encrypted.toString('base64'),
  ].join(':');

  return { ciphertext: envelope, keyVersion };
}

export function decryptSensitiveText(envelope: string): string {
  if (typeof envelope !== 'string') {
    throw new Error('Invalid encrypted payload.');
  }
  const parts = envelope.split(':');
  if (parts.length !== 5 || parts[0] !== CURRENT_ENVELOPE_PREFIX) {
    throw new Error('Unsupported encrypted payload format.');
  }

  const [, keyVersion, ivB64, tagB64, dataB64] = parts;
  const key = resolveKeyForVersion(keyVersion);
  const iv = Buffer.from(ivB64, 'base64');
  const authTag = Buffer.from(tagB64, 'base64');
  const data = Buffer.from(dataB64, 'base64');

  if (iv.length !== IV_BYTES || authTag.length !== 16) {
    throw new Error('Corrupted encryption envelope metadata.');
  }

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAAD(Buffer.from(`${CURRENT_ENVELOPE_PREFIX}:${keyVersion}`, 'utf8'));
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
  return decrypted.toString('utf8');
}

export function generateSecureToken(byteLength = 32): string {
  return crypto.randomBytes(byteLength).toString('hex');
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex');
}

export function timingSafeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export function maskPhoneNumber(phone: string): string {
  const cleaned = phone.replace(/\s+/g, '');
  if (cleaned.length <= 6) {
    return '***' + cleaned.slice(-2);
  }
  const prefix = cleaned.slice(0, 4);
  const suffix = cleaned.slice(-3);
  const stars = '*'.repeat(Math.max(3, cleaned.length - 7));
  return `${prefix}${stars}${suffix}`;
}

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;

function scryptAsync(password: string, salt: string, n: number, r: number, p: number, keylen: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, keylen, { N: n, r, p }, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    throw new Error('INVALID_PASSWORD_LENGTH');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await scryptAsync(password, salt, SCRYPT_N, SCRYPT_R, SCRYPT_P, SCRYPT_KEYLEN);
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt}$${derived.toString('hex')}`;
}

export async function verifyPassword(password: string, storedHash: string | null | undefined): Promise<boolean> {
  if (!storedHash || typeof password !== 'string' || password.length === 0 || password.length > 128) {
    return false;
  }
  const parts = storedHash.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') {
    return false;
  }
  const n = Number.parseInt(parts[1], 10);
  const r = Number.parseInt(parts[2], 10);
  const p = Number.parseInt(parts[3], 10);
  const salt = parts[4];
  const expectedHex = parts[5];
  if (!Number.isInteger(n) || !Number.isInteger(r) || !Number.isInteger(p) || !salt || !/^[0-9a-f]+$/i.test(expectedHex)) {
    return false;
  }
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const derived = await scryptAsync(password, salt, n, r, p, expectedBuf.length);
  if (derived.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(derived, expectedBuf);
}

