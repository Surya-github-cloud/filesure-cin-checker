// Tests for the dependency-free spreadsheet reader (src/sheet.js).
// The .xlsx fixtures are real OOXML workbooks (see tests/fixtures/make-fixtures.mjs).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  readWorkbook,
  extractCodes,
  parseCsv,
  isRoundedNumber,
  classifyCell,
  LIMITS,
  MESSAGES,
  SheetError,
} from '../src/sheet.js';

const dir = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');
const readFixture = (name) => new Uint8Array(readFileSync(join(dir, name)));

// ---------------------------------------------------------------------------
// parseCsv
// ---------------------------------------------------------------------------

test('parseCsv handles quotes, CRLF, BOM and a semicolon delimiter', () => {
  const csv = '\ufeffa;b\r\n"x, y";z\r\n';
  const { rows, delimiter } = parseCsv(csv);
  assert.equal(delimiter, ';');
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], ['a', 'b']);
  assert.deepEqual(rows[1], ['x, y', 'z']);
});

test('parseCsv detects a comma delimiter and handles doubled quotes', () => {
  const { rows } = parseCsv('name,note\n"say ""hi""",ok');
  assert.equal(rows.length, 2); // header + one data row
  assert.deepEqual(rows[0], ['name', 'note']);
  assert.deepEqual(rows[1], ['say "hi"', 'ok']);
});

test('parseCsv throws a friendly error past the row limit', () => {
  const line = 'a,b';
  const rows = Array.from({ length: LIMITS.maxRows + 1 }, () => line).join('\n');
  assert.throws(() => parseCsv(rows), (err) => err instanceof SheetError && err.code === 'too-many-rows');
});

// ---------------------------------------------------------------------------
// readWorkbook: CSV and xlsx
// ---------------------------------------------------------------------------

test('readWorkbook reads a CSV and exposes its rows', async () => {
  const wb = await readWorkbook('codes.csv', readFixture('codes.csv'));
  assert.equal(wb.kind, 'csv');
  assert.equal(wb.sheets.length, 1);
  assert.equal(wb.sheets[0].rows.length, 4); // header + 3 rows
  assert.equal(wb.sheets[0].rows[0][0], 'Company');
  assert.equal(wb.sheets[0].rows[1][1], 'L17110MH1973PLC019786');
});

test('readWorkbook reads a real .xlsx and returns shared strings', async () => {
  const wb = await readWorkbook('sample.xlsx', readFixture('sample.xlsx'));
  assert.equal(wb.kind, 'xlsx');
  assert.equal(wb.sheets.length, 1);
  const rows = wb.sheets[0].rows;
  assert.equal(rows.length, 4);
  assert.equal(rows[0][0], 'Company');
  assert.equal(rows[1][1], 'L17110MH1973PLC019786');
});

test('readWorkbook rejects .xls with the save-as message', async () => {
  await assert.rejects(
    readWorkbook('old.xls', readFixture('old.xls')),
    (err) => err instanceof SheetError && err.code === 'xls' && /older Excel file/.test(err.message),
  );
});

test('readWorkbook rejects a file that is not a zip', async () => {
  await assert.rejects(
    readWorkbook('bad.xlsx', new Uint8Array([1, 2, 3, 4, 5])),
    (err) => err instanceof SheetError && err.code === 'not-excel',
  );
});

// ---------------------------------------------------------------------------
// extractCodes
// ---------------------------------------------------------------------------

test('extractCodes finds the column with the most codes and skips the header', async () => {
  const wb = await readWorkbook('sample.xlsx', readFixture('sample.xlsx'));
  const extracted = extractCodes(wb.sheets);
  assert.ok(extracted, 'expected at least one candidate');
  const cand = extracted.candidates[0];
  assert.equal(cand.sheetName, 'Sheet1');
  assert.equal(cand.columnLetter, 'B');
  assert.equal(cand.skippedHeader, 1);
  assert.deepEqual(cand.codes, ['L17110MH1973PLC019786', 'U62011KA2026PTC123456', 'ZZZ']);
  assert.ok(cand.count >= 3);
});

test('extractCodes picks up a column with a rounded long number and warns', async () => {
  const wb = await readWorkbook('rounded.xlsx', readFixture('rounded.xlsx'));
  const extracted = extractCodes(wb.sheets);
  assert.ok(extracted);
  const cand = extracted.candidates[0];
  assert.equal(cand.count, 1);
  assert.equal(cand.roundedCount, 1);
  assert.deepEqual(cand.roundedSamples, ['1710000000000000000']);
});

test('extractCodes ignores CSV columns without code-shaped values', async () => {
  const wb = await readWorkbook('codes.csv', readFixture('codes.csv'));
  const extracted = extractCodes(wb.sheets);
  assert.ok(extracted);
  const cand = extracted.candidates[0];
  assert.equal(cand.columnLetter, 'B');
  assert.deepEqual(cand.codes, ['L17110MH1973PLC019786', 'U62011KA2026PTC123456', 'ZZZ']);
});

test('extractCodes returns null when no column looks like a code list', () => {
  const extracted = extractCodes([{ name: 'S', rows: [['a', 'b'], ['c', 'd']] }]);
  assert.equal(extracted, null);
});

// ---------------------------------------------------------------------------
// isRoundedNumber / classifyCell
// ---------------------------------------------------------------------------

test('isRoundedNumber flags Excel-scientific and 16+ digit numbers', () => {
  assert.equal(isRoundedNumber('1.71E+20'), true);
  assert.equal(isRoundedNumber('1710000000000000000', true), true);
  assert.equal(isRoundedNumber('123456789012345', true), false);
  assert.equal(isRoundedNumber('17110', true), false);
});

test('classifyCell recognises code-shaped cells', () => {
  assert.equal(classifyCell('L17110MH1973PLC019786'), 'code');
  assert.equal(classifyCell('AAB-9032'), 'code');
  assert.equal(classifyCell('AAB9032'), 'code');
  assert.equal(classifyCell('L17110MH1973PLC01978'), 'near'); // 20 characters: close to a CIN
  assert.equal(classifyCell('ZZZ'), null);
  assert.equal(classifyCell('Reliance Industries Ltd'), null);
});
