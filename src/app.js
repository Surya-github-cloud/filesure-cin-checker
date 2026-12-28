// Page controller: reads the textarea, asks the checker for results, and
// renders the summary, result cards, CSV download and one-click fixes.
//
// All checking logic lives in checker.js / cin.js / llpin.js, with no DOM
// access, so it can be unit-tested in Node.

import { checkList } from './checker.js';
import { escapeHtml } from './util.js';
import { resolveCompanyType } from './data/company-types.js';

// A deliberate mix: valid codes, a legacy state code, a lowercase paste and
// the slips people actually make.
const SAMPLE_LINES = [
  'L17110MH1973PLC019786',
  'U62011KA2026PTC123456',
  'l85110ka1981plc013115',
  'U40102OR2004SGC007553',
  'AAB-9032',
  'L17110XX1973PLC019786',
  'U62011KA2040PTC123456',
  'U62011KA2024PVT123456',
  'AAB9032',
  'U72900DL2021OPC12345',
  'ABCDE1234F',
];
const SAMPLE = SAMPLE_LINES.join('\n');

const INITIAL_VISIBLE = 40;
const VISIBLE_STEP = 40;
const BUSY_AFTER_CHARS = 30000;
const BUSY_AFTER_LINES = 600;

const ICONS = {
  check:
    '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="m3.2 8.3 3.1 3.1 6.5-7" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  fix:
    '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M2.6 8.4 6 11.8l7.4-7.6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  alert:
    '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M8 2.2 14.4 13.4H1.6L8 2.2Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M8 6.3v3.2M8 11.5v.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
  info:
    '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><circle cx="8" cy="8" r="6.4" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 7.2v3.6M8 4.8v.2" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
};

const els = {
  input: document.getElementById('input'),
  inputCount: document.getElementById('input-count'),
  sampleBtn: document.getElementById('sample-btn'),
  sampleBtnText: document.getElementById('sample-btn-text'),
  clearBtn: document.getElementById('clear-btn'),
  empty: document.getElementById('results-empty'),
  body: document.getElementById('results-body'),
  summary: document.getElementById('summary'),
  filters: document.getElementById('filters'),
  list: document.getElementById('results-list'),
  moreWrap: document.getElementById('more-wrap'),
  copyBtn: document.getElementById('copy-btn'),
  copyBtnText: document.getElementById('copy-btn-text'),
  csvBtn: document.getElementById('csv-btn'),
};

const state = {
  entries: [],
  summary: { total: 0, valid: 0, invalid: 0, other: 0, validCompanies: 0, validLlps: 0, duplicates: 0 },
  filter: 'all',
  visible: INITIAL_VISIBLE,
  timer: null,
  copyTimer: null,
};

// ---------------------------------------------------------------------------
// Filter buttons (built once so keyboard focus survives re-renders)
// ---------------------------------------------------------------------------

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'valid', label: 'Valid' },
  { key: 'fix', label: 'Needs fixing' },
];

function buildFilters() {
  els.filters.innerHTML = FILTERS.map(
    (f) =>
      `<button type="button" class="filter" data-filter="${f.key}" aria-pressed="false">${f.label} <span class="filter-count" data-count="${f.key}">0</span></button>`,
  ).join('');
}

function updateFilters() {
  const s = state.summary;
  const counts = { all: s.total, valid: s.valid, fix: s.invalid + s.other };
  for (const btn of els.filters.querySelectorAll('.filter')) {
    const key = btn.dataset.filter;
    btn.setAttribute('aria-pressed', String(state.filter === key));
    btn.querySelector('.filter-count').textContent = String(counts[key]);
  }
}

// ---------------------------------------------------------------------------
// Formatting helpers
// ---------------------------------------------------------------------------

function plural(n, one, many = `${one}s`) {
  return n === 1 ? one : many;
}

function statusLabel(entry) {
  if (entry.status === 'valid') return 'Valid';
  if (entry.status === 'invalid') return 'Needs fixing';
  if (entry.otherType === 'pan') return 'Looks like a PAN';
  if (entry.otherType === 'gstin') return 'Looks like a GSTIN';
  if (entry.otherType === 'din') return 'Looks like a DIN';
  if (entry.otherType === 'multiple') return 'More than one ID';
  return 'Not a CIN or LLPIN';
}

