// Check and explain an LLP Identification Number (LLPIN).
//
// An LLPIN is 7 characters: three letters, a hyphen and four digits — AAA-1234.
// Unlike a CIN it carries no meaning: no state, no year, no company type.
// Every LLP is simply a Limited Liability Partnership, and an LLP cannot be
// listed on a stock exchange. Those facts come from MCA master data, not from
// the number, and the page says so plainly.

const LLPIN_PATTERN = /^[A-Z]{3}-\d{4}$/;

const DIGIT_FIX = { O: '0', Q: '0', D: '0', I: '1', L: '1', Z: '2', S: '5', G: '6', T: '7', B: '8', A: '4' };
const LETTER_FOR_DIGIT = { 0: 'O', 1: 'I', 2: 'Z', 3: 'E', 4: 'A', 5: 'S', 6: 'G', 7: 'T', 8: 'B' };

/**
 * @param {string} value upper-case string with spaces already removed
 */
export function checkLlpin(value) {
  // Normalise dashes people paste from documents (en dash, em dash, minus).
  const s = String(value).replace(/[\u2010-\u2015\u2212]/g, '-');
  const errors = [];
  const notes = [];

  const result = {
    kind: 'llpin',
    code: s,
    valid: false,
    segments: [],
    fields: null,
    summary: null,
    extras: [],
    errors,
    notes,
    suggestion: null,
  };

  if (LLPIN_PATTERN.test(s)) {
    result.valid = true;
    result.segments = [
      { key: 'prefix', label: 'Prefix', name: 'Letter prefix', value: s.slice(0, 3), ok: true },
      { key: 'serial', label: 'Serial no.', name: 'Serial number', value: s.slice(4), ok: true },
    ];
    result.fields = [
      { key: 'entity', label: 'Entity', value: 'LLP', detail: 'LLPIN — LLP Identification Number' },
      { key: 'listing', label: 'Listing', value: 'Not applicable', detail: 'An LLP cannot be listed on a stock exchange.' },
      { key: 'state', label: 'State', value: 'Not in the code', detail: 'An LLPIN does not encode a state.' },
      { key: 'year', label: 'Year of incorporation', value: 'Not in the code', detail: 'An LLPIN does not encode a year.' },
      { key: 'type', label: 'Entity type', value: 'Limited Liability Partnership', detail: 'Registered under the LLP Act, 2008.' },
    ];
    result.summary =
      'Valid LLPIN format. It identifies a Limited Liability Partnership (LLP) — LLPs are not listed, and the number itself carries no state or year.';
    result.extras = [
      {
        key: 'prefix',
        label: 'Letter prefix',
        value: s.slice(0, 3),
        detail: 'LLPINs are issued in alphabetical batches; the prefix is a serial, not a state or type.',
      },
      {
        key: 'serial',
        label: 'Serial number',
        value: s.slice(4),
        detail: 'Sequence within the batch. It does not tell you when the LLP was registered.',
      },
    ];
    return result;
  }

  // ---- Explain what is wrong -------------------------------------------
  const hasHyphen = s.includes('-');
  const parts = s.split('-');

  if (!hasHyphen && /^[A-Z]{3}\d{4}$/.test(s)) {
    errors.push({
      part: 'hyphen',
      title: 'Missing hyphen',
      message: `An LLPIN has a hyphen between the three letters and the four digits — write ${s.slice(0, 3)}-${s.slice(3)}.`,
    });
  } else if (s.length !== 8 && !hasHyphen) {
    errors.push({
      part: 'length',
      title: 'Wrong length',
      message: `An LLPIN is 7 characters: three letters, a hyphen and four digits, like AAA-1234. This has ${s.length} character${s.length === 1 ? '' : 's'}.`,
    });
  } else if (parts.length > 2) {
    errors.push({
      part: 'hyphen',
      title: 'Too many hyphens',
      message: 'An LLPIN has exactly one hyphen, between the three letters and the four digits, like AAA-1234.',
    });
  } else if (hasHyphen) {
    const [left, right] = parts;
    if (!/^[A-Z]{3}$/.test(left)) {
      if (/^\d/.test(left) || !/^[A-Z]+$/.test(left)) {
        errors.push({
          part: 'prefix',
          title: 'Letter prefix',
          message: `The part before the hyphen must be three letters — found '${left}'.`,
        });
      } else {
        errors.push({
          part: 'prefix',
          title: 'Letter prefix',
          message: `The part before the hyphen must be exactly three letters — found '${left}' (${left.length} letter${left.length === 1 ? '' : 's'}).`,
        });
      }
    }
    if (!/^\d{4}$/.test(right)) {
      if (/[A-Z]/.test(right)) {
        errors.push({
          part: 'serial',
          title: 'Serial number',
          message: `The part after the hyphen must be four digits — found '${right}', which has letters in it.`,
        });
      } else {
        errors.push({
          part: 'serial',
          title: 'Serial number',
          message: `The part after the hyphen must be exactly four digits — found '${right}' (${right.length} digit${right.length === 1 ? '' : 's'}).`,
        });
      }
    }
  } else {
    // No hyphen and not the standard shape.
    const hasLetter = /[A-Z]/.test(s);
    const hasDigit = /\d/.test(s);
    errors.push({
      part: 'format',
      title: 'Not an LLPIN format',
      message: hasLetter && hasDigit
        ? `An LLPIN is 3 letters, a hyphen and 4 digits, like AAA-1234 — '${s}' does not fit that pattern.`
        : `An LLPIN is 3 letters, a hyphen and 4 digits, like AAA-1234 — '${s}' does not contain both letters and digits.`,
    });
  }

  // ---- Suggest a corrected LLPIN when the fix is obvious ---------------
  const repaired = repairLlpin(s);
  if (repaired && repaired !== s) result.suggestion = repaired;

  return result;
}

/** Repair obvious slips (missing hyphen, O for 0, 1 for I) if the result is a valid LLPIN. */
function repairLlpin(s) {
  const stem = s.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (stem.length !== 7) return null;
  const letters = stem.slice(0, 3).split('');
  const digits = stem.slice(3).split('');

  const fixedLetters = letters.map((ch) => {
    if (/[A-Z]/.test(ch)) return ch;
    return LETTER_FOR_DIGIT[ch] || null;
  });
  const fixedDigits = digits.map((ch) => {
    if (/\d/.test(ch)) return ch;
    return DIGIT_FIX[ch] || null;
  });
  if (fixedLetters.includes(null) || fixedDigits.includes(null)) return null;
  const candidate = `${fixedLetters.join('')}-${fixedDigits.join('')}`;
  return LLPIN_PATTERN.test(candidate) ? candidate : null;
}

export function isValidLlpin(value) {
  return checkLlpin(value).valid;
}
