// Turns pasted text into checked entries.
//
// Pipeline for every line:
//   raw line -> clean -> detect CIN / LLPIN / other -> normalise -> check -> explanation
//
// Nothing here touches the DOM, so the whole flow is unit-tested with Node.

import { checkCin } from './cin.js';
import { checkLlpin } from './llpin.js';

const PAN_PATTERN = /^[A-Z]{5}\d{4}[A-Z]$/;
const GSTIN_PATTERN = /^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]{3}$/;
const DIN_PATTERN = /^\d{8}$/;

// Zero-width characters that travel with copy-paste from PDFs and web pages.
const INVISIBLE = /[\u200b-\u200d\u2060\ufeff]/g;
const DASHES = /[\u2010-\u2015\u2212]/g;

const CHAR_NAMES = {
  '-': 'hyphen',
  _: 'underscore',
  '.': 'dot',
  '/': 'slash',
  ',': 'comma',
  ':': 'colon',
  ';': 'semicolon',
  '(': 'round bracket',
  ')': 'round bracket',
  '[': 'square bracket',
  ']': 'square bracket',
};

/**
 * Check a whole pasted list.
 * @param {string} text
 * @param {{ now?: Date }} [options]
 */
export function checkList(text, options = {}) {
  const lines = String(text ?? '').split(/\r\n|\n|\r/);
  const entries = [];
  const seen = new Map();
  let lineNumber = 0;

  for (const rawLine of lines) {
    lineNumber += 1;
    const raw = rawLine.trim();
    if (!raw) continue;

    const entry = checkLine(raw, lineNumber, options);
    if (entry.dedupeKey) {
      if (seen.has(entry.dedupeKey)) {
        entry.duplicateOf = seen.get(entry.dedupeKey);
        entry.notes.unshift({ part: 'duplicate', text: `Same as line ${entry.duplicateOf}.` });
      } else {
        seen.set(entry.dedupeKey, lineNumber);
      }
    }
    entries.push(entry);
  }

  return { entries, summary: summarise(entries) };
}

/**
 * Check one non-empty line.
 * @param {string} rawInput
 * @param {number} lineNumber 1-based line number in the original text
 * @param {{ now?: Date }} [options]
 */