function badge(entry) {
  if (entry.status === 'valid') {
    return `<span class="badge badge-ok">${ICONS.check}Valid</span>`;
  }
  if (entry.status === 'invalid') {
    return `<span class="badge badge-bad">${ICONS.alert}Needs fixing</span>`;
  }
  return `<span class="badge badge-warn">${ICONS.info}${escapeHtml(statusLabel(entry))}</span>`;
}

function renderStrip(entry) {
  if (!entry.segments || entry.segments.length === 0) return '';
  const cells = entry.segments
    .map(
      (seg) => `
        <span class="seg ${seg.ok ? 'is-ok' : 'is-bad'}">
          <span class="seg-label">${escapeHtml(seg.label)}</span>
          <span class="seg-value">${escapeHtml(seg.value)}${seg.ok ? '' : '<span class="visually-hidden"> (has a problem)</span>'}</span>
        </span>`,
    )
    .join('');
  return `<div class="strip" role="group" aria-label="Code blocks">${cells}</div>`;
}

function renderNotes(entry) {
  if (!entry.notes || entry.notes.length === 0) return '';
  const items = entry.notes
    .map((n) => `<li class="note${n.part === 'duplicate' ? ' note-dup' : ''}">${escapeHtml(n.text)}</li>`)
    .join('');
  return `<ul class="notes" aria-label="Notes">${items}</ul>`;
}

function renderErrors(entry) {
  if (!entry.errors || entry.errors.length === 0) return '';
  // For "other" lines the badge already names the problem, so the message
  // stands on its own without repeating the title.
  const showTitle = entry.kind !== 'other';
  const items = entry.errors
    .map(
      (e) =>
        `<li>${showTitle ? `<span class="err-title">${escapeHtml(e.title)}</span> ` : ''}<span class="err-text">${escapeHtml(e.message)}</span></li>`,
    )
    .join('');
  return `<ul class="errors">${items}</ul>`;
}

function renderSuggestion(entry) {
  if (!entry.suggestion) return '';
  return `
    <div class="suggestion">
      <div class="suggestion-main">
        <span class="suggestion-label">Did you mean</span>
        <code class="suggestion-code">${escapeHtml(entry.suggestion)}</code>
      </div>
      <button type="button" class="btn btn-fix btn-sm" data-action="fix" data-line="${entry.line}" data-value="${escapeHtml(entry.suggestion)}" aria-label="Use suggested code ${escapeHtml(entry.suggestion)} on line ${entry.line}">Use this ${ICONS.check}</button>
    </div>`;
}

function fact(label, value, sub) {
  return `
    <div class="fact">
      <dt>${escapeHtml(label)}</dt>
      <dd>
        <span class="fact-value">${escapeHtml(value)}</span>
        ${sub ? `<span class="fact-sub">${escapeHtml(sub)}</span>` : ''}
      </dd>
    </div>`;
}

function renderFacts(entry) {
  if (entry.kind === 'cin' && entry.valid) {
    const typeField = entry.fields.find((f) => f.key === 'type');
    const industry = entry.extras.find((f) => f.key === 'industry');
    const regNo = entry.extras.find((f) => f.key === 'regNo');
    const typeSeg = entry.segments.find((s) => s.key === 'type');
    const typeInfo = typeSeg ? resolveCompanyType(typeSeg.value) : null;
    const items = [
      fact('Company type', typeField.value, typeInfo ? typeInfo.hint : ''),
      fact('Industry code', industry.value, industry.detail),
      fact('Registration no.', regNo.value, 'Serial number issued by the Registrar of Companies.'),
    ];
    return `<dl class="facts">${items.join('')}</dl>`;
  }
  if (entry.kind === 'llpin' && entry.valid) {
    const items = [
      fact('Entity type', 'Limited Liability Partnership', 'Registered under the LLP Act, 2008.'),
      fact('Listing', 'Not applicable', 'An LLP cannot be listed on a stock exchange.'),
      fact('State and year', 'Not in the code', 'An LLPIN does not encode a state or a year of incorporation.'),
    ];
    return `<dl class="facts">${items.join('')}</dl>`;
  }
  return '';
}

