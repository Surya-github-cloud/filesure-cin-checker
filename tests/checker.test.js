import test from 'node:test';
import assert from 'node:assert/strict';

import { checkCin, isValidCin, CIN_LENGTH } from '../src/cin.js';
import { checkLlpin, isValidLlpin } from '../src/llpin.js';
import { checkLine, checkList } from '../src/checker.js';
import { ALL_STATE_CODES, STATE_ALIASES, resolveState } from '../src/data/state-codes.js';
import { ALL_COMPANY_TYPE_CODES, resolveCompanyType } from '../src/data/company-types.js';
import { lookupNic, NIC_DIVISIONS } from '../src/data/nic-divisions.js';
import { editDistance, formatRanges, nearest } from '../src/util.js';

const NOW = new Date('2026-12-28T09:00:00Z'); // fixed "today" for deterministic tests
const opts = { now: NOW };

// ---------------------------------------------------------------------------
// Valid CINs
// ---------------------------------------------------------------------------

test('valid listed public company CIN decodes every block', () => {
  const r = checkCin('L17110MH1973PLC019786', opts);
  assert.equal(r.valid, true);
  assert.equal(r.kind, 'cin');
  assert.deepEqual(r.errors, []);
  assert.equal(r.summary, 'Listed public limited company, incorporated in Maharashtra in 1973.');
  const field = Object.fromEntries(r.fields.map((f) => [f.key, f.value]));
  assert.equal(field.entity, 'Company');
  assert.equal(field.listing, 'Listed');
  assert.equal(field.state, 'Maharashtra');
  assert.equal(field.year, '1973');
  assert.equal(field.type, 'Public Limited Company');
  const extra = Object.fromEntries(r.extras.map((f) => [f.key, f.value]));
  assert.equal(extra.industry, 'NIC 17110');
  assert.equal(extra.regNo, '019786');
  // 1973 predates NIC-2008, so no modern division name is forced onto it.
  assert.match(r.extras[0].detail, /predates NIC-2008/);
  assert.equal(r.notes.length, 0);
  assert.equal(r.segments.length, 6);
  assert.deepEqual(r.segments.map((s) => s.value), ['L', '17110', 'MH', '1973', 'PLC', '019786']);
  assert.ok(r.segments.every((s) => s.ok));
  assert.equal(r.suggestion, null);
});

test('valid unlisted private company CIN with current year', () => {
  const r = checkCin('U62011KA2026PTC123456', opts);
  assert.equal(r.valid, true);
  assert.equal(r.summary, 'Unlisted private limited company, incorporated in Karnataka in 2026.');
  assert.match(r.extras[0].detail, /Computer programming/);
});

test('valid listed Infosys CIN', () => {
  const r = checkCin('L85110KA1981PLC013115', opts);
  assert.equal(r.valid, true);
  assert.equal(r.summary, 'Listed public limited company, incorporated in Karnataka in 1981.');
});

test('every state code and alias is accepted inside a CIN', () => {
  for (const code of ALL_STATE_CODES) {
    const r = checkCin(`U62011${code}2020PTC123456`, opts);
    assert.equal(r.valid, true, `${code} should be accepted`);
    assert.equal(r.errors.length, 0);
  }
});

test('legacy state codes are accepted with an explanatory note', () => {
  assert.equal(checkCin('U40102OR2004SGC007553', opts).valid, true);
  assert.match(checkCin('U40102OR2004SGC007553', opts).notes.map((n) => n.text).join(' '), /OR/);

  assert.equal(checkCin('U15490CT2019PTC009505', opts).valid, true);
  assert.match(checkCin('U15490CT2019PTC009505', opts).notes.map((n) => n.text).join(' '), /CT/);

  assert.equal(checkCin('U40101UR2004SGC028675', opts).valid, true);
  assert.equal(checkCin('U40101UT2004SGC028675', opts).valid, true);
  assert.equal(checkCin('U62011TS2016PTC123456', opts).valid, true);

  assert.equal(resolveState('OR').name, 'Odisha');
  assert.equal(resolveState('CT').name, 'Chhattisgarh');
  assert.equal(resolveState('UR').name, 'Uttarakhand');
  assert.equal(resolveState('TS').name, 'Telangana');
  assert.equal(resolveState('MH').name, 'Maharashtra');
  assert.equal(resolveState('ZZ'), null);
  assert.ok(Object.keys(STATE_ALIASES).length >= 5);
});

