// Drag-and-drop / browse upload for Excel (.xlsx) and CSV files.
//
// Reads the file in the browser (see sheet.js), picks the column that holds
// CINs / LLPINs, puts the values in the existing textarea — one per line — and
// fires the normal `input` event. Everything after that (checking, summary,
// filters, "Use this", Copy valid, Download CSV) is the existing app, untouched.

import { readWorkbook, extractCodes, candidateLabel, SheetError, LIMITS, MESSAGES } from './sheet.js';
import { escapeHtml } from './util.js';

const els = {
  input: document.getElementById('input'),
  panel: document.querySelector('.input-panel'),
  dropzone: document.getElementById('dropzone'),
  file: document.getElementById('file-input'),
  status: document.getElementById('import-status'),
  announce: document.getElementById('import-announce'),
};

const ICONS = {
  ok: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="m3.2 8.3 3.1 3.1 6.5-7" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  alert:
    '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M8 2.2 14.4 13.4H1.6L8 2.2Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M8 6.3v3.2M8 11.5v.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
  spinner:
    '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" class="import-spin"><path d="M8 1.8a6.2 6.2 0 1 0 6.2 6.2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
};

const state = {
  busy: false,
  importing: false, // true while we ourselves fire `input`
  undoText: null, // textarea contents before the current file was imported
  candidates: null, // every plausible column / sheet in the current file
  current: 0, // index of the candidate on screen
  fileName: '',
};

function announce(message) {
  if (els.announce) els.announce.textContent = message;
}

function plural(n, one, many = `${one}s`) {
  return n === 1 ? one : many;
}

// ---------------------------------------------------------------------------
// The status panel under the drop zone
// ---------------------------------------------------------------------------

function showStatus(kind, html) {
  els.status.className = `import-status is-${kind}`;
  els.status.innerHTML = html;
  els.status.hidden = false;
}

function showReading(fileName) {
  showStatus(
    'reading',
    `<div class="import-row">
      <span class="import-badge import-badge-quiet" aria-hidden="true">${ICONS.spinner}</span>
      <p class="import-text">Reading <strong>${escapeHtml(fileName)}</strong>…</p>
    </div>`,
  );
  announce(`Reading ${fileName}.`);
}

function showError(message) {
  state.undoText = null;
  state.candidates = null;
  state.fileName = '';
  showStatus(
    'error',
    `<div class="import-row">
      <span class="import-badge import-badge-error" aria-hidden="true">${ICONS.alert}</span>
      <p class="import-text">${escapeHtml(message)}</p>
    </div>
    <div class="import-actions">
      <button type="button" class="btn btn-ghost btn-sm import-dismiss" data-import-action="dismiss">Dismiss</button>
    </div>`,
  );
  announce(`Upload problem: ${message}`);
}

function showImported(candidate) {
  const n = candidate.count;
  const notes = [];
  if (candidate.skippedHeader > 0) {
    notes.push(
      `Skipped ${candidate.skippedHeader} header ${plural(candidate.skippedHeader, 'row')}${candidate.headerText ? ` (“${escapeHtml(candidate.headerText)}”)` : ''}.`,
    );
  }

  let warning = '';
  if (candidate.roundedCount > 0) {
    const samples = candidate.roundedSamples.map((s) => `<code>${escapeHtml(s)}</code>`).join(', ');
    warning = `<p class="import-warn">${ICONS.alert}<span>${candidate.roundedCount} ${plural(candidate.roundedCount, 'cell looks', 'cells look')} like an Excel-rounded number (${samples}). Codes with letters aren’t affected; pure numbers may be inexact.</span></p>`;
  }

  const actions = [];
  if (state.candidates.length > 1) {
    const options = state.candidates
      .map(
        (c, i) =>
          `<option value="${i}"${i === state.current ? ' selected' : ''}>${escapeHtml(candidateLabel(c))}</option>`,
      )
      .join('');
    actions.push(
      `<select class="import-select" id="import-column" aria-label="Change sheet or column to import">${options}</select>`,
    );
  }
  actions.push(
    `<button type="button" class="btn btn-ghost btn-sm import-undo" data-import-action="undo" title="Put back the text that was in the box before this import">Undo</button>`,
  );

  showStatus(
    'ok',
    `<div class="import-row">
      <span class="import-badge import-badge-ok" aria-hidden="true">${ICONS.ok}</span>
      <p class="import-text"><strong>Imported ${n} ${plural(n, 'code')}</strong> from file <span class="import-where">· ${escapeHtml(candidate.sheetName)} · column ${escapeHtml(candidate.columnLetter)}</span></p>
    </div>
    ${notes.length ? `<p class="import-sub">${notes.join(' ')}</p>` : ''}
    ${warning}
    <div class="import-actions">${actions.join('')}</div>`,
  );
}

function clearStatus() {
  state.undoText = null;
  state.candidates = null;
  state.current = 0;
  state.fileName = '';
  els.status.hidden = true;
  els.status.innerHTML = '';
  els.status.className = 'import-status';
}

// ---------------------------------------------------------------------------
// Filling the textarea
// ---------------------------------------------------------------------------

/** Set the textarea the same way a paste would, so app.js runs its normal check. */
function setInputText(text) {
  els.input.value = text;
  state.importing = true;
  try {
    els.input.dispatchEvent(new Event('input', { bubbles: true }));
  } finally {
    state.importing = false;
  }
}