export function checkLine(rawInput, lineNumber = 1, options = {}) {
  const raw = String(rawInput).replace(INVISIBLE, '').trim();
  const upper = raw.toUpperCase();
  const spaced = upper.replace(/\s+/g, '').replace(DASHES, '-');
  const alnum = spaced.replace(/[^A-Z0-9]/g, '');
  // Leading/trailing punctuation is dropped for classification, so "(AAB-9032)"
  // and "L17110MH1973PLC019786." are still recognised.
  const core = spaced.replace(/^[^A-Z0-9]+/, '').replace(/[^A-Z0-9]+$/, '');
  const coreStart = spaced.indexOf(core);
  const coreEnd = coreStart + core.length;

  // Notes about how the line was tidied before checking.
  const tidyNotes = (keepHyphen) => {
    const notes = [];
    if (raw !== upper) notes.push({ part: 'format', text: 'Lowercase letters were read as capitals.' });
    if (/\s/.test(raw)) notes.push({ part: 'format', text: 'Spaces were ignored.' });
    const ignored = [];
    for (let i = 0; i < spaced.length; i += 1) {
      const ch = spaced[i];
      if (/[A-Z0-9]/.test(ch)) continue;
      // The hyphen between the two halves of an LLPIN is part of the code.
      if (keepHyphen && ch === '-' && i >= coreStart && i < coreEnd) continue;
      ignored.push(ch);
    }
    const chars = [...new Set(ignored)];
    if (chars.length) {
      const names = [...new Set(chars.map((c) => CHAR_NAMES[c] || `'${c}'`))];
      notes.push({ part: 'format', text: `Formatting ignored: ${names.join(', ')}.` });
    }
    return notes;
  };

  const pack = (checked, keepHyphen) => ({
    line: lineNumber,
    raw,
    ...checked,
    status: checked.kind === 'other' ? 'other' : checked.valid ? 'valid' : 'invalid',
    notes: [...tidyNotes(keepHyphen), ...checked.notes],
    dedupeKey: `${checked.kind}:${checked.code || spaced || upper}`,
  });

  const cinFrom = (value) => pack(checkCin(value, options), false);
  const llpinFrom = (value) => pack(checkLlpin(value), true);

  // Split on whitespace and list punctuation. A single clean token is the
  // common case; a line with separators may hold a label, a name or two IDs.
  const tokens = raw.split(/[\s,;|]+/).filter(Boolean);
  const hasSeparators = tokens.length > 1;
  const resemblesCin = !hasSeparators || looksLikeSpacedCin(tokens, alnum);

  if (hasSeparators) {
    // A line holding something plus an ID, like "1. L17110MH1973PLC019786 Reliance".
    const found = findIdsInLine(raw);
    if (found.length === 1) {
      return tokenEntry(found[0], raw, lineNumber, options);
    }
    if (found.length > 1) {
      const shown = found.slice(0, 3).map((t) => escapeToken(t)).join(', ');
      return otherEntry(
        raw,
        lineNumber,
        'multiple',
        `Found ${shown}${found.length > 3 ? ', …' : ''} on the same line. Put each CIN or LLPIN on its own line.`,
        [],
      );
    }
  }

  // 1. A clean 21-character CIN (after ignoring spaces and punctuation).
  if (alnum.length === 21 && resemblesCin) {
    return cinFrom(alnum);
  }

  // 2. An LLPIN, with or without its hyphen.
  if (/^[A-Z]{3}-?\d{4}$/.test(core) && alnum.length === 7) {
    return llpinFrom(core);
  }

  // 4. Other well-known Indian identifiers people sometimes paste by mistake.
  if (PAN_PATTERN.test(alnum) && alnum.length === 10) {
    return otherEntry(
      raw,
      lineNumber,
      'pan',
      'This is a PAN (Permanent Account Number), not a CIN or LLPIN. A CIN has 21 characters; an LLPIN looks like AAA-1234.',
      [],
    );
  }
  if (GSTIN_PATTERN.test(alnum) && alnum.length === 15) {
    return otherEntry(
      raw,
      lineNumber,
      'gstin',
      'This is a GSTIN (15 characters), not a CIN or LLPIN. A CIN has 21 characters; an LLPIN looks like AAA-1234.',
      [],
    );
  }
  if (DIN_PATTERN.test(alnum)) {
    return otherEntry(
      raw,
      lineNumber,
      'din',
      'This is an 8-digit DIN (Director Identification Number), not a CIN or LLPIN. A CIN has 21 characters; an LLPIN looks like AAA-1234.',
      [],
    );
  }

  // 5. An LLPIN-shaped line that is not quite right (AA-1234, AAA-123, AAA-12A4…).
  if (/^[A-Z]{1,4}-/.test(core) && core.length <= 12) {
    return llpinFrom(core);
  }
  if (/^[A-Z]{2,4}\d{2,6}$/.test(alnum) && alnum.length >= 5 && alnum.length <= 10) {
    return llpinFrom(alnum);
  }

  // 6. A CIN-shaped line of the wrong length (has letters and digits, 14–28 characters).
  if (
    alnum.length >= 14 &&
    alnum.length <= 28 &&
    /[A-Z]/.test(alnum) &&
    /\d/.test(alnum) &&
    resemblesCin
  ) {
    return cinFrom(alnum);
  }

  // 7. Anything else.
  return otherEntry(
    raw,
    lineNumber,
    'unknown',
    'A CIN has 21 characters, like L17110MH1973PLC019786. An LLPIN is 3 letters, a hyphen and 4 digits, like AAA-1234. Check for a typo, or make sure each code is on its own line.',
    [],
  );
}

/**
 * Decide whether a line with spaces is a spaced-out CIN ("L17110 MH 1973 PLC 019786")
 * rather than a company name that happens to be 21 letters long.
 */