test('every company type code is accepted inside a CIN', () => {
  for (const code of ALL_COMPANY_TYPE_CODES) {
    const r = checkCin(`U62011KA2020${code}123456`, opts);
    assert.equal(r.valid, true, `${code} should be accepted`);
    assert.equal(r.fields.find((f) => f.key === 'type').value, resolveCompanyType(code).label);
  }
});

test('all 36 current state / UT codes are present', () => {
  for (const code of ['AN', 'AP', 'AR', 'AS', 'BR', 'CG', 'CH', 'DD', 'DL', 'DN', 'GA', 'GJ', 'HR', 'HP', 'JK', 'JH', 'KA', 'KL', 'LA', 'LD', 'MP', 'MH', 'MN', 'ML', 'MZ', 'NL', 'OD', 'PY', 'PB', 'RJ', 'SK', 'TN', 'TG', 'TR', 'UP', 'UK', 'WB']) {
    assert.ok(resolveState(code), `${code} missing`);
  }
});

test('Daman & Diu and Dadra & Nagar Haveli carry a merger note', () => {
  assert.match(resolveState('DD').note, /union territory/);
  assert.match(resolveState('DN').note, /union territory/);
});

// ---------------------------------------------------------------------------
// NIC handling
// ---------------------------------------------------------------------------

test('NIC division lookup names known divisions and rejects non-divisions', () => {
  assert.equal(lookupNic('62011').name, 'Computer programming, consultancy and related activities');
  assert.equal(lookupNic('62011').division, '62');
  assert.equal(lookupNic('62011').section.letter, 'J');
  assert.equal(lookupNic('47110').name, 'Retail trade, except of motor vehicles and motorcycles');
  assert.equal(lookupNic('04110'), null); // division 04 does not exist
  assert.equal(lookupNic('123'), null);
  assert.equal(lookupNic('abcde'), null);
  assert.equal(Object.keys(NIC_DIVISIONS).length, 88);
});

test('unknown NIC division is advisory, not an error, for a modern CIN', () => {
  const r = checkCin('U04110MH2020PTC123456', opts);
  assert.equal(r.valid, true);
  assert.equal(r.errors.length, 0);
  assert.match(r.extras[0].detail, /Not a NIC-2008 division/);
});

test('pre-2009 CINs are not judged by NIC-2008', () => {
  const r = checkCin('U44110MH1995PTC123456', opts);
  assert.equal(r.valid, true);
  assert.match(r.extras[0].detail, /predates NIC-2008/);
  assert.doesNotMatch(r.extras[0].detail, /Division/);
});

// ---------------------------------------------------------------------------
// Invalid CINs: each block explained
// ---------------------------------------------------------------------------

test('wrong length reports how far off it is', () => {
  const short = checkCin('L17110MH1973PLC01978', opts); // 20
  assert.equal(short.valid, false);
  assert.equal(short.errors.length, 1);
  assert.match(short.errors[0].message, /21 characters.*20.*1 short/);

  const long = checkCin('L17110MH1973PLC0197860', opts); // 22
  assert.match(long.errors[0].message, /22.*1 too many/);
});

test('bad listing character', () => {
  const r = checkCin('X17110MH1973PLC019786', opts);
  assert.equal(r.valid, false);
  assert.equal(r.errors[0].part, 'listing');
  assert.match(r.errors[0].message, /first character must be L.*U.*'X'/);
  assert.equal(r.segments[0].ok, false);
});

