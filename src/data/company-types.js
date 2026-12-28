// Company type codes used in Indian CINs (characters 13-15).
//
// Source: ICAI study material on CIN structure and published CIN decoding
// guides (CS Pratik Shah, Ofin Legal, ClearTax). The codes are not laid out in
// a single MCA notification, so the meaning of FLC in particular varies
// between guides. The label shown here is the common reading.

export const COMPANY_TYPES = {
  PLC: {
    label: 'Public Limited Company',
    phrase: 'public limited company',
    hint: 'A company whose shares may be offered to the public.',
  },
  PTC: {
    label: 'Private Limited Company',
    phrase: 'private limited company',
    hint: 'A company with restricted share transfer and a limit of 200 members.',
  },
  OPC: {
    label: 'One Person Company',
    phrase: 'one person company',
    hint: 'A private company with a single shareholder.',
  },
  NPL: {
    label: 'Not-for-Profit Company (Section 8)',
    phrase: 'not-for-profit (Section 8) company',
    hint: 'A company licensed under Section 8 of the Companies Act, 2013 (earlier Section 25 of the 1956 Act).',
  },
  FTC: {
    label: 'Subsidiary of a Foreign Company (Private)',
    phrase: 'private company that is a subsidiary of a foreign company',
    hint: 'A private company whose holding company is incorporated outside India.',
  },
  FLC: {
    label: 'Financial Lease Company (Public)',
    phrase: 'financial lease company (public limited)',
    hint: 'Guides describe FLC as a financial lease company as a public limited company.',
  },
  GOI: {
    label: 'Government Company (Central Government)',
    phrase: 'central government company',
    hint: 'A company owned or controlled by the Government of India.',
  },
  SGC: {
    label: 'Government Company (State Government)',
    phrase: 'state government company',
    hint: 'A company owned or controlled by a State Government.',
  },
  GAP: {
    label: 'General Association Company (Public)',
    phrase: 'general association company (public)',
    hint: 'A public company formed for a charitable or non-profit purpose, without share capital.',
  },
  GAT: {
    label: 'General Association Company (Private)',
    phrase: 'general association company (private)',
    hint: 'A private company formed for a charitable or non-profit purpose, without share capital.',
  },
  ULL: {
    label: 'Public Company with Unlimited Liability',
    phrase: 'public company with unlimited liability',
    hint: 'A public company whose members have unlimited liability.',
  },
  ULT: {
    label: 'Private Company with Unlimited Liability',
    phrase: 'private company with unlimited liability',
    hint: 'A private company whose members have unlimited liability.',
  },
};

export const ALL_COMPANY_TYPE_CODES = Object.keys(COMPANY_TYPES);

// Shorthand people type when they mean a code. "PVT" is the usual slip for a
// private limited company; everything else is left to the one-edit matcher.
export const COMPANY_TYPE_HINTS = {
  PVT: 'PTC',
  LTD: 'PLC',
};

/**
 * @param {string} code
 */
export function resolveCompanyType(code) {
  if (Object.prototype.hasOwnProperty.call(COMPANY_TYPES, code)) {
    return { code, ...COMPANY_TYPES[code] };
  }
  return null;
}
