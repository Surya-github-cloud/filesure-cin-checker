// Decode and check a 21-character Corporate Identity Number (CIN).
//
// Layout (the standard six blocks):
//   L     17110     MH      1973   PLC      019786
//   │     │         │       │      │        └ registration number (6 digits)
//   │     │         │       │      └───────── company type (3 letters)
//   │     │         │       └──────────────── year of incorporation (4 digits)
//   │     │         └──────────────────────── state / UT code (2 letters)
//   │     └────────────────────────────────── industry code, NIC (5 digits)
//   └──────────────────────────────────────── listing: L listed, U unlisted
//
// `checkCin` expects the line already trimmed, upper-cased and stripped of
// spaces and punctuation by the caller. It never throws and always explains
// every problem it finds.

import { resolveState, ALL_STATE_CODES, STATES, STATE_ALIASES } from './data/state-codes.js';
import { resolveCompanyType, ALL_COMPANY_TYPE_CODES, COMPANY_TYPES, COMPANY_TYPE_HINTS } from './data/company-types.js';
import { lookupNic } from './data/nic-divisions.js';
import { nearest, joinWords, currentYearIST, EARLIEST_CIN_YEAR } from './util.js';

export const CIN_LENGTH = 21;

// Letters that are often typed in place of digits inside number blocks.
const DIGIT_FIX = {
  O: '0', Q: '0', D: '0', I: '1', L: '1', Z: '2', S: '5', G: '6', T: '7', B: '8', A: '4',
};
// Digits that can stand in for letters inside state and type blocks.
const LETTER_OPTIONS = {
  0: ['O'], 1: ['I', 'L'], 2: ['Z'], 3: ['E'], 4: ['A'], 5: ['S'], 6: ['G'], 7: ['T'], 8: ['B'], 9: [],
};

const SEGMENT_DEFS = [
  { key: 'listing', label: 'Listing', name: 'Listing status', start: 0, end: 1 },
  { key: 'industry', label: 'Industry', name: 'Industry code (NIC)', start: 1, end: 6 },
  { key: 'state', label: 'State', name: 'State', start: 6, end: 8 },
  { key: 'year', label: 'Year', name: 'Year of incorporation', start: 8, end: 12 },
  { key: 'type', label: 'Type', name: 'Company type', start: 12, end: 15 },
  { key: 'regNo', label: 'Reg. no.', name: 'Registration number', start: 15, end: 21 },
];

function stateName(code) {
  return STATES[code] || (STATE_ALIASES[code] && STATE_ALIASES[code].name) || code;
}

function typeName(code) {
  return (COMPANY_TYPES[code] && COMPANY_TYPES[code].label) || code;
}

/** Type codes worth offering as a correction, best first. */
function closeTypeCodes(code) {
  if (Object.prototype.hasOwnProperty.call(COMPANY_TYPE_HINTS, code)) {
    return [COMPANY_TYPE_HINTS[code]];
  }
  return nearest(code, ALL_COMPANY_TYPE_CODES, 1);
}

/** All positions whose character is not a digit, 1-based. */
function positionsWhere(str, test) {
  const out = [];
  for (let i = 0; i < str.length; i += 1) {
    if (test(str[i])) out.push(i + 1);
  }
  return out;
}

function digitProblems(value, startPos) {
  const bad = positionsWhere(value, (ch) => !/\d/.test(ch));
  return bad.map((p) => ({ pos: startPos + p - 1, char: value[p - 1] }));
}

function describeBadCharacters(bad, expected) {
  return bad
    .map(({ pos, char }) => `position ${pos} is '${char}'`)
    .join(', ') + `; ${expected}`;
}

/**
 * Check one cleaned CIN.
 * @param {string} clean upper-case A-Z0-9 string
 * @param {{ now?: Date, allowSuggestion?: boolean }} [options]
 */