test('non-digits in the industry code name the exact positions', () => {
  const r = checkCin('L17I10MH1973PLC019786', opts);
  assert.equal(r.valid, false);
  assert.equal(r.errors[0].part, 'industry');
  assert.match(r.errors[0].message, /position 4 is 'I'/);
});

test('unknown state code is reported with a suggestion when one is close', () => {
  const zz = checkCin('L17110ZZ1973PLC019786', opts);
  assert.equal(zz.valid, false);
  assert.equal(zz.errors[0].part, 'state');
  assert.match(zz.errors[0].message, /'ZZ' is not a recognised state/);
  assert.equal(zz.segments[2].ok, false);

  const swapped = checkCin('L17110HM1973PLC019786', opts);
  assert.match(swapped.errors[0].message, /Did you mean MH \(Maharashtra\)/);
  assert.equal(swapped.suggestion, 'L17110MH1973PLC019786');
});

test('non-letters in the state code', () => {
  const r = checkCin('L17110511973PLC019786', opts);
  assert.equal(r.valid, false);
  assert.equal(r.errors[0].part, 'state');
  assert.match(r.errors[0].message, /must be two letters/);
});

test('future year and impossibly old year', () => {
  const future = checkCin('U62011KA2027PTC123456', opts);
  assert.equal(future.valid, false);
  assert.match(future.errors[0].message, /2027 is in the future.*after 2026/);

  const old = checkCin('U62011KA1849PTC123456', opts);
  assert.equal(old.valid, false);
  assert.match(old.errors[0].message, /before 1850/);

  const letters = checkCin('U62011KA20X4PTC123456', opts);
  assert.equal(letters.valid, false);
  assert.match(letters.errors[0].message, /position 11 is 'X'/);
});

test('unknown company type and near-miss suggestion', () => {
  const pvt = checkCin('U62011KA2024PVT123456', opts);
  assert.equal(pvt.valid, false);
  assert.equal(pvt.errors[0].part, 'type');
  assert.match(pvt.errors[0].message, /Did you mean PTC \(Private Limited Company\)/);
  assert.equal(pvt.suggestion, 'U62011KA2024PTC123456');

  const xyz = checkCin('U62011KA2024XYZ123456', opts);
  assert.equal(xyz.valid, false);
  assert.match(xyz.errors[0].message, /'XYZ' is not a recognised company type/);
  assert.equal(xyz.suggestion, null);
});

test('bad registration number', () => {
  const r = checkCin('U62011KA2024PTC12345', opts); // 20 chars
  assert.equal(r.valid, false);
  assert.equal(r.errors[0].part, 'length');

  const letters = checkCin('U62011KA2024PTC12345X', opts);
  assert.equal(letters.valid, false);
  assert.equal(letters.errors[0].part, 'regNo');
  assert.match(letters.errors[0].message, /position 21 is 'X'/);
});

test('several problems are all reported on one 21-character line', () => {
  const r = checkCin('L17110ZZ2040XYZ019786', opts);
  assert.equal(r.valid, false);
  assert.deepEqual(r.errors.map((e) => e.part), ['state', 'year', 'type']);
  assert.equal(r.suggestion, null);
});

test('repairable digit skips produce a suggestion that itself validates', () => {
  const r = checkCin('L1711OMH1973PLC019786', opts); // letter O in industry
  assert.equal(r.valid, false);
  assert.equal(r.suggestion, 'L17110MH1973PLC019786');
  assert.equal(isValidCin(r.suggestion, opts), true);
});

test('dated "now" is respected', () => {
  const r = checkCin('U62011KA2027PTC123456', { now: new Date('2027-01-15T00:00:00Z') });
  assert.equal(r.valid, true);
});

// ---------------------------------------------------------------------------
// LLPIN
// ---------------------------------------------------------------------------