function looksLikeSpacedCin(tokens, alnum) {
  if (/^[LU]/.test(alnum)) return true;
  const withDigits = tokens.filter((t) => /^[A-Za-z0-9]+$/.test(t) && /\d/.test(t)).length;
  return withDigits >= 3;
}

/** Check a single ID that was picked out of a longer line. */
function tokenEntry(token, raw, lineNumber, options) {
  const upper = token.toUpperCase();
  const alnum = upper.replace(/[^A-Z0-9]/g, '');
  const isCin = alnum.length === 21;
  const checked = isCin ? checkCin(alnum, options) : checkLlpin(upper);
  const leadNote = { part: 'format', text: `Read ${token} from the line; the rest of the line was ignored.` };
  const notes = [leadNote];
  if (token !== upper) notes.push({ part: 'format', text: 'Lowercase letters were read as capitals.' });
  const extra = isCin ? upper.replace(/[A-Z0-9]/g, '') : token.replace(/[A-Za-z0-9-]/g, '');
  if (extra) {
    const names = [...new Set([...extra].map((c) => CHAR_NAMES[c] || `'${c}'`))];
    notes.push({ part: 'format', text: `Formatting ignored: ${names.join(', ')}.` });
  }
  return {
    line: lineNumber,
    raw,
    ...checked,
    status: checked.kind === 'other' ? 'other' : checked.valid ? 'valid' : 'invalid',
    notes: [...notes, ...checked.notes],
    dedupeKey: `${checked.kind}:${checked.code || upper}`,
  };
}

/** Find CIN / LLPIN shaped tokens inside a longer line. */
function findIdsInLine(raw) {
  const tokens = raw.split(/[\s,;|]+/).filter(Boolean);
  const ids = [];
  const seen = new Set();
  for (let token of tokens) {
    token = token.replace(/^[("'[{\u2018\u201c]+/, '').replace(/[)"'\]}.!:;\u2019\u201d]+$/, '');
    if (!token) continue;
    const upper = token.toUpperCase();
    const alnum = upper.replace(/[^A-Z0-9]/g, '');
    const isCin = alnum.length === 21;
    const isLlpin = /^[A-Z]{3}-\d{4}$/.test(upper);
    if (!isCin && !isLlpin) continue;
    const key = isCin ? `cin:${alnum}` : `llpin:${upper}`;
    if (seen.has(key)) continue;
    seen.add(key);
    ids.push(isCin ? token : upper);
  }
  return ids;
}

function escapeToken(token) {
  return token.length > 26 ? `${token.slice(0, 23)}…` : token;
}

function otherEntry(raw, lineNumber, otherType, message, notes) {
  return {
    line: lineNumber,
    raw,
    kind: 'other',
    otherType,
    code: null,
    valid: false,
    status: 'other',
    segments: [],
    fields: null,
    summary: null,
    extras: [],
    errors: [{ part: 'kind', title: titleForOther(otherType), message }],
    notes: [...notes],
    suggestion: null,
    dedupeKey: `other:${raw.replace(/\s+/g, ' ').toUpperCase()}`,
  };
}

function titleForOther(otherType) {
  if (otherType === 'pan') return 'Looks like a PAN';
  if (otherType === 'gstin') return 'Looks like a GSTIN';
  if (otherType === 'din') return 'Looks like a DIN';
  if (otherType === 'multiple') return 'More than one ID on one line';
  return 'Not a CIN or LLPIN';
}

/** Counts for the summary bar. */
export function summarise(entries) {
  const summary = {
    total: entries.length,
    valid: 0,
    invalid: 0,
    other: 0,
    validCompanies: 0,
    validLlps: 0,
    duplicates: 0,
  };
  for (const e of entries) {
    summary[e.status] += 1;
    if (e.duplicateOf) summary.duplicates += 1;
    if (e.status === 'valid') {
      if (e.kind === 'cin') summary.validCompanies += 1;
      if (e.kind === 'llpin') summary.validLlps += 1;
    }
  }
  return summary;
}
