// The assistant's brain: a pure function of what the user typed.
//
// This module knows nothing about the DOM. It turns a message into a plain
// reply object (intent + text blocks), and the widget (src/chat-ui.js) turns
// that object into HTML. The reply objects are unit-tested in Node.
//
// What the assistant can do, without any network access:
//   - check pasted CINs / LLPINs through the existing checker (checkList)
//   - answer common format questions (the FAQ list below)
//   - be honest about scope: it is a small built-in assistant, not an LLM.

import { checkList } from './checker.js';

export const MAX_CHAT_CODES = 12;

// ---------------------------------------------------------------------------
// Home view data (also used by src/chat-ui.js to fill the Home tab)
// ---------------------------------------------------------------------------

export const QUICK_TIP = {
  title: 'Quick tip',
  text: 'A CIN is 21 characters: the listing letter, a five-digit NIC code, a two-letter state, a four-digit year, a three-letter company type and a six-digit registration number.',
};

export const HOME = {
  greeting: 'Hello there. How can we help?',
  intro: 'Ask about CINs, LLPINs or this page, or paste a code and I’ll check it. I run entirely in your browser — nothing you type leaves here.',
  actions: [
    { id: 'check', label: 'Check a code', hint: 'Paste a CIN or LLPIN' },
    { id: 'faq', label: 'Common questions', hint: 'Format, uploads, privacy' },
  ],
  tip: QUICK_TIP,
};

export const POPULAR_QUESTIONS = [
  { id: 'valid', label: 'What makes a CIN valid?' },
  { id: 'llpin', label: 'What is an LLPIN?' },
  { id: 'excel', label: 'How do I upload an Excel sheet?' },
];

// ---------------------------------------------------------------------------
// FAQ
// ---------------------------------------------------------------------------

