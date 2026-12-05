import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CsvValidationError,
  generateSingleColumnIdCsv,
  parseAndValidateIdCsv,
} from './csv';

test('Parses valid single-column Id CSV and deduplicates IDs preserving order', () => {
  const csv = 'Id\n123456789\n987654321\n123456789\n112233445\n';
  const parsed = parseAndValidateIdCsv(csv);

  assert.deepEqual(parsed.ids, ['123456789', '987654321', '112233445']);
  assert.equal(parsed.totalRows, 4);
  assert.equal(parsed.duplicateCount, 1);
});

test('Rejects CSV with extra columns or wrong header', () => {
  assert.throws(
    () => parseAndValidateIdCsv('Id,Username\n123456789,alice\n'),
    CsvValidationError
  );
  assert.throws(
    () => parseAndValidateIdCsv('UserId\n123456789\n'),
    CsvValidationError
  );
});

test('Rejects formula injection, non-numeric IDs, and binary payloads', () => {
  assert.throws(() => parseAndValidateIdCsv('Id\n=CMD|calc\n'), CsvValidationError);
  assert.throws(() => parseAndValidateIdCsv('Id\n-10012345\n'), CsvValidationError);
  assert.throws(() => parseAndValidateIdCsv('Id\nabc123\n'), CsvValidationError);
  assert.throws(
    () => parseAndValidateIdCsv(Buffer.from([0x49, 0x64, 0x0a, 0x00, 0x31])),
    CsvValidationError
  );
});

test('Generates strictly single-column Id CSV without extra fields', () => {
  const out = generateSingleColumnIdCsv(['123456789', '987654321', '123456789', 'invalid']);
  assert.equal(out.trim(), 'Id\n123456789\n987654321');
});
