import { parse } from 'csv-parse/sync';
import { stringify } from 'csv-stringify/sync';

export const MAX_CSV_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_CSV_ROWS = 100000;

export class CsvValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CsvValidationError';
  }
}

export interface ParsedCsvIdsResult {
  ids: string[];
  totalRows: number;
  duplicateCount: number;
}

const TELEGRAM_ID_REGEX = /^[1-9][0-9]{0,14}$/;

export function isValidTelegramNumericId(value: string): boolean {
  return TELEGRAM_ID_REGEX.test(value);
}

/**
 * Strictly parses a CSV file containing ONLY the single column `Id`.
 * Rejects extra columns, non-numeric IDs, formula injection, binary data, and empty files.
 */
export function parseAndValidateIdCsv(
  rawInput: Buffer | string,
  maxBytes = MAX_CSV_BYTES
): ParsedCsvIdsResult {
  const buf = typeof rawInput === 'string' ? Buffer.from(rawInput, 'utf8') : rawInput;

  if (buf.length === 0) {
    throw new CsvValidationError('الملف فارغ.');
  }
  if (buf.length > maxBytes) {
    throw new CsvValidationError('حجم ملف CSV يتجاوز الحد الأقصى المسموح (5 ميجابايت).');
  }
  if (buf.includes(0)) {
    throw new CsvValidationError('محتوى الملف غير صالح (يحتوي على بايتات ثنائية).');
  }

  let text = buf.toString('utf8');
  // Strip UTF-8 BOM if present
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
  }

  let records: string[][];
  try {
    records = parse(text, {
      columns: false,
      skip_empty_lines: true,
      trim: true,
      relax_column_count: false,
    }) as string[][];
  } catch {
    throw new CsvValidationError('صيغة ملف CSV غير صالحة أو الأعمدة غير متطابقة.');
  }

  if (records.length === 0) {
    throw new CsvValidationError('ملف CSV لا يحتوي على صفوف.');
  }

  const headerRow = records[0];
  if (headerRow.length !== 1 || headerRow[0] !== 'Id') {
    throw new CsvValidationError('يجب أن يحتوي ملف CSV على عمود واحد فقط بعنوان "Id".');
  }

  const dataRows = records.slice(1);
  if (dataRows.length === 0) {
    throw new CsvValidationError('ملف CSV لا يحتوي على أي معرفات مستخدمين.');
  }
  if (dataRows.length > MAX_CSV_ROWS) {
    throw new CsvValidationError(`عدد الصفوف يتجاوز الحد الأقصى (${MAX_CSV_ROWS}).`);
  }

  const seen = new Set<string>();
  const uniqueIds: string[] = [];
  let duplicateCount = 0;

  for (let i = 0; i < dataRows.length; i++) {
    const row = dataRows[i];
    if (row.length !== 1) {
      throw new CsvValidationError(`الصف رقم ${i + 2} يحتوي على أكثر من عمود.`);
    }
    const cell = row[0];
    if (!isValidTelegramNumericId(cell)) {
      throw new CsvValidationError(
        `الصف رقم ${i + 2} يحتوي على معرف غير صالح. يُسمح بالأرقام الموجبة فقط.`
      );
    }
    if (seen.has(cell)) {
      duplicateCount++;
    } else {
      seen.add(cell);
      uniqueIds.push(cell);
    }
  }

  return {
    ids: uniqueIds,
    totalRows: dataRows.length,
    duplicateCount,
  };
}

/**
 * Generates a strict single-column CSV (`Id` only).
 * Never emits username, name, phone, access_hash, or channel metadata.
 */
export function generateSingleColumnIdCsv(ids: Array<string | number | bigint>): string {
  const seen = new Set<string>();
  const rows: Array<[string]> = [];

  for (const raw of ids) {
    const str = String(raw).trim();
    if (isValidTelegramNumericId(str) && !seen.has(str)) {
      seen.add(str);
      rows.push([str]);
    }
  }

  return stringify(rows, {
    header: true,
    columns: ['Id'],
  });
}