test('valid LLPIN decodes honestly: no state, year or listing', () => {
  const r = checkLlpin('AAB-9032');
  assert.equal(r.valid, true);
  assert.equal(r.kind, 'llpin');
  assert.equal(r.segments.length, 2);
  const field = Object.fromEntries(r.fields.map((f) => [f.key, f.value]));
  assert.equal(field.entity, 'LLP');
  assert.equal(field.listing, 'Not applicable');
  assert.equal(field.state, 'Not in the code');
  assert.equal(field.year, 'Not in the code');
  assert.equal(field.type, 'Limited Liability Partnership');
  assert.match(r.summary, /Valid LLPIN format/);
  assert.match(r.summary, /not listed/);
});

test('LLPIN accepts unicode dashes and reports a missing hyphen', () => {
  assert.equal(checkLlpin('AAB\u20139032').valid, true);
  const r = checkLlpin('AAB9032');
  assert.equal(r.valid, false);
  assert.equal(r.errors[0].part, 'hyphen');
  assert.match(r.errors[0].message, /write AAB-9032/);
  assert.equal(r.suggestion, 'AAB-9032');
});

test('LLPIN problems are specific', () => {
  const cases = [
    ['AA-9032', /three letters.*'AA'/],
    ['AABB-9032', /three letters.*'AABB'/],
    ['AB1-9032', /three letters/],
    ['AAB-903', /exactly four digits.*'903'/],
    ['AAB-90321', /exactly four digits.*'90321'/],
    ['AAB-90A2', /four digits.*letters/],
    ['AAB--9032', /exactly one hyphen/],
    ['AAB-9032-1', /exactly one hyphen/],
  ];
  for (const [input, pattern] of cases) {
    const r = checkLlpin(input);
    assert.equal(r.valid, false, input);
    assert.ok(r.errors.some((e) => pattern.test(e.message)), `${input}: ${JSON.stringify(r.errors)}`);
  }
});

test('LLPIN typo repairs are suggested only when the result is valid', () => {
  const r = checkLlpin('AAB-9O32');
  assert.equal(r.valid, false);
  assert.equal(r.suggestion, 'AAB-9032');

  assert.equal(checkLlpin('AAB-9O32').valid, false);
  assert.equal(isValidLlpin('AAB-9032'), true);
  assert.equal(checkLlpin('AB-9032').suggestion, null);
});

// ---------------------------------------------------------------------------
// Whole-list behaviour (checker.js)
// ---------------------------------------------------------------------------

test('blank lines are skipped but line numbers match the original paste', () => {
  const { entries, summary } = checkList('L17110MH1973PLC019786\n\n\nAAB-9032\n', opts);
  assert.equal(entries.length, 2);
  assert.equal(entries[0].line, 1);
  assert.equal(entries[1].line, 4);
  assert.equal(summary.total, 2);
  assert.equal(summary.valid, 2);
  assert.equal(summary.validCompanies, 1);
  assert.equal(summary.validLlps, 1);
});

test('CRLF and lone CR line endings work', () => {
  const { entries } = checkList('AAB-9032\r\nL17110MH1973PLC019786\rAAB-9032', opts);
  assert.equal(entries.length, 3);
});

test('lowercase, spaces and punctuation are tidied with a note', () => {
  const lower = checkLine('l17110mh1973plc019786', 1, opts);
  assert.equal(lower.status, 'valid');
  assert.ok(lower.notes.some((n) => /Lowercase letters/.test(n.text)));

  const spaced = checkLine('L17110 MH 1973 PLC 019786', 1, opts);
  assert.equal(spaced.status, 'valid');
  assert.ok(spaced.notes.some((n) => /Spaces were ignored/.test(n.text)));

  const hyphenated = checkLine('L17110-MH-1973-PLC-019786', 1, opts);
  assert.equal(hyphenated.status, 'valid');
  assert.ok(hyphenated.notes.some((n) => /Formatting ignored: hyphen/.test(n.text)));
});

test('a valid LLPIN with a hyphen is not told its hyphen was ignored', () => {
  const e = checkLine('AAB-9032', 1, opts);
  assert.equal(e.status, 'valid');
  assert.equal(e.notes.length, 0);
});

