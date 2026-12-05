import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  decryptSensitiveText,
  encryptSensitiveText,
  generateSecureToken,
  hashPassword,
  hashToken,
  maskPhoneNumber,
  timingSafeEqualStrings,
  verifyPassword,
} from './crypto';

const TEST_KEY_HEX = crypto.randomBytes(32).toString('hex');
const ALT_KEY_HEX = crypto.randomBytes(32).toString('hex');

test('AES-256-GCM encrypts and decrypts with unique random IV per operation', () => {
  process.env.ENCRYPTION_KEY = TEST_KEY_HEX;
  process.env.ENCRYPTION_KEY_VERSION = 'k1';

  const secretSession = '1BVtsOHwBu...sensitive-mtproto-session-string';
  const enc1 = encryptSensitiveText(secretSession);
  const enc2 = encryptSensitiveText(secretSession);

  assert.notEqual(enc1.ciphertext, enc2.ciphertext);
  assert.ok(!enc1.ciphertext.includes(secretSession));
  assert.equal(decryptSensitiveText(enc1.ciphertext), secretSession);
  assert.equal(decryptSensitiveText(enc2.ciphertext), secretSession);
});

test('AES-256-GCM rejects tampered ciphertext or auth tag', () => {
  process.env.ENCRYPTION_KEY = TEST_KEY_HEX;
  process.env.ENCRYPTION_KEY_VERSION = 'k1';

  const { ciphertext } = encryptSensitiveText('mtproto-auth-key-material');
  const parts = ciphertext.split(':');
  // Tamper with encrypted payload
  const buf = Buffer.from(parts[4], 'base64');
  buf[0] = buf[0] ^ 0xff;
  parts[4] = buf.toString('base64');

  assert.throws(() => decryptSensitiveText(parts.join(':')));
});

test('AES-256-GCM fails safely when ENCRYPTION_KEY is missing or wrong', () => {
  process.env.ENCRYPTION_KEY = TEST_KEY_HEX;
  const { ciphertext } = encryptSensitiveText('session-payload');

  process.env.ENCRYPTION_KEY = ALT_KEY_HEX;
  assert.throws(() => decryptSensitiveText(ciphertext));

  delete process.env.ENCRYPTION_KEY;
  assert.throws(() => encryptSensitiveText('session-payload'));
});

test('Supports key rotation via ENCRYPTION_KEY_PREVIOUS', () => {
  process.env.ENCRYPTION_KEY = TEST_KEY_HEX;
  process.env.ENCRYPTION_KEY_VERSION = 'k1';
  const oldEncrypted = encryptSensitiveText('legacy-session');

  process.env.ENCRYPTION_KEY = ALT_KEY_HEX;
  process.env.ENCRYPTION_KEY_VERSION = 'k2';
  process.env.ENCRYPTION_KEY_PREVIOUS = TEST_KEY_HEX;

  assert.equal(decryptSensitiveText(oldEncrypted.ciphertext), 'legacy-session');

  delete process.env.ENCRYPTION_KEY_PREVIOUS;
  delete process.env.ENCRYPTION_KEY_VERSION;
  delete process.env.ENCRYPTION_KEY;
});

test('Token hashing and timing-safe equality work accurately', () => {
  const tok = generateSecureToken(32);
  assert.equal(tok.length, 64);
  const h1 = hashToken(tok);
  const h2 = hashToken(tok);
  assert.equal(h1, h2);
  assert.equal(timingSafeEqualStrings(h1, h2), true);
  assert.equal(timingSafeEqualStrings(h1, hashToken(tok + 'x')), false);
});

test('Phone masking hides middle digits while preserving prefix and suffix', () => {
  assert.equal(maskPhoneNumber('+201012345678'), '+201******678');
});

test('scrypt password hashing creates unique salts and verifies accurately', async () => {
  const h1 = await hashPassword('StrongPass123');
  const h2 = await hashPassword('StrongPass123');

  assert.notEqual(h1, h2);
  assert.ok(h1.startsWith('scrypt$'));
  assert.equal(await verifyPassword('StrongPass123', h1), true);
  assert.equal(await verifyPassword('WrongPass123', h1), false);
  assert.equal(await verifyPassword('StrongPass123', 'invalid-format'), false);
  assert.equal(await verifyPassword('StrongPass123', null), false);
});