function renderRawCode(entry) {
  if (entry.segments && entry.segments.length > 0) return '';
  const code = entry.kind === 'other' ? entry.raw : entry.code || entry.raw;
  let meta = '';
  if (entry.kind === 'cin') {
    meta = `<span class="raw-meta">${code.length} ${plural(code.length, 'character')} · 21 needed</span>`;
  } else if (entry.kind === 'llpin') {
    meta = '<span class="raw-meta">Expected format: AAA-1234</span>';
  }
  return `<div class="raw-row"><code class="raw-code">${escapeHtml(code)}</code>${meta}</div>`;
}

function renderEntry(entry) {
  const kindChip =
    entry.kind === 'cin'
      ? '<span class="chip">CIN</span>'
      : entry.kind === 'llpin'
        ? '<span class="chip">LLPIN</span>'
        : '';
  const reading =
    entry.status === 'valid' && entry.summary
      ? `<p class="reading">${escapeHtml(entry.summary)}</p>`
      : '';

  return `
    <article class="result is-${entry.status}" data-line="${entry.line}" tabindex="-1" aria-label="Line ${entry.line}: ${escapeHtml(statusLabel(entry))}">
      <div class="result-top">
        <div class="result-tags">${badge(entry)}${kindChip}</div>
        <span class="result-line">Line ${entry.line}</span>
      </div>
      ${renderStrip(entry)}
      ${renderRawCode(entry)}
      ${reading}
      ${renderFacts(entry)}
      ${renderErrors(entry)}
      ${renderSuggestion(entry)}
      ${renderNotes(entry)}
    </article>`;
}

// ---------------------------------------------------------------------------
// Summary, filters and list rendering
// ---------------------------------------------------------------------------

function updateSummary() {
  const s = state.summary;
  const fixing = s.invalid + s.other;
  const parts = [
    `<span class="sum-total"><strong>${s.total}</strong> checked</span>`,
    '<span class="sum-dot" aria-hidden="true">·</span>',
    `<span class="sum-item sum-ok${s.valid === 0 ? ' is-zero' : ''}"><i aria-hidden="true"></i>${s.valid} valid</span>`,
    '<span class="sum-dot" aria-hidden="true">·</span>',
    `<span class="sum-item sum-fix${fixing === 0 ? ' is-zero' : ''}"><i aria-hidden="true"></i>${fixing} ${fixing === 1 ? 'needs' : 'need'} fixing</span>`,
  ];
  if (s.duplicates > 0) {
    parts.push('<span class="sum-dot" aria-hidden="true">·</span>');
    parts.push(`<span class="sum-dup">${s.duplicates} ${plural(s.duplicates, 'duplicate')}</span>`);
  }
  els.summary.innerHTML = parts.join('');
}

function filteredEntries() {
  if (state.filter === 'valid') return state.entries.filter((e) => e.status === 'valid');
  if (state.filter === 'fix') return state.entries.filter((e) => e.status !== 'valid');
  return state.entries;
}

function renderList() {
  const list = filteredEntries();
  const shown = list.slice(0, state.visible);

  if (list.length === 0) {
    let message = '';
    if (state.filter === 'valid') {
      message = `<strong>No valid codes yet.</strong><span>Fix the ones marked “Needs fixing”, or switch back to All.</span>`;
    } else if (state.filter === 'fix') {
      message = `<strong>Nothing needs fixing.</strong><span>Every code in the list is valid.</span>`;
    }
    els.list.innerHTML = `<div class="list-empty">${ICONS.info}<div>${message}</div></div>`;
  } else {
    els.list.innerHTML = shown.map(renderEntry).join('');
  }

  const hasMore = list.length > shown.length;
  if (hasMore) {
    const next = Math.min(VISIBLE_STEP, list.length - shown.length);
    els.moreWrap.hidden = false;
    els.moreWrap.innerHTML = `
      <span class="more-count">Showing ${shown.length} of ${list.length}.${state.entries.length > 500 ? ' The CSV includes every line.' : ''}</span>
      <button type="button" class="btn btn-ghost btn-sm" data-action="more">Show ${next} more</button>`;
  } else if (list.length > VISIBLE_STEP) {
    els.moreWrap.hidden = false;
    els.moreWrap.innerHTML = `<span class="more-count">Showing all ${list.length}.</span>`;
  } else {
    els.moreWrap.hidden = true;
    els.moreWrap.innerHTML = '';
  }
}