test('lowercase and spaced LLPINs are normalised', () => {
  const e = checkLine('aab - 9032', 1, opts);
  assert.equal(e.status, 'valid');
  assert.equal(e.code, 'AAB-9032');
  assert.ok(e.notes.some((n) => /Lowercase/.test(n.text)));
  assert.ok(e.notes.some((n) => /Spaces/.test(n.text)));
});

test('invisible characters from copy-paste do not break a code', () => {
  const e = checkLine('\uFEFFL17110MH\u200B1973PLC019786', 1, opts);
  assert.equal(e.status, 'valid');
});

test('wrapped parentheses and full stops around an ID are tolerated', () => {
  assert.equal(checkLine('(AAB-9032)', 1, opts).status, 'valid');
  assert.equal(checkLine('AAB-9032.', 1, opts).status, 'valid');
  assert.equal(checkLine('(L17110MH1973PLC019786)', 1, opts).status, 'valid');
});

test('duplicates are flagged against the first occurrence', () => {
  const { entries, summary } = checkList(
    'L17110MH1973PLC019786\nl17110mh1973plc019786\nAAB-9032\nAAB-9032',
    opts,
  );
  assert.equal(entries.length, 4);
  assert.equal(entries[0].duplicateOf, undefined);
  assert.equal(entries[1].duplicateOf, 1);
  assert.equal(entries[3].duplicateOf, 3);
  assert.match(entries[1].notes[0].text, /Same as line 1/);
  assert.equal(summary.duplicates, 2);
  assert.equal(summary.valid, 4);
});

test('a line with a label or serial number around the ID still finds the ID', () => {
  const numbered = checkLine('1. L17110MH1973PLC019786 Reliance Industries Ltd', 1, opts);
  assert.equal(numbered.status, 'valid');
  assert.equal(numbered.code, 'L17110MH1973PLC019786');
  assert.match(numbered.notes[0].text, /Read L17110MH1973PLC019786 from the line; the rest of the line was ignored/);

  const suffixed = checkLine('L17110MH1973PLC019786, Reliance Industries Ltd', 1, opts);
  assert.equal(suffixed.status, 'valid');

  const llp = checkLine('- AAB-9032 (Sharma & Co LLP)', 1, opts);
  assert.equal(llp.status, 'valid');
  assert.equal(llp.code, 'AAB-9032');
});

test('two IDs on one line are reported instead of silently picking one', () => {
  const e = checkLine('L17110MH1973PLC019786, U62011KA2026PTC123456', 1, opts);
  assert.equal(e.status, 'other');
  assert.equal(e.otherType, 'multiple');
  assert.equal(e.errors[0].title, 'More than one ID on one line');
  assert.match(e.errors[0].message, /on the same line/);
});

test('other identifiers are named for what they are', () => {
  const pan = checkLine('ABCDE1234F', 1, opts);
  assert.equal(pan.status, 'other');
  assert.equal(pan.otherType, 'pan');
  assert.match(pan.errors[0].message, /PAN/);

  const gstin = checkLine('27AAPFU0939F1ZV', 1, opts);
  assert.equal(gstin.otherType, 'gstin');

  const din = checkLine('01234567', 1, opts);
  assert.equal(din.otherType, 'din');

  const words = checkLine('Reliance Industries Ltd', 1, opts);
  assert.equal(words.otherType, 'unknown');
  assert.match(words.errors[0].message, /A CIN has 21 characters/);
});

test('wrong-length CIN-like and LLPIN-like lines get targeted feedback', () => {
  const shortCin = checkLine('U72900DL2021OPC12345', 1, opts); // 20 chars
  assert.equal(shortCin.status, 'invalid');
  assert.equal(shortCin.kind, 'cin');
  assert.match(shortCin.errors[0].message, /21 characters.*20.*1 short/);

  const shortLlp = checkLine('AA-1234', 1, opts);
  assert.equal(shortLlp.kind, 'llpin');
  assert.equal(shortLlp.status, 'invalid');
  assert.match(shortLlp.errors[0].message, /three letters/);
});