export function checkCin(clean, options = {}) {
  const { now = new Date(), allowSuggestion = true } = options;
  const maxYear = currentYearIST(now);
  const errors = [];
  const notes = [];

  const result = {
    kind: 'cin',
    code: clean,
    valid: false,
    segments: [],
    fields: null,
    summary: null,
    extras: [],
    errors,
    notes,
    suggestion: null,
  };

  if (clean.length !== CIN_LENGTH) {
    const diff = CIN_LENGTH - clean.length;
    errors.push({
      part: 'length',
      title: 'Wrong length',
      message:
        `A CIN is always 21 characters long — this has ${clean.length}` +
        (diff > 0 ? `, ${diff} short.` : `, ${Math.abs(diff)} too many.`),
    });
    return result;
  }

  const part = (key) => {
    const def = SEGMENT_DEFS.find((d) => d.key === key);
    return clean.slice(def.start, def.end);
  };

  // ---- 1. Listing status ------------------------------------------------
  const listing = part('listing');
  const listingOk = listing === 'L' || listing === 'U';
  if (!listingOk) {
    errors.push({
      part: 'listing',
      title: 'Listing status',
      message: `The first character must be L for a listed company or U for an unlisted one — found '${listing}'.`,
    });
  }

  // ---- 2. Industry code -------------------------------------------------
  const industry = part('industry');
  const industryFmtOk = /^\d{5}$/.test(industry);
  if (!industryFmtOk) {
    const bad = digitProblems(industry, 2);
    errors.push({
      part: 'industry',
      title: 'Industry code',
      message:
        'Characters 2–6 are the five-digit industry (NIC) code, but ' +
        describeBadCharacters(bad, 'this part must be all digits.'),
    });
  }

  // ---- 3. State code ----------------------------------------------------
  const stateCode = part('state');
  const stateFmtOk = /^[A-Z]{2}$/.test(stateCode);
  let stateInfo = null;
  if (!stateFmtOk) {
    errors.push({
      part: 'state',
      title: 'State code',
      message: `Characters 7–8 are the state code and must be two letters — found '${stateCode}'.`,
    });
  } else {
    stateInfo = resolveState(stateCode);
    if (!stateInfo) {
      const close = nearest(stateCode, ALL_STATE_CODES, 1);
      const hint = close.length
        ? ` Did you mean ${joinWords(close.map((c) => `${c} (${stateName(c)})`))}?`
        : '';
      errors.push({
        part: 'state',
        title: 'State code',
        message: `'${stateCode}' is not a recognised state or union territory code.${hint}`,
      });
    } else if (stateInfo.note) {
      notes.push({ part: 'state', text: stateInfo.note });
    }
  }

  // ---- 4. Year of incorporation ----------------------------------------
  const yearText = part('year');
  const yearFmtOk = /^\d{4}$/.test(yearText);
  let year = null;
  if (!yearFmtOk) {
    const bad = digitProblems(yearText, 9);
    errors.push({
      part: 'year',
      title: 'Year of incorporation',
      message:
        'Characters 9–12 are the four-digit year of incorporation, but ' +
        describeBadCharacters(bad, 'this part must be all digits.'),
    });
  } else {
    year = Number(yearText);
    if (year < EARLIEST_CIN_YEAR) {
      errors.push({
        part: 'year',
        title: 'Year of incorporation',
        message: `${yearText} is before 1850, when the first Companies Act was passed in India. Check the year.`,
      });
    } else if (year > maxYear) {
      errors.push({
        part: 'year',
        title: 'Year of incorporation',
        message: `${yearText} is in the future. A company cannot be incorporated after ${maxYear}.`,
      });
    }
  }

  // ---- 5. Company type --------------------------------------------------
  const typeCode = part('type');
  const typeFmtOk = /^[A-Z]{3}$/.test(typeCode);
  let typeInfo = null;
  if (!typeFmtOk) {
    errors.push({
      part: 'type',
      title: 'Company type',
      message: `Characters 13–15 are the company type and must be three letters, like PTC (private limited company) — found '${typeCode}'.`,
    });
  } else {
    typeInfo = resolveCompanyType(typeCode);
    if (!typeInfo) {
      const close = closeTypeCodes(typeCode);
      const hint = close.length
        ? ` Did you mean ${joinWords(close.map((c) => `${c} (${typeName(c)})`))}?`
        : '';
      errors.push({
        part: 'type',
        title: 'Company type',
        message: `'${typeCode}' is not a recognised company type code.${hint}`,
      });
    }
  }

  // ---- 6. Registration number ------------------------------------------
  const regNo = part('regNo');
  const regOk = /^\d{6}$/.test(regNo);
  if (!regOk) {
    const bad = digitProblems(regNo, 16);
    errors.push({
      part: 'regNo',
      title: 'Registration number',
      message:
        'Characters 16–21 are the registration number given by the Registrar, but ' +
        describeBadCharacters(bad, 'this part must be all digits.'),
    });
  }

  // ---- Segments (shown on every 21-character line, valid or not) ------
  const okByPart = {
    listing: listingOk,
    industry: industryFmtOk,
    state: stateFmtOk && Boolean(stateInfo),
    year: yearFmtOk && errors.every((e) => e.part !== 'year'),
    type: typeFmtOk && Boolean(typeInfo),
    regNo: regOk,
  };
  result.segments = SEGMENT_DEFS.map((d) => ({
    key: d.key,
    label: d.label,
    name: d.name,
    value: clean.slice(d.start, d.end),
    ok: okByPart[d.key],
  }));

  // ---- Valid? -----------------------------------------------------------
  if (errors.length === 0) {
    result.valid = true;
    const listingLabel = listing === 'L' ? 'Listed' : 'Unlisted';
    const nic = lookupNic(industry);
    const nicApplies = year >= 2009; // NIC-2008 came in around 2009

    result.fields = [
      { key: 'entity', label: 'Entity', value: 'Company', detail: 'CIN — Corporate Identity Number' },
      { key: 'listing', label: 'Listing', value: listingLabel, detail: `Code ${listing}` },
      { key: 'state', label: 'State', value: stateInfo.name, detail: `Code ${stateCode}` },
      { key: 'year', label: 'Year of incorporation', value: String(year), detail: null },
      { key: 'type', label: 'Company type', value: typeInfo.label, detail: `Code ${typeCode}` },
    ];

    const listingWord = listing === 'L' ? 'Listed' : 'Unlisted';
    result.summary = `${listingWord} ${typeInfo.phrase}, incorporated in ${stateInfo.name} in ${year}.`;
    result.extras = [
      {
        key: 'industry',
        label: 'Industry code',
        value: `NIC ${industry}`,
        detail: nicApplies
          ? nic
            ? `Division ${nic.division} — ${nic.name}`
            : 'Not a NIC-2008 division. Double-check the industry code.'
          : 'This CIN predates NIC-2008, so its industry code may follow an earlier NIC version.',
      },
      {
        key: 'regNo',
        label: 'Registration number',
        value: regNo,
        detail: 'Serial number given by the Registrar of Companies (ROC).',
      },
    ];

    // A NIC-2008 division is advisory: the facts panel explains it, so no
    // extra note is added here. Notes stay for how the input was tidied and
    // for legacy state codes.
    return result;
  }

  // ---- Suggest a repair for simple slips -------------------------------
  if (allowSuggestion) {
    const suggestion = repairCin(clean, { now });
    if (suggestion && suggestion !== clean) {
      result.suggestion = suggestion;
    }
  }

  return result;
}

