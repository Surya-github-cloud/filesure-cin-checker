// State and Union Territory codes used in Indian CINs (characters 7-8).
//
// MCA has never published one frozen list of CIN state codes. The codes below
// come from MCA company records and published decoding guides. Some regions
// appear under two codes (for example Odisha as OR and OD) because codes were
// revised over time while older CINs keep the code they were issued with.
// All accepted spellings are listed in STATES or STATE_ALIASES.

export const STATES = {
  AN: 'Andaman and Nicobar Islands',
  AP: 'Andhra Pradesh',
  AR: 'Arunachal Pradesh',
  AS: 'Assam',
  BR: 'Bihar',
  CG: 'Chhattisgarh',
  CH: 'Chandigarh',
  DD: 'Daman and Diu',
  DL: 'Delhi',
  DN: 'Dadra and Nagar Haveli',
  GA: 'Goa',
  GJ: 'Gujarat',
  HP: 'Himachal Pradesh',
  HR: 'Haryana',
  JH: 'Jharkhand',
  JK: 'Jammu and Kashmir',
  KA: 'Karnataka',
  KL: 'Kerala',
  LA: 'Ladakh',
  LD: 'Lakshadweep',
  MH: 'Maharashtra',
  ML: 'Meghalaya',
  MN: 'Manipur',
  MP: 'Madhya Pradesh',
  MZ: 'Mizoram',
  NL: 'Nagaland',
  OD: 'Odisha',
  PB: 'Punjab',
  PY: 'Puducherry',
  RJ: 'Rajasthan',
  SK: 'Sikkim',
  TG: 'Telangana',
  TN: 'Tamil Nadu',
  TR: 'Tripura',
  UK: 'Uttarakhand',
  UP: 'Uttar Pradesh',
  WB: 'West Bengal',
};

// Codes that also appear in real CINs for the same state or union territory.
export const STATE_ALIASES = {
  CT: { name: 'Chhattisgarh', canonical: 'CG', note: 'Chhattisgarh appears as CT in many CINs and as CG in others.' },
  OR: { name: 'Odisha', canonical: 'OD', note: 'Odisha appears as OR in older CINs; newer CINs use OD.' },
  UR: { name: 'Uttarakhand', canonical: 'UK', note: 'Uttarakhand appears as UR in older CINs; newer CINs use UK.' },
  UT: { name: 'Uttarakhand', canonical: 'UK', note: 'UT is an older code for Uttarakhand; MCA now uses UK.' },
  TS: { name: 'Telangana', canonical: 'TG', note: 'Telangana CINs were changed from TS to TG.' },
};

// Every code that is accepted as a real state / UT code in a CIN.
export const ALL_STATE_CODES = [...Object.keys(STATES), ...Object.keys(STATE_ALIASES)];

/**
 * Resolve a two-letter state code.
 * @param {string} code
 * @returns {{ code: string, name: string, canonical: string, note: string | null } | null}
 */
export function resolveState(code) {
  if (Object.prototype.hasOwnProperty.call(STATES, code)) {
    let note = null;
    if (code === 'DD' || code === 'DN') {
      note = 'Daman and Diu and Dadra and Nagar Haveli are now one union territory, so newer CINs may show DD.';
    }
    return { code, name: STATES[code], canonical: code, note };
  }
  if (Object.prototype.hasOwnProperty.call(STATE_ALIASES, code)) {
    const alias = STATE_ALIASES[code];
    return { code, name: alias.name, canonical: alias.canonical, note: alias.note };
  }
  return null;
}