export const FAQS = [
  {
    id: 'valid',
    question: 'What makes a CIN valid?',
    answer: [
      'A valid CIN is exactly 21 characters and follows this order:',
      '• the listing letter: L for a listed company, U for an unlisted one',
      '• the industry (NIC) code: five digits',
      '• the state code: two letters',
      '• the year: four digits, 1850 to this year in India',
      '• the company type: three letters',
      '• the registration number: six digits',
      'If one block is off, the checker points at that block and usually suggests the exact fix.',
    ],
    patterns: [
      [/\bvalid\b/, 2],
      [/\binvalid\b/, 2],
      [/\b21\b/, 2],
      [/\bhow (?:long|many characters)\b/, 3],
      [/\brules?\b/, 1],
      [/\bformat of\b/, 1],
    ],
  },
  {
    id: 'llpin',
    question: 'What is an LLPIN?',
    answer: [
      'An LLPIN is three letters, a hyphen and four digits — for example AAB-9032.',
      'That shape is all there is to check: an LLPIN carries no state, no year and no industry, and every LLP is unlisted.',
      'A missing hyphen (AAB9032) is reported with a suggestion to add it.',
    ],
    patterns: [
      [/\bllpin\b/, 2],
      [/\bllp\b/, 2],
      [/\blimited liability partnership\b/, 3],
      [/\bllp identification number\b/, 2],
      [/\bhyphen\b/, 1],
    ],
  },
  {
    id: 'listed',
    question: 'How do I know if a company is listed or unlisted?',
    answer: [
      'The first character of a CIN says it: L for a listed company, U for an unlisted one.',
      'An LLP is never listed, so an LLPIN has no listing letter at all.',
    ],
    patterns: [
      [/\blisted\b/, 2],
      [/\bunlisted\b/, 2],
      [/\blisting\b/, 1],
      [/\bstock exchange\b/, 2],
    ],
  },
  {
    id: 'state',
    question: 'What does the two-letter state code mean?',
    answer: [
      'The two letters after the industry code are the state or union territory of the registered office — MH for Maharashtra, KA for Karnataka, DL for Delhi, and so on.',
      'Older CINs can carry legacy codes such as OR (Odisha), CT (Chhattisgarh), UR (Uttarakhand) or UT; the checker accepts them with a note.',
    ],
    patterns: [
      [/\bstate\b/, 2],
      [/\bunion territory\b/, 2],
      [/\but\b/, 1],
      [/\blegacy\b/, 1],
      [/\bodisha\b/, 2],
      [/\bchhattisgarh\b/, 2],
      [/\buttarakhand\b/, 2],
    ],
  },
  {
    id: 'year',
    question: 'What year is allowed in a CIN?',
    answer: [
      'The four digits after the state code are the year the company was incorporated.',
      'A year has to be between 1850 and the current year in India; a future year is flagged at once.',
    ],
    patterns: [
      [/\byear\b/, 2],
      [/\bfuture\b/, 2],
      [/\bincorporat(?:ed|ion)\b/, 2],
    ],
  },
  {
    id: 'type',
    question: 'What do PLC, PTC and the other type codes mean?',
    answer: [
      'The three letters before the registration number are the company type. The checker knows 12 codes:',
      '• PLC — public limited company',
      '• PTC — private limited company',
      '• OPC — one person company',
      '• NPL — not-for-profit (Section 8)',
      '• FTC — subsidiary of a foreign company',
      '• FLC — financial lease company',
      '• GOI — government company (central)',
      '• SGC — government company (state)',
      '• GAP — general association company (public)',
      '• GAT — general association company (private)',
      '• ULL — public company with unlimited liability',
      '• ULT — private company with unlimited liability',
    ],
    patterns: [
      [/\bplc\b/, 2],
      [/\bptc\b/, 2],
      [/\bopc\b/, 2],
      [/\bnpl\b/, 2],
      [/\bftc\b/, 1],
      [/\bflc\b/, 1],
      [/\bgoi\b/, 2],
      [/\bsgc\b/, 2],
      [/\bgap\b/, 1],
      [/\bgat\b/, 1],
      [/\bull\b/, 1],
      [/\bult\b/, 1],
      [/\bcompany type\b/, 1],
      [/\btype codes?\b/, 1],
    ],
  },
  {
    id: 'nic',
    question: 'What is the five-digit industry code?',
    answer: [
      'The five digits after the listing letter are the National Industrial Classification (NIC) code for the main activity of the company — 17110, for example, is spinning, weaving and finishing of textiles.',
      'Division names come from NIC-2008. CINs issued before 2009 can follow an earlier NIC version, so an odd division on an old CIN is a prompt to check, not a verdict.',
    ],
    patterns: [
      [/\bnic\b/, 2],
      [/\bindustry\b/, 2],
      [/\bdivision\b/, 1],
      [/\bindustrial\b/, 1],
      [/\bclassification\b/, 1],
      [/\b17110\b/, 2],
    ],
  },
  {
    id: 'serial',
    question: 'What is the six-digit number at the end?',
    answer: [
      'The last six digits are the registration number given by the Registrar of Companies when the company was registered. It is a serial, not a check digit — every one of the six positions must be a digit.',
    ],
    patterns: [
      [/\bserial\b/, 2],
      [/\bsix[- ]digit\b/, 2],
      [/\b6[- ]digit\b/, 2],
      [/\bregistration (?:number|no)\b/, 2],
      [/\breg no\b/, 2],
    ],
  },
  {
    id: 'read',
    question: 'How do I read a CIN block by block?',
    answer: [
      'Take L17110MH1973PLC019786:',
      '• L — the listing letter (listed or unlisted)',
      '• 17110 — the five-digit industry (NIC) code',
      '• MH — the state code',
      '• 1973 — the year of incorporation',
      '• PLC — the company type',
      '• 019786 — the registration number',
    ],
    patterns: [
      [/\bread\b/, 2],
      [/\bdecode\b/, 2],
      [/\bbreak ?down\b/, 3],
      [/\bblocks?\b/, 1],
      [/\blayout\b/, 1],
      [/\bexample\b/, 1],
      [/\bstructure\b/, 1],
      [/\bparts?\b/, 1],
      [/\bmean(?:s|ing)?\b/, 1],
      [/\bwhat(?:'s| is) (?:a )?cin\b/, 3],
    ],
  },
  {
    id: 'excel',
    question: 'How do I upload an Excel sheet or CSV?',
    answer: [
      'Drag an .xlsx or .csv file onto the input box, or click the upload area to choose one. The file is read in your browser — nothing is sent to a server.',
      'The checker picks the sheet and column with the most CIN or LLPIN-shaped values, skips the header row, and fills the box so you can review and edit as usual.',
      'Several candidate columns? Use the picker under the box to change sheet or column, and Undo to restore what was there before.',
      'Older .xls files need saving as .xlsx or .csv first. If Excel turns a long number into 1.71E+20, the import warns — codes with letters are unaffected.',
    ],
    patterns: [
      [/\bexcel\b/, 2],
      [/\bxlsx\b/, 2],
      [/\bcsv\b/, 2],
      [/\bxls\b/, 2],
      [/\bupload(?:ing)?\b/, 2],
      [/\bspreadsheet\b/, 2],
      [/\bworkbook\b/, 2],
      [/\bsheet\b/, 1],
      [/\bdrag\b/, 1],
      [/\bdrop\b/, 1],
      [/\bfile\b/, 1],
      [/\bcolumn\b/, 1],
    ],
  },
  {
    id: 'privacy',
    question: 'Is my data sent anywhere?',
    answer: [
      'No. Checking, reading an uploaded file and this chat all run in your browser. Nothing you paste or upload is sent anywhere, and there is no sign-in.',
      'The page loads no third-party scripts or trackers either — only the page’s own files and fonts.',
    ],
    patterns: [
      [/\bprivacy\b/, 2],
      [/\bdata\b/, 1],
      [/\bprivate\b/, 1],
      [/\bsecure\b/, 1],
      [/\bsafe\b/, 1],
      [/\bserver(s)?\b/, 2],
      [/\buploaded\b/, 1],
      [/\bnetwork\b/, 1],
      [/\bleaves?\b/, 1],
      [/\bbrowser\b/, 1],
      [/\btrackers?\b/, 2],
      [/\bthird.party\b/, 2],
      [/\bsign[- ]?in\b/, 1],
      [/\blogin\b/, 1],
      [/\bstor(?:e|ed|age)\b/, 1],
    ],
  },
  {
    id: 'exists',
    question: 'Does this confirm the company actually exists?',
    answer: [
      'No — this checks the format of the number only. A code can be well-formed and still never have been issued, or belong to a company that is now struck off.',
      'To confirm a company or LLP exists and is active, search the MCA master data.',
    ],
    link: {
      label: 'Search MCA master data',
      href: 'https://www.mca.gov.in/content/mca/global/en/mca/master-data/MDS.html',
    },
    patterns: [
      [/\bexist(?:s|ence)?\b/, 2],
      [/\bactive\b/, 2],
      [/\bmca\b/, 2],
      [/\bmaster data\b/, 2],
      [/\bstriked off\b/, 2],
      [/\breal\b/, 1],
      [/\bverif(?:y|ied)\b/, 1],
      [/\bgenuine\b/, 1],
    ],
  },
  {
    id: 'fix',
    question: 'A code needs fixing — what do I do?',
    answer: [
      'Each card says what is wrong, and where an obvious fix exists it offers a “Did you mean” suggestion with a Use this button that rewrites that line for you.',
      'The usual slips are a wrong length (a CIN is 21 characters), a mistyped state code such as XX for MH, a future year, or a type code like PVT where PTC belongs.',
    ],
    patterns: [
      [/\bfix(?:ing|ed|es)?\b/, 2],
      [/\bwrong\b/, 1],
      [/\bmistake|mistakes?\b/, 1],
      [/\btypo|typos?\b/, 1],
      [/\bsuggest(?:ion|ions|s)?\b/, 1],
      [/\bcorrect(?:ion)?\b/, 1],
      [/\bneeds? fixing\b/, 1],
      [/\bswapped\b/, 1],
    ],
  },
  {
    id: 'export',
    question: 'Can I copy or download the results?',
    answer: [
      'Yes. Copy valid copies every valid code, one per line. Download CSV saves every line — valid or not — with the decoded fields, issues, notes and the suggested fix in 14 columns.',
    ],
    patterns: [
      [/\bcopy\b/, 2],
      [/\bdownload\b/, 2],
      [/\bexport\b/, 2],
      [/\bresults?\b/, 1],
      [/\bsave\b/, 1],
      [/\bprint\b/, 1],
      [/\bshare\b/, 1],
    ],
  },
  {
    id: 'limits',
    question: 'How many codes can I check at once?',
    answer: [
      'Paste up to 600 lines (or about 30,000 characters) and results appear as you type. Larger lists still work, checked in one pass after a short pause, then shown 40 at a time.',
    ],
    patterns: [
      [/\bhow many\b/, 2],
      [/\blimit(s|ed)?\b/, 1],
      [/\blarge\b/, 1],
      [/\bbig\b/, 1],
      [/\bslow\b/, 1],
      [/\brows?\b/, 1],
      [/\bmaximum\b/, 1],
    ],
  },
];

export const FAQ_BY_ID = new Map(FAQS.map((f) => [f.id, f]));

// ---------------------------------------------------------------------------
// Code-token detection (a token counts as a CIN / LLPIN candidate)
// ---------------------------------------------------------------------------

function cleanToken(token) {
  let s = String(token).replace(/^[()\[\]{}<>"'“”‘’]+/, '');
  s = s.replace(/^[([{<\s]+/, '');
  s = s.replace(/[)\]}>.,;:!?]+$/, '');
  return s.trim();
}

function looksLikeCodeToken(token) {
  const upper = token.toUpperCase();
  const alnum = upper.replace(/[^A-Z0-9]/g, '');
  if (!alnum) return false;
  // A CIN: 21 characters starting with L or U and holding digits.
  if (alnum.length === 21 && /^[LU]/.test(alnum) && /\d/.test(alnum)) return true;
  // Close to a CIN: 14–28 characters with both letters and digits.
  if (alnum.length >= 14 && alnum.length <= 28 && /\d/.test(alnum) && /[A-Z]/.test(alnum)) return true;
  // An LLPIN, with or without its hyphen.
  if (/^[A-Z]{3}-?\d{4}$/.test(upper)) return true;
  // A wrong-but-LLPIN-ish token, e.g. AA-1234 or AAB-123.
  if (/^[A-Z]{1,4}-[A-Z0-9]{1,5}$/.test(upper)) return true;
  // A wrong-but-LLPIN-ish token without a hyphen, e.g. AAB9032.
  if (/^[A-Z]{2,4}\d{2,6}$/.test(alnum) && alnum.length >= 5 && alnum.length <= 10) return true;
  // A PAN or a GSTIN.
  if (/^[A-Z]{5}\d{4}[A-Z]$/.test(alnum)) return true;
  if (/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]{3}$/.test(alnum)) return true;
  // An eight-digit DIN.
  if (/^\d{8}$/.test(alnum)) return true;
  return false;
}

/** Pull the CIN / LLPIN tokens out of a message, line by line. */
export function findCodeTokens(input) {
  const raw = String(input ?? '');
  const lines = raw.split(/\r\n|\n|\r/);
  const tokens = [];
  const seen = new Set();
  for (const line of lines) {
    for (const tok of line.split(/[\s,;|]+/)) {
      const t = cleanToken(tok);
      if (!t || seen.has(t.toUpperCase())) continue;
      if (looksLikeCodeToken(t)) {
        seen.add(t.toUpperCase());
        tokens.push(t);
      }
    }
  }
  return tokens;
}

// ---------------------------------------------------------------------------
// FAQ matching
// ---------------------------------------------------------------------------

export function findFaq(text) {
  const trimmed = String(text ?? '').trim();
  if (!trimmed) return null;
  // Patterns are lowercase; match against a lowercased copy.
  const haystack = trimmed.toLowerCase();
  let best = null;
  let bestScore = 0;
  for (const faq of FAQS) {
    let s = 0;
    for (const [re, weight] of faq.patterns) {
      if (re.test(haystack)) s += weight;
    }
    if (s > bestScore) {
      best = faq;
      bestScore = s;
    }
  }
  return bestScore >= 2 ? best : null;
}

// ---------------------------------------------------------------------------
// Reply objects
// ---------------------------------------------------------------------------

export function chatStatusLabel(entry) {
  if (entry.status === 'valid') return 'Valid';
  if (entry.status === 'invalid') return 'Needs fixing';
  if (entry.otherType === 'pan') return 'Looks like a PAN';
  if (entry.otherType === 'gstin') return 'Looks like a GSTIN';
  if (entry.otherType === 'din') return 'Looks like a DIN';
  if (entry.otherType === 'multiple') return 'More than one ID';
  return 'Not a CIN or LLPIN';
}

/** Turn a checked entry (from checkList) into a chat-friendly plain object. */
function toChatEntry(entry) {
  return {
    line: entry.line,
    raw: entry.raw,
    status: entry.status,
    kind: entry.kind,
    otherType: entry.otherType || null,
    code: entry.code || entry.raw,
    summary: entry.summary || null,
    fields: (entry.fields || []).map((f) => ({ label: f.label, value: f.value })),
    errors: (entry.errors || []).map((e) => ({ title: e.title, message: e.message })),
    notes: (entry.notes || []).map((n) => n.text),
    suggestion: entry.suggestion || null,
  };
}

function simpleReply(intent, paragraphs, followUps) {
  return { intent, paragraphs, bullets: [], followUps: followUps || [] };
}

function greetingReply() {
  return simpleReply('greeting', [
    'Hello. Paste a CIN or LLPIN — for example L17110MH1973PLC019786 or AAB-9032 — and I’ll check it. Ask “What is an LLPIN?” or “What makes a CIN valid?” if you want to know the rules.',
  ]);
}

function thanksReply() {
  return simpleReply('thanks', ['You’re welcome. Anything else you want checked or explained?']);
}

function helpReply() {
  return simpleReply('help', [
    'I can check CINs and LLPINs (one per line is best), explain every block of a CIN, or answer questions about the format, Excel uploads and privacy.',
  ], POPULAR_QUESTIONS.slice(0, 3));
}

function fallbackReply() {
  return simpleReply('fallback', [
    'I’m a small built-in assistant, so I may not have an answer for that. I can check a code, explain a CIN, or answer questions like “What makes a CIN valid?”.',
  ], POPULAR_QUESTIONS.slice(0, 3));
}

function faqReply(faq) {
  return {
    intent: 'faq',
    faqId: faq.id,
    title: faq.question,
    paragraphs: faq.answer.filter((p) => !p.startsWith('•')),
    bullets: faq.answer.filter((p) => p.startsWith('•')),
    link: faq.link || null,
  };
}

function codeFollowUps(reply) {
  const out = [];
  const seen = new Set();
  for (const e of reply.entries) {
    if (e.status !== 'invalid') continue;
    if (e.kind === 'cin' && !seen.has('valid')) {
      seen.add('valid');
      out.push({ id: 'valid', label: 'What makes a CIN valid?' });
    }
    if (e.kind === 'llpin' && !seen.has('llpin')) {
      seen.add('llpin');
      out.push({ id: 'llpin', label: 'What is an LLPIN?' });
    }
  }
  return out;
}

function codeReply(tokens, options) {
  const limited = tokens.slice(0, MAX_CHAT_CODES);
  const truncated = tokens.length > MAX_CHAT_CODES;
  const { entries } = checkList(limited.join('\n'), options);
  const reply = {
    intent: 'code',
    codes: limited,
    truncated,
    total: limited.length,
    entries: entries.map(toChatEntry),
  };
  if (truncated) {
    reply.lead = `Showing the first ${limited.length} of ${tokens.length} codes.`;
  } else if (limited.length > 1) {
    const valid = entries.filter((e) => e.status === 'valid').length;
    const fixing = entries.length - valid;
    reply.lead = `Checked ${entries.length} codes: ${valid} valid, ${fixing} need a look.`;
  }
  reply.followUps = codeFollowUps(reply);
  return reply;
}

/** Turn a message into a reply object. options.faqId forces a specific FAQ. */
export function answer(input, options = {}) {
  const raw = String(input ?? '').trim();
  if (!raw) return fallbackReply();

  if (options.faqId) {
    const f = FAQ_BY_ID.get(options.faqId);
    if (f) return faqReply(f);
  }

  // A message that contains code-like tokens is answered with the checker's
  // verdict for those tokens, even if the message also asks a question.
  const tokens = findCodeTokens(raw);
  if (tokens.length > 0) return codeReply(tokens, options);

  const faq = findFaq(raw);
  if (faq) return faqReply(faq);

  const lower = raw.toLowerCase();
  if (/^(hi|hello|hey|hai|namaste)\b/.test(lower)) return greetingReply();
  if (/\b(thanks|thank you|thx|great|awesome|perfect|nice)\b/.test(lower)) return thanksReply();
  if (/\b(help|what can you do|how do you work|who are you|what are you)\b/.test(lower)) return helpReply();
  return fallbackReply();
}