function renderChrome() {
  const raw = els.input.value;
  const hasText = raw.trim().length > 0;
  const hasEntries = state.entries.length > 0;
  const isSample = raw.trim() === SAMPLE;

  els.empty.hidden = hasEntries;
  els.body.hidden = !hasEntries;

  els.inputCount.textContent = hasEntries
    ? `${state.summary.total} ${plural(state.summary.total, 'code')}`
    : '0 codes';

  els.clearBtn.disabled = raw.length === 0;
  els.sampleBtn.disabled = isSample;
  els.sampleBtnText.textContent = isSample
    ? 'Example loaded'
    : hasText
      ? 'Load example'
      : 'Try an example';

  els.copyBtn.disabled = state.summary.valid === 0;
  els.csvBtn.disabled = state.summary.total === 0;
}

function renderAll() {
  renderChrome();
  if (state.entries.length === 0) {
    els.summary.innerHTML = '';
    els.list.innerHTML = '';
    els.moreWrap.hidden = true;
    updateFilters();
    return;
  }
  updateSummary();
  updateFilters();
  renderList();
}

// ---------------------------------------------------------------------------
// Checking
// ---------------------------------------------------------------------------

function emptySummary() {
  return { total: 0, valid: 0, invalid: 0, other: 0, validCompanies: 0, validLlps: 0, duplicates: 0 };
}

function runCheck() {
  const text = els.input.value;
  if (!text.trim()) {
    state.entries = [];
    state.summary = emptySummary();
    state.visible = INITIAL_VISIBLE;
    renderAll();
    return;
  }
  const { entries, summary } = checkList(text);
  state.entries = entries;
  state.summary = summary;
  state.visible = INITIAL_VISIBLE;
  renderAll();
}

function countLines(text) {
  if (!text) return 0;
  let n = 1;
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    if (c === 10) n += 1;
  }
  return n;
}