/**
 * Try to repair common typing slips (letter O for zero, a swapped state code,
 * PVT for PTC…) and return the repaired CIN only if it then passes every check.
 */
function repairCin(clean, options) {
  const chars = clean.split('');

  // Number blocks: letters -> lookalike digits.
  const digitSlots = [1, 2, 3, 4, 5, 8, 9, 10, 11, 15, 16, 17, 18, 19, 20];
  for (const i of digitSlots) {
    if (!/\d/.test(chars[i])) {
      const fix = DIGIT_FIX[chars[i]];
      if (!fix) return null;
      chars[i] = fix;
    }
  }

  // Listing letter: only L or U can be valid.
  if (chars[0] !== 'L' && chars[0] !== 'U') return null;

  // State block.
  let state = chars.slice(6, 8).join('');
  if (!resolveState(state)) {
    const fixed = repairLetterBlock(state, ALL_STATE_CODES, (v) => Boolean(resolveState(v)));
    if (!fixed) return null;
    state = fixed;
    chars[6] = fixed[0];
    chars[7] = fixed[1];
  }

  // Company type block.
  let type = chars.slice(12, 15).join('');
  if (!resolveCompanyType(type)) {
    const hint = Object.prototype.hasOwnProperty.call(COMPANY_TYPE_HINTS, type)
      ? [COMPANY_TYPE_HINTS[type]]
      : [];
    const fixed = repairLetterBlock(
      type,
      ALL_COMPANY_TYPE_CODES,
      (v) => Boolean(resolveCompanyType(v)),
      hint,
    );
    if (!fixed) return null;
    type = fixed;
    chars[12] = type[0];
    chars[13] = type[1];
    chars[14] = type[2];
  }

  const candidate = chars.join('');
  const recheck = checkCin(candidate, { ...options, allowSuggestion: false });
  return recheck.valid ? candidate : null;
}

/**
 * Repair a two- or three-letter block: first try turning digits into letters,
 * then any explicit hints, then the nearest known code at one edit.
 */
function repairLetterBlock(value, allCodes, isKnown, extraCodes = []) {
  let convertible = true;
  const options = [];
  for (const ch of value) {
    const choices = /\d/.test(ch) ? LETTER_OPTIONS[ch] || [] : [ch];
    if (choices.length === 0) {
      convertible = false;
      break;
    }
    options.push(choices);
  }
  if (convertible) {
    const variants = cartesian(options).map((arr) => arr.join(''));
    const known = variants.find((v) => isKnown(v));
    if (known) return known;
  }
  for (const candidate of extraCodes) {
    if (isKnown(candidate)) return candidate;
  }
  // Nearest code within one edit (handles typos and swapped letters).
  const close = nearest(value, allCodes, 1);
  return close.length ? close[0] : null;
}

function cartesian(lists) {
  return lists.reduce((acc, list) => acc.flatMap((prefix) => list.map((item) => [...prefix, item])), [[]]);
}

/** Quick boolean check used by tests and the suggester. */
export function isValidCin(clean, options = {}) {
  return checkCin(clean, { ...options, allowSuggestion: false }).valid;
}
