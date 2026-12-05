import test from 'node:test';
import assert from 'node:assert/strict';
import type { NextRequest } from 'next/server';
import {
  checkRateLimit,
  emailLoginSchema,
  emailRegisterSchema,
  normalizeTelegramTarget,
  phoneSchema,
  resetRateLimitsForTests,
  sanitizeCsvFilename,
  sanitizePublicError,
  verifySameOrigin,
} from './security';
import { isMatchingAdminEmail } from '../services/admin-auth.service';

function mockRequest(method: string, headers: Record<string, string>): NextRequest {
  return {
    method,
    headers: new Headers(headers),
  } as unknown as NextRequest;
}

test('normalizeTelegramTarget accepts official Telegram targets and blocks SSRF/XSS URLs', () => {
  assert.equal(normalizeTelegramTarget('@my_channel'), 'my_channel');
  assert.equal(normalizeTelegramTarget('https://t.me/my_channel/123'), 'my_channel');
  assert.equal(normalizeTelegramTarget('https://t.me/+AbCdEfGh1234'), 'https://t.me/+AbCdEfGh1234');
  assert.equal(normalizeTelegramTarget('-1001234567890'), '-1001234567890');

  assert.throws(() => normalizeTelegramTarget('http://127.0.0.1:8080/admin'));
  assert.throws(() => normalizeTelegramTarget('http://169.254.169.254/latest/meta-data'));
  assert.throws(() => normalizeTelegramTarget('https://evil.com/t.me/channel'));
  assert.throws(() => normalizeTelegramTarget('javascript:alert(1)'));
});

test('verifySameOrigin enforces CSRF protection on state-changing requests', () => {
  const valid = mockRequest('POST', {
    host: 'app.example.com',
    origin: 'https://app.example.com',
  });
  assert.equal(verifySameOrigin(valid), true);

  const crossSite = mockRequest('POST', {
    host: 'app.example.com',
    origin: 'https://attacker.com',
  });
  assert.equal(verifySameOrigin(crossSite), false);

  const missingOriginNoHeader = mockRequest('DELETE', {
    host: 'app.example.com',
  });
  assert.equal(verifySameOrigin(missingOriginNoHeader), false);
});

test('Rate limiter enforces window limits cleanly', () => {
  resetRateLimitsForTests();
  assert.equal(checkRateLimit('test-ip', 2, 60000).allowed, true);
  assert.equal(checkRateLimit('test-ip', 2, 60000).allowed, true);
  const blocked = checkRateLimit('test-ip', 2, 60000);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds >= 1);
});

test('Input validation, path traversal sanitization, and error sanitization', () => {
  assert.equal(phoneSchema.safeParse('+201012345678').success, true);
  assert.equal(phoneSchema.safeParse('01012345678').success, false);

  assert.equal(sanitizeCsvFilename('../../etc/passwd'), 'passwd.csv');
  assert.equal(sanitizeCsvFilename('members list.csv'), 'members_list.csv');

  const sanitized = sanitizePublicError(
    new Error('ER_ACCESS_DENIED_ERROR: SELECT * FROM users WHERE ENCRYPTION_KEY=123')
  );
  assert.ok(!sanitized.includes('SELECT'));
  assert.ok(!sanitized.includes('ENCRYPTION_KEY'));
});

test('Admin email matching strictly validates against ADMIN_EMAIL', () => {
  process.env.ADMIN_EMAIL = 'admin@telerelay.example';
  assert.equal(isMatchingAdminEmail('admin@telerelay.example'), true);
  assert.equal(isMatchingAdminEmail('ADMIN@telerelay.example'), true);
  assert.equal(isMatchingAdminEmail('attacker@telerelay.example'), false);
  delete process.env.ADMIN_EMAIL;
  assert.equal(isMatchingAdminEmail('admin@telerelay.example'), false);
});

test('Email registration and login schemas validate credentials strictly', () => {
  const validReg = emailRegisterSchema.safeParse({
    email: 'User@Example.COM ',
    password: 'MyPassword123',
    name: 'Omar',
  });
  assert.equal(validReg.success, true);
  if (validReg.success) {
    assert.equal(validReg.data.email, 'user@example.com');
  }

  assert.equal(
    emailRegisterSchema.safeParse({ email: 'user@example.com', password: 'short1' }).success,
    false
  );
  assert.equal(
    emailRegisterSchema.safeParse({ email: 'user@example.com', password: 'onlyletters' }).success,
    false
  );
  assert.equal(
    emailRegisterSchema.safeParse({ email: 'not-an-email', password: 'ValidPass1' }).success,
    false
  );
  assert.equal(
    emailLoginSchema.safeParse({ email: 'user@example.com', password: 'x' }).success,
    true
  );
});