function onInput() {
  window.clearTimeout(state.timer);
  const text = els.input.value;
  if (text.length <= BUSY_AFTER_CHARS && countLines(text) <= BUSY_AFTER_LINES) {
    runCheck();
    return;
  }
  // Very large paste: tell the reader we are on it, let that paint, then check.
  renderChrome();
  els.inputCount.textContent = 'Checking…';
  state.timer = window.setTimeout(() => {
    window.requestAnimationFrame(() => {
      runCheck();
    });
  }, 140);
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

function setFilter(filter) {
  if (state.filter === filter) return;
  state.filter = filter;
  state.visible = INITIAL_VISIBLE;
  renderAll();
}

function showMore() {
  const before = Math.min(state.visible, filteredEntries().length);
  state.visible += VISIBLE_STEP;
  renderList();
  // Keep keyboard users in place: focus the first newly revealed card.
  const cards = els.list.querySelectorAll('.result');
  if (cards[before]) cards[before].focus({ preventScroll: false });
}

function applyFix(line, value) {
  const lines = els.input.value.split(/\r\n|\n|\r/);
  if (line < 1 || line > lines.length) return;
  lines[line - 1] = value;
  els.input.value = lines.join('\n');
  state.visible = INITIAL_VISIBLE;
  runCheck();
  window.requestAnimationFrame(() => {
    const card = els.list.querySelector(`.result[data-line="${line}"]`);
    if (card) card.focus({ preventScroll: true });
    else els.input.focus({ preventScroll: true });
  });
}

function loadSample() {
  els.input.value = SAMPLE;
  state.filter = 'all';
  state.visible = INITIAL_VISIBLE;
  runCheck();
  els.input.focus({ preventScroll: true });
  els.input.setSelectionRange(0, 0);
  els.input.scrollTop = 0;
}

function clearAll() {
  els.input.value = '';
  state.filter = 'all';
  state.visible = INITIAL_VISIBLE;
  runCheck();
  els.input.focus({ preventScroll: true });
}

function legacyCopy(text) {
  const helper = document.createElement('textarea');
  helper.value = text;
  helper.setAttribute('readonly', '');
  helper.style.position = 'fixed';
  helper.style.top = '-1000px';
  helper.style.opacity = '0';
  document.body.appendChild(helper);
  helper.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  helper.remove();
  return ok;
}

async function copyValid() {
  const codes = state.entries.filter((e) => e.status === 'valid').map((e) => e.code);
  if (codes.length === 0) return;
  let ok = false;
  try {
    await navigator.clipboard.writeText(codes.join('\n'));
    ok = true;
  } catch {
    ok = legacyCopy(codes.join('\n'));
  }
  window.clearTimeout(state.copyTimer);
  els.copyBtn.classList.toggle('is-done', ok);
  els.copyBtnText.textContent = ok
    ? `Copied ${codes.length} ${plural(codes.length, 'code')}`
    : 'Couldn’t copy';
  state.copyTimer = window.setTimeout(() => {
    els.copyBtn.classList.remove('is-done');
    els.copyBtnText.textContent = 'Copy valid';
  }, 1900);
}

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

function csvCell(value) {
  const s = value == null ? '' : String(value);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function buildCsv(entries) {
  const header = [
    'Line',
    'Input',
    'Result',
    'Type',
    'Listing',
    'State',
    'Year of incorporation',
    'Company type',
    'Industry code (NIC)',
    'Industry division',
    'Registration number',
    'Issues',
    'Notes',
    'Suggested fix',
  ];
  const rows = entries.map((e) => {
    const resultText =
      e.status === 'valid' ? 'Valid' : e.status === 'invalid' ? 'Needs fixing' : 'Not a CIN or LLPIN';
    const typeMap = {
      cin: 'Company (CIN)',
      llpin: 'LLP (LLPIN)',
      pan: 'PAN',
      gstin: 'GSTIN',
      din: 'DIN',
    };
    const typeText = e.kind === 'other' ? typeMap[e.otherType] || 'Other' : typeMap[e.kind];
    let listing = '';
    let stateName = '';
    let year = '';
    let companyType = '';
    let nic = '';
    let division = '';
    let regNo = '';
    if (e.kind === 'cin' && e.valid) {
      const f = (key) => e.fields.find((x) => x.key === key).value;
      const x = (key) => e.extras.find(y => y.key === key);
      listing = f('listing');
      stateName = f('state');
      year = f('year');
      companyType = f('type');
      nic = x('industry').value;
      division = x('industry').detail;
      regNo = x('regNo').value;
    } else if (e.kind === 'llpin' && e.valid) {
      listing = 'Not applicable (LLP)';
      stateName = 'Not in the code';
      year = 'Not in the code';
      companyType = 'Limited Liability Partnership';
      regNo = e.code;
    }
    const issues = e.errors.map((er) => `${er.title}: ${er.message}`).join(' ');
    const notes = e.notes.map((n) => n.text).join(' ');
    return [
      e.line,
      e.raw,
      resultText,
      typeText,
      listing,
      stateName,
      year,
      companyType,
      nic,
      division,
      regNo,
      issues,
      notes,
      e.suggestion || '',
    ];
  });
  return `\uFEFF${[header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

function downloadCsv() {
  if (state.entries.length === 0) return;
  const csv = buildCsv(state.entries);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const now = new Date(Date.now() + (5 * 60 + 30) * 60 * 1000);
  const stamp = now.toISOString().slice(0, 10);
  const a = document.createElement('a');
  a.href = url;
  a.download = `cin-check-${stamp}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

// ---------------------------------------------------------------------------
// Wiring
// ---------------------------------------------------------------------------

function init() {
  buildFilters();

  els.input.addEventListener('input', onInput);

  els.filters.addEventListener('click', (event) => {
    const btn = event.target.closest('.filter');
    if (btn) setFilter(btn.dataset.filter);
  });

  els.list.addEventListener('click', (event) => {
    const fix = event.target.closest('[data-action="fix"]');
    if (fix) applyFix(Number(fix.dataset.line), fix.dataset.value);
  });

  els.moreWrap.addEventListener('click', (event) => {
    if (event.target.closest('[data-action="more"]')) showMore();
  });

  els.sampleBtn.addEventListener('click', loadSample);
  els.clearBtn.addEventListener('click', clearAll);
  els.csvBtn.addEventListener('click', downloadCsv);
  els.copyBtn.addEventListener('click', copyValid);

  // A link ending in #example opens with the example list already loaded.
  if (window.location.hash === '#example' && !els.input.value) {
    els.input.value = SAMPLE;
  }

  // On a wide screen, put the cursor in the box so someone can paste straight away.
  if (window.matchMedia('(min-width: 1000px)').matches && !els.input.value) {
    els.input.focus({ preventScroll: true });
  }

  runCheck();
}

init();