test('summary counts add up', () => {
  const { entries, summary } = checkList(
    [
      'L17110MH1973PLC019786',
      'U62011KA2024PVT123456',
      'AAB-9032',
      'ABCDE1234F',
      'Reliance Industries Ltd',
      'L17110ZZ1973PLC019786',
    ].join('\n'),
    opts,
  );
  assert.equal(entries.length, 6);
  assert.equal(summary.total, 6);
  assert.equal(summary.valid, 2);
  assert.equal(summary.invalid, 2);
  assert.equal(summary.other, 2);
  assert.equal(summary.valid + summary.invalid + summary.other, summary.total);
  assert.equal(summary.validCompanies, 1);
  assert.equal(summary.validLlps, 1);
});

test('empty and whitespace-only input give an empty list', () => {
  assert.deepEqual(checkList('', opts).entries, []);
  assert.deepEqual(checkList('  \n\n \t \n', opts).entries, []);
  assert.equal(checkList('', opts).summary.total, 0);
});

test('a very large paste is checked quickly and completely', () => {
  const lines = [];
  for (let i = 0; i < 10000; i += 1) {
    const serial = String(i % 1000000).padStart(6, '0');
    if (i % 5 === 0) lines.push(`L${String(10000 + (i % 80000)).padStart(5, '0')}MH${1990 + (i % 35)}PLC${serial}`);
    else if (i % 5 === 1) lines.push(`U62011KA${2000 + (i % 25)}PTC${serial}`);
    else if (i % 5 === 2) lines.push(`${String.fromCharCode(65 + (i % 26))}AB-${String(i % 10000).padStart(4, '0')}`);
    else if (i % 5 === 3) lines.push(`L17110ZZ1973PLC${serial}`);
    else lines.push(`not a code ${i}`);
  }
  const started = performance.now();
  const { entries, summary } = checkList(lines.join('\n'), opts);
  const elapsed = performance.now() - started;
  assert.equal(entries.length, 10000);
  assert.equal(summary.total, 10000);
  assert.ok(summary.valid >= 3500, `expected many valid entries, got ${summary.valid}`);
  assert.ok(elapsed < 1500, `10,000 lines took ${Math.round(elapsed)} ms`);
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

test('edit distance counts a swapped pair as one step', () => {
  assert.equal(editDistance('MH', 'HM'), 1);
  assert.equal(editDistance('PTC', 'PVT'), 2);
  assert.equal(editDistance('ABC', 'ABC'), 0);
  assert.equal(editDistance('', 'AB'), 2);
});

test('nearest prefers a swap, then the candidate keeping more letters in place', () => {
  assert.deepEqual(nearest('HM', ALL_STATE_CODES, 1), ['MH']);
  assert.deepEqual(nearest('PT', ['PTC', 'PLC', 'XYZ'], 1), ['PTC']);
  assert.deepEqual(nearest('QQ', ['AA', 'BB'], 1), []);
});

test('a 21-letter company name is not mistaken for a CIN', () => {
  const e = checkLine('Reliance Industries Ltd', 1, opts);
  assert.equal(e.kind, 'other');
  assert.equal(e.otherType, 'unknown');

  const withYear = checkLine('Reliance Industries Ltd 2024', 1, opts);
  assert.equal(withYear.kind, 'other');

  // A spaced-out CIN is still checked.
  const spaced = checkLine('L17110 MH 1973 PLC 019786', 1, opts);
  assert.equal(spaced.status, 'valid');

  const spacedBad = checkLine('X17110 MH 1973 PLC 019786', 1, opts);
  assert.equal(spacedBad.kind, 'cin');
  assert.equal(spacedBad.status, 'invalid');
});

test('formatRanges compresses line numbers', () => {
  assert.equal(formatRanges([1, 2, 3, 7, 9, 10]), '1-3, 7, 9-10');
  assert.equal(formatRanges([]), '');
  assert.equal(formatRanges([4]), '4');
});

test('CIN length constant is 21', () => {
  assert.equal(CIN_LENGTH, 21);
});