function applyCandidate(index) {
  const candidate = state.candidates && state.candidates[index];
  if (!candidate) return;
  state.current = index;
  setInputText(candidate.codes.join('\n'));
  showImported(candidate);
  const n = candidate.count;
  announce(
    `Imported ${n} ${plural(n, 'code')} from file · ${candidate.sheetName} · column ${candidate.columnLetter}.${candidate.skippedHeader ? ` Skipped ${candidate.skippedHeader} header ${plural(candidate.skippedHeader, 'row')}.` : ''}`,
  );
}

function undoImport() {
  const previous = state.undoText ?? '';
  clearStatus();
  setInputText(previous);
  els.input.focus({ preventScroll: true });
  els.input.setSelectionRange(previous.length, previous.length);
  announce(
    previous.trim()
      ? 'Import undone. The text that was in the box before is back.'
      : 'Import undone. The box is empty again.',
  );
}

// ---------------------------------------------------------------------------
// Reading a file
// ---------------------------------------------------------------------------

function setBusy(busy) {
  state.busy = busy;
  if (els.dropzone) {
    els.dropzone.classList.toggle('is-busy', busy);
    els.dropzone.setAttribute('aria-busy', String(busy));
  }
}

/** Friendly name check before we read bytes: .xlsx and .csv only. */
function precheckName(fileName) {
  const lower = String(fileName || '').toLowerCase();
  if (lower.endsWith('.xlsx') || lower.endsWith('.csv')) return null;
  if (lower.endsWith('.xls')) return new SheetError(MESSAGES.oldFormat, 'xls');
  return new SheetError(MESSAGES.notExcel, 'not-excel');
}

async function importFile(file) {
  if (!file || state.busy) return;
  const nameProblem = precheckName(file.name);
  if (nameProblem) {
    showError(nameProblem.message);
    return;
  }
  if (file.size === 0) {
    showError(MESSAGES.empty);
    return;
  }
  if (file.size > LIMITS.maxFileBytes) {
    showError(MESSAGES.tooBig);
    return;
  }

  setBusy(true);
  showReading(file.name);
  try {
    const buffer = await file.arrayBuffer();
    const workbook = await readWorkbook(file.name, buffer);
    const extracted = extractCodes(workbook.sheets);
    if (!extracted) throw new SheetError(MESSAGES.noCodes, 'no-codes');

    state.fileName = file.name;
    state.candidates = extracted.candidates;
    state.undoText = els.input.value;
    applyCandidate(0);
  } catch (err) {
    if (err instanceof SheetError) showError(err.message);
    else showError('Something went wrong while reading that file. Try saving it again as .xlsx or .csv.');
  } finally {
    setBusy(false);
  }
}

// ---------------------------------------------------------------------------
// Wiring
// ---------------------------------------------------------------------------

function init() {
  if (!els.input || !els.dropzone || !els.file || !els.status) return;

  const openPicker = () => {
    if (state.busy) return;
    els.file.click();
  };

  els.dropzone.addEventListener('click', openPicker);
  els.dropzone.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openPicker();
    }
  });

  els.file.addEventListener('change', () => {
    const file = els.file.files && els.file.files[0];
    // Reset so choosing the same file again still fires `change`.
    els.file.value = '';
    if (file) importFile(file);
  });

  // Status panel: Undo, Dismiss and the column / sheet picker.
  els.status.addEventListener('click', (event) => {
    const action = event.target.closest('[data-import-action]');
    if (!action) return;
    if (action.dataset.importAction === 'undo') undoImport();
    else if (action.dataset.importAction === 'dismiss') clearStatus();
  });
  els.status.addEventListener('change', (event) => {
    const select = event.target.closest('.import-select');
    if (select) applyCandidate(Number(select.value));
  });

  // Dragging files anywhere over the page: highlight the input panel and take
  // the drop, so a slightly-off drop never makes the browser navigate away.
  let dragDepth = 0;
  const hasFiles = (event) => {
    const dt = event.dataTransfer;
    if (!dt) return false;
    return Array.from(dt.types || []).includes('Files');
  };
  const setDragging = (on) => {
    if (els.panel) els.panel.classList.toggle('is-dragging', on);
  };
  window.addEventListener('dragenter', (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dragDepth += 1;
    setDragging(true);
  });
  window.addEventListener('dragover', (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
  });
  window.addEventListener('dragleave', (event) => {
    if (!hasFiles(event)) return;
    // relatedTarget is null when the pointer leaves the window entirely.
    if (!event.relatedTarget) {
      dragDepth = 0;
      setDragging(false);
      return;
    }
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) setDragging(false);
  });
  window.addEventListener('drop', (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dragDepth = 0;
    setDragging(false);
    const files = event.dataTransfer && event.dataTransfer.files;
    if (files && files.length) importFile(files[0]);
  });
  window.addEventListener('dragend', () => {
    dragDepth = 0;
    setDragging(false);
  });

  // A manual edit (typing, pasting, Clear, "Try an example") means the import
  // banner and its Undo no longer describe what is in the box.
  els.input.addEventListener('input', () => {
    if (state.importing) return;
    if (!els.status.hidden) clearStatus();
  });
  document.getElementById('clear-btn')?.addEventListener('click', () => {
    if (!els.status.hidden) clearStatus();
  });
  document.getElementById('sample-btn')?.addEventListener('click', () => {
    if (!els.status.hidden) clearStatus();
  });
}

init();
