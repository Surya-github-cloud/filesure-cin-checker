// Read CINs / LLPINs out of an Excel workbook (.xlsx) or a CSV file,
// entirely in the browser or Node — no libraries, no network, no upload.
//
//   .xlsx -> unzip (ZIP central directory + DecompressionStream) -> read the
//            workbook's sheet list, shared strings and each worksheet's cells
//   .csv  -> small RFC-4180-style parser (quotes, commas, CRLF, BOM, ; / tab)
//
// Everything here is plain data in, plain data out, so the whole reader is
// unit-tested in Node against real .xlsx fixtures (tests/sheet.test.js).

export const LIMITS = {
  maxFileBytes: 5 * 1024 * 1024, // 5 MB on disk
  maxUnzippedBytes: 40 * 1024 * 1024, // 40 MB once decompressed
  maxRows: 10000,
  maxColumns: 200,
};

const mb = (bytes) => `${Math.round(bytes / (1024 * 1024))} MB`;

export const MESSAGES = {
  notExcel: 'That file isn’t an Excel workbook or CSV. Choose a .xlsx or .csv file.',
  oldFormat:
    'That’s an older Excel file (.xls), which can’t be read in the browser. Open it in Excel and use Save As → Excel Workbook (.xlsx) or CSV, then drop the new file.',
  corrupt:
    'This file looks damaged or isn’t a real Excel workbook. Open it in Excel, save it again as .xlsx or .csv, and try once more.',
  zip64:
    'This workbook uses a ZIP format we can’t open here. Open it in Excel and save it as .csv instead.',
  unsupported:
    'This browser can’t unpack Excel files. Use a current version of Chrome, Edge, Firefox or Safari, or save the sheet as CSV.',
  tooBig: `That file is larger than ${mb(LIMITS.maxFileBytes)}. Save just the column you need as CSV, or split the sheet, then try again.`,
  tooBigUnzipped: `This workbook expands to more than ${mb(LIMITS.maxUnzippedBytes)}, which is too large to check here. Save just the column you need as CSV.`,
  tooManyRows: `This sheet has more than ${LIMITS.maxRows.toLocaleString('en-IN')} rows. Split it or trim it, then try again.`,
  tooManyColumns: `This sheet has more than ${LIMITS.maxColumns} columns. Save just the column with your codes and try again.`,
  noSheets: 'This workbook has no sheets that could be read.',
  empty: 'That file is empty — there are no rows to check.',
  noCodes:
    'No CIN or LLPIN-shaped values were found in this file. Check that the sheet has codes like L17110MH1973PLC019786 or AAB-9032, and that long numbers haven’t been converted by Excel.',
};

/** An error whose message is written for the person using the checker. */
export class SheetError extends Error {
  /**
   * @param {string} message
   * @param {string} [code]
   */
  constructor(message, code = 'sheet') {
    super(message);
    this.name = 'SheetError';
    this.code = code;
  }
}

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

/** Pick the delimiter from the first non-empty line (outside quotes). */
function detectDelimiter(text) {
  const counts = { ',': 0, ';': 0, '\t': 0 };
  let inQuotes = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '"') {
      if (inQuotes && text[i + 1] === '"') i += 1;
      else inQuotes = !inQuotes;
    } else if (!inQuotes) {
      if (ch === '\n' || ch === '\r') {
        if (Object.values(counts).some((n) => n > 0)) break;
      } else if (Object.prototype.hasOwnProperty.call(counts, ch)) {
        counts[ch] += 1;
      }
    }
  }
  let best = ',';
  for (const d of [',', ';', '\t']) if (counts[d] > counts[best]) best = d;
  return best;
}

/**
 * Parse CSV / TSV text into a grid of strings.
 * Quoted fields may contain delimiters, newlines and doubled quotes.
 * @param {string} input
 * @param {{ delimiter?: string, maxRows?: number }} [options]
 * @returns {{ rows: string[][], delimiter: string }}
 */
export function parseCsv(input, options = {}) {
  let text = String(input ?? '');
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const delimiter = options.delimiter || detectDelimiter(text);
  const maxRows = options.maxRows ?? LIMITS.maxRows;
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  let i = 0;

  const endRow = () => {
    row.push(field);
    field = '';
    if (row.some((cell) => cell.trim() !== '')) {
      rows.push(row);
      if (rows.length > maxRows) throw new SheetError(MESSAGES.tooManyRows, 'too-many-rows');
    }
    row = [];
  };

  while (i < text.length) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
        } else {
          inQuotes = false;
          i += 1;
        }
      } else {
        field += ch;
        i += 1;
      }
    } else if (ch === '"' && field === '') {
      inQuotes = true;
      i += 1;
    } else if (ch === delimiter) {
      row.push(field);
      field = '';
      i += 1;
    } else if (ch === '\r' || ch === '\n') {
      i += ch === '\r' && text[i + 1] === '\n' ? 2 : 1;
      endRow();
    } else {
      field += ch;
      i += 1;
    }
  }
  if (field !== '' || row.length > 0) endRow();

  return { rows, delimiter };
}

// ---------------------------------------------------------------------------
// Rounded-number detection
// ---------------------------------------------------------------------------

/**
 * Excel stores numbers with 15 significant digits. A cell like 1.71E+20 (or a
 * 16+ digit integer in a numeric cell) has probably lost its exact value.
 * @param {string} value
 * @param {boolean} [numericCell]
 */
export function isRoundedNumber(value, numericCell = false) {
  const s = String(value ?? '').trim();
  if (!s) return false;
  if (/^-?\d+(?:\.\d+)?[eE][+-]?\d+$/.test(s)) {
    const n = Number(s);
    return Number.isFinite(n) && Math.abs(n) >= 1e15;
  }
  if (numericCell && /^-?\d{16,}$/.test(s)) return true;
  return false;
}

function collectRounded(rows, numericRows = null) {
  const found = new Set();
  for (let r = 0; r < rows.length; r += 1) {
    const row = rows[r];
    for (let c = 0; c < row.length; c += 1) {
      const numeric = numericRows ? Boolean(numericRows[r] && numericRows[r][c]) : false;
      if (isRoundedNumber(row[c], numeric)) found.add(String(row[c]).trim());
    }
  }
  return { count: found.size, samples: [...found].slice(0, 3) };
}

// ---------------------------------------------------------------------------
// ZIP (the container around an .xlsx)
// ---------------------------------------------------------------------------

const EOCD_SIG = 0x06054b50;
const CENTRAL_SIG = 0x02014b50;
const LOCAL_SIG = 0x04034b50;

function findEndOfCentralDirectory(view) {
  const min = Math.max(0, view.byteLength - 22 - 0xffff);
  for (let i = view.byteLength - 22; i >= min; i -= 1) {
    if (view.getUint32(i, true) === EOCD_SIG) return i;
  }
  return -1;
}

/** Decompress raw DEFLATE (ZIP method 8), stopping if it grows past `limit`. */
async function inflateRaw(raw, limit) {
  if (typeof DecompressionStream !== 'function') {
    throw new SheetError(MESSAGES.unsupported, 'unsupported');
  }
  let reader;
  try {
    const stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    reader = stream.getReader();
  } catch {
    throw new SheetError(MESSAGES.corrupt, 'corrupt');
  }
  const chunks = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) {
        try {
          await reader.cancel();
        } catch {
          // already closed
        }
        throw new SheetError(MESSAGES.tooBigUnzipped, 'too-big');
      }
      chunks.push(value);
    }
  } catch (err) {
    if (err instanceof SheetError) throw err;
    throw new SheetError(MESSAGES.corrupt, 'corrupt');
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

/** Read the ZIP central directory: name -> location + sizes. */
function readZipDirectory(bytes) {
  if (bytes.byteLength < 22) throw new SheetError(MESSAGES.notExcel, 'not-excel');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const eocd = findEndOfCentralDirectory(view);
  if (eocd < 0) throw new SheetError(MESSAGES.notExcel, 'not-excel');

  const count = view.getUint16(eocd + 10, true);
  const dirSize = view.getUint32(eocd + 12, true);
  const dirOffset = view.getUint32(eocd + 16, true);
  if (count === 0xffff || dirOffset === 0xffffffff || dirSize === 0xffffffff) {
    throw new SheetError(MESSAGES.zip64, 'zip64');
  }
  if (dirOffset + dirSize > bytes.byteLength) throw new SheetError(MESSAGES.corrupt, 'corrupt');

  const decoder = new TextDecoder('utf-8');
  const entries = new Map();
  let declaredTotal = 0;
  let p = dirOffset;
  for (let i = 0; i < count; i += 1) {
    if (p + 46 > bytes.byteLength || view.getUint32(p, true) !== CENTRAL_SIG) {
      throw new SheetError(MESSAGES.corrupt, 'corrupt');
    }
    const method = view.getUint16(p + 10, true);
    const compressedSize = view.getUint32(p + 20, true);
    const uncompressedSize = view.getUint32(p + 24, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const localOffset = view.getUint32(p + 42, true);
    if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff || localOffset === 0xffffffff) {
      throw new SheetError(MESSAGES.zip64, 'zip64');
    }
    if (p + 46 + nameLen > bytes.byteLength) throw new SheetError(MESSAGES.corrupt, 'corrupt');
    const name = decoder.decode(bytes.subarray(p + 46, p + 46 + nameLen)).replace(/\\/g, '/');
    declaredTotal += uncompressedSize;
    entries.set(name, { method, compressedSize, uncompressedSize, localOffset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  if (declaredTotal > LIMITS.maxUnzippedBytes) {
    throw new SheetError(MESSAGES.tooBigUnzipped, 'too-big');
  }
  return entries;
}

/** Inflate one entry of the ZIP as UTF-8 text. */
async function readZipText(bytes, entries, name) {
  const entry = entries.get(name);
  if (!entry) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const lo = entry.localOffset;
  if (lo + 30 > bytes.byteLength || view.getUint32(lo, true) !== LOCAL_SIG) {
    throw new SheetError(MESSAGES.corrupt, 'corrupt');
  }
  const nameLen = view.getUint16(lo + 26, true);
  const extraLen = view.getUint16(lo + 28, true);
  const start = lo + 30 + nameLen + extraLen;
  const end = start + entry.compressedSize;
  if (end > bytes.byteLength) throw new SheetError(MESSAGES.corrupt, 'corrupt');
  const raw = bytes.subarray(start, end);
  const limit = LIMITS.maxUnzippedBytes;

  let data;
  if (entry.method === 0) {
    if (raw.byteLength > limit) throw new SheetError(MESSAGES.tooBigUnzipped, 'too-big');
    data = raw;
  } else if (entry.method === 8) {
    data = await inflateRaw(raw, limit);
  } else {
    throw new SheetError(MESSAGES.zip64, 'zip64');
  }
  return new TextDecoder('utf-8').decode(data);
}

// ---------------------------------------------------------------------------
// XML helpers (small, forgiving, and good enough for OOXML)
// ---------------------------------------------------------------------------

/** Drop namespace prefixes from element names: <x:row> -> <row>. */
function stripNamespaces(xml) {
  return String(xml).replace(/<(\/?)[A-Za-z_][\w.-]*:/g, '<$1');
}

function decodeXml(text) {
  return String(text).replace(/&(#x[0-9a-fA-F]+|#[0-9]+|amp|lt|gt|quot|apos);/g, (match, body) => {
    switch (body) {
      case 'amp':
        return '&';
      case 'lt':
        return '<';
      case 'gt':
        return '>';
      case 'quot':
        return '"';
      case 'apos':
        return "'";
      default: {
        const code = body[1] === 'x' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
        try {
          return String.fromCodePoint(code);
        } catch {
          return match;
        }
      }
    }
  });
}

/** Read an attribute value from a tag's attribute string. */
function attr(attrs, name) {
  const match = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(attrs);
  if (!match) return null;
  return decodeXml(match[1] ?? match[2] ?? '');
}

/** Collect the text of every <t> element in a fragment. */
function textRuns(inner) {
  let out = '';
  const re = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
  let m;
  while ((m = re.exec(inner))) out += decodeXml(m[1]);
  return out;
}

function parseSharedStrings(xml) {
  const body = stripNamespaces(xml);
  const strings = [];
  const re = /<si(?:\s[^>]*)?>([\s\S]*?)<\/si>|<si\s*\/>/g;
  let m;
  while ((m = re.exec(body))) {
    // <rPh> holds phonetic hints for East Asian text; it is not cell text.
    const inner = (m[1] || '').replace(/<rPh\b[\s\S]*?<\/rPh>/g, '');
    strings.push(textRuns(inner));
  }
  return strings;
}

/** A1 -> 0, B1 -> 1, AA3 -> 26. */
function columnFromRef(ref) {
  const m = /^([A-Za-z]+)/.exec(String(ref || ''));
  if (!m) return -1;
  let n = 0;
  for (const ch of m[1].toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/** 0 -> A, 25 -> Z, 26 -> AA. */
export function columnLetter(index) {
  let n = index + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function parseWorksheet(xml, sharedStrings) {
  const body = stripNamespaces(xml);
  const rows = [];
  const numericRows = [];
  let rowCount = 0;

  const rowRe = /<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g;
  let rm;
  while ((rm = rowRe.exec(body))) {
    rowCount += 1;
    if (rowCount > LIMITS.maxRows) throw new SheetError(MESSAGES.tooManyRows, 'too-many-rows');
    const inner = rm[1] || '';
    const cells = [];
    const numeric = [];
    let nextCol = 0;

    const cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cm;
    while ((cm = cellRe.exec(inner))) {
      const attrs = cm[1] || '';
      const content = cm[2] || '';
      let col = nextCol;
      const ref = attr(attrs, 'r');
      if (ref) {
        const fromRef = columnFromRef(ref);
        if (fromRef >= 0) col = fromRef;
      }
      nextCol = col + 1;
      if (col >= LIMITS.maxColumns) {
        throw new SheetError(MESSAGES.tooManyColumns, 'too-many-columns');
      }

      const type = attr(attrs, 't') || 'n';
      let value = '';
      let isNumber = false;
      if (type === 'inlineStr') {
        const isMatch = /<is(?:\s[^>]*)?>([\s\S]*?)<\/is>/.exec(content);
        value = textRuns((isMatch ? isMatch[1] : content).replace(/<rPh\b[\s\S]*?<\/rPh>/g, ''));
      } else {
        const vMatch = /<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(content);
        const raw = vMatch ? decodeXml(vMatch[1]) : '';
        if (type === 's') {
          const idx = Number(raw);
          value = Number.isInteger(idx) && idx >= 0 && idx < sharedStrings.length ? sharedStrings[idx] : '';
        } else if (type === 'b') {
          value = raw === '1' ? 'TRUE' : raw === '0' ? 'FALSE' : raw;
        } else if (type === 'e') {
          value = raw; // #N/A, #REF! and similar error values
        } else if (type === 'str' || type === 'd') {
          value = raw;
        } else {
          value = raw;
          isNumber = raw !== '';
        }
      }

      cells[col] = value;
      numeric[col] = isNumber;
    }

    // Sparse rows arrive as arrays with holes; fill them so every column lines up.
    for (let i = 0; i < cells.length; i += 1) if (cells[i] == null) cells[i] = '';
    if (cells.some((cell) => String(cell).trim() !== '')) {
      rows.push(cells);
      numericRows.push(numeric);
    }
  }
  return { rows, numericRows };
}

/** Resolve a relationship target against the workbook's folder (xl/). */
function resolveTarget(target) {
  if (!target) return null;
  let t = String(target).replace(/\\/g, '/');
  if (t.startsWith('/')) return t.slice(1);
  const stack = [];
  for (const part of `xl/${t}`.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') stack.pop();
    else stack.push(part);
  }
  return stack.join('/');
}

/**
 * Parse the bytes of an .xlsx workbook.
 * @param {Uint8Array | ArrayBuffer} input
 * @returns {Promise<{ sheets: Array<{ name: string, rows: string[][], rounded: { count: number, samples: string[] } }> }>}
 */
export async function parseXlsx(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (typeof DecompressionStream !== 'function') {
    throw new SheetError(MESSAGES.unsupported, 'unsupported');
  }
  const entries = readZipDirectory(bytes);

  const workbookXml = await readZipText(bytes, entries, 'xl/workbook.xml');
  if (!workbookXml) throw new SheetError(MESSAGES.corrupt, 'corrupt');
  const workbook = stripNamespaces(workbookXml);
  const sheetTags = workbook.match(/<sheet\b[^>]*>/g) || [];
  if (sheetTags.length === 0) throw new SheetError(MESSAGES.noSheets, 'no-sheets');

  const relsXml = await readZipText(bytes, entries, 'xl/_rels/workbook.xml.rels');
  const rels = new Map();
  if (relsXml) {
    const body = stripNamespaces(relsXml);
    for (const tag of body.match(/<Relationship\b[^>]*>/g) || []) {
      const id = attr(tag, 'Id');
      const target = attr(tag, 'Target');
      if (id && target) rels.set(id, target);
    }
  }

  const sharedXml = await readZipText(bytes, entries, 'xl/sharedStrings.xml');
  const sharedStrings = sharedXml ? parseSharedStrings(sharedXml) : [];

  const sheets = [];
  for (let i = 0; i < sheetTags.length; i += 1) {
    const tag = sheetTags[i];
    const name = attr(tag, 'name') || `Sheet${i + 1}`;
    const relId = attr(tag, 'r:id') || attr(tag, 'id');
    const target = resolveTarget(relId ? rels.get(relId) : null) || `xl/worksheets/sheet${i + 1}.xml`;
    const xml = await readZipText(bytes, entries, target);
    if (!xml) continue; // a chart sheet or a missing part: nothing to read
    const { rows, numericRows } = parseWorksheet(xml, sharedStrings);
    sheets.push({ name, rows, rounded: collectRounded(rows, numericRows) });
  }
  if (sheets.length === 0) throw new SheetError(MESSAGES.noSheets, 'no-sheets');
  return { sheets };
}

function decodeCsvBytes(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return new TextDecoder('utf-8').decode(bytes.subarray(3));
  return new TextDecoder('utf-8').decode(bytes);
}

function baseName(fileName) {
  return String(fileName || 'CSV').replace(/\.[^.]+$/, '') || 'CSV';
}

function isOleCompoundFile(bytes) {
  return (
    bytes.length >= 8 &&
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0 &&
    bytes[4] === 0xa1 &&
    bytes[5] === 0xb1 &&
    bytes[6] === 0x1a &&
    bytes[7] === 0xe1
  );
}

function isZip(bytes) {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 0x03 || bytes[2] === 0x05);
}

/**
 * Read an uploaded file's bytes as a workbook ({ kind: 'xlsx' | 'csv', sheets }).
 * @param {string} fileName
 * @param {Uint8Array | ArrayBuffer} input
 */
export async function readWorkbook(fileName, input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const name = String(fileName || '').toLowerCase();

  if (bytes.byteLength === 0) throw new SheetError(MESSAGES.empty, 'empty');
  if (bytes.byteLength > LIMITS.maxFileBytes) throw new SheetError(MESSAGES.tooBig, 'too-big');

  if (/\.(csv|tsv|txt)$/.test(name)) {
    const text = decodeCsvBytes(bytes);
    const { rows } = parseCsv(text);
    if (rows.length === 0) throw new SheetError(MESSAGES.empty, 'empty');
    return { kind: 'csv', sheets: [{ name: baseName(fileName), rows, rounded: collectRounded(rows) }] };
  }

  // .xls is the old binary format (an OLE compound file); .xlsx is a ZIP.
  if (/\.xls$/.test(name) || isOleCompoundFile(bytes)) {
    throw new SheetError(MESSAGES.oldFormat, 'xls');
  }
  if (!isZip(bytes)) throw new SheetError(MESSAGES.notExcel, 'not-excel');

  const { sheets } = await parseXlsx(bytes);
  return { kind: 'xlsx', sheets };
}

// ---------------------------------------------------------------------------
// Choosing the column of codes
// ---------------------------------------------------------------------------

function compactCell(value) {
  return String(value ?? '')
    .replace(/[\u200b-\u200d\u2060\ufeff]/g, '')
    .trim()
    .toUpperCase();
}

/**
 * Is this cell shaped like a CIN or LLPIN?
 * 'code' = right shape, 'near' = close enough to be a mistyped one, null = no.
 * @param {string} value
 * @returns {'code' | 'near' | null}
 */
export function classifyCell(value) {
  const text = compactCell(value);
  if (!text) return null;
  const compact = text.replace(/\s+/g, '').replace(/^[^A-Z0-9]+/, '').replace(/[^A-Z0-9-]+$/, '');
  const alnum = compact.replace(/[^A-Z0-9]/g, '');
  const hasDigit = /\d/.test(alnum);

  if (alnum.length === 21 && /^[LU]/.test(alnum) && hasDigit) return 'code';
  if (/^[A-Z]{3}-?\d{4}$/.test(alnum)) return 'code';
  if (alnum.length >= 14 && alnum.length <= 28 && /^[LU]/.test(alnum) && hasDigit) return 'near';
  if (/^[A-Z]{2,4}\d{2,6}$/.test(alnum) && alnum.length >= 5 && alnum.length <= 10) return 'near';
  return null;
}

/** Normalise one cell for the textarea: one line per value. */
function cellText(value) {
  return String(value ?? '')
    .replace(/\s*[\r\n]+\s*/g, ' ')
    .replace(/[\u200b-\u200d\u2060\ufeff]/g, '')
    .trim();
}

/**
 * Look at every column of every sheet, pick the ones that look like lists of
 * CINs / LLPINs, and pull out the values. The best candidate comes first.
 *
 * The column is taken from its first code-shaped cell to the bottom of the
 * sheet, including values that are not code-shaped (a mistyped code, a PAN,
 * an LLPIN without its hyphen) so the checker can report them instead of
 * silently dropping them. Anything above the first code-shaped cell is
 * treated as a header and skipped.
 *
 * @param {Array<{ name: string, rows: string[][], rounded?: { count: number, samples: string[] } }>} sheets
 * @returns {{ candidates: Array<object> } | null}
 */
export function extractCodes(sheets) {
  const candidates = [];
  for (let s = 0; s < sheets.length; s += 1) {
    const sheet = sheets[s];
    const rows = sheet.rows || [];
    let colCount = 0;
    for (const row of rows) colCount = Math.max(colCount, row.length);
    colCount = Math.min(colCount, LIMITS.maxColumns);

    for (let c = 0; c < colCount; c += 1) {
      let strong = 0;
      let near = 0;
      let firstCodeRow = -1;
      for (let r = 0; r < rows.length; r += 1) {
        const value = cellText(rows[r][c]);
        if (!value) continue;
        const kind = classifyCell(value);
        if (!kind) continue;
        if (firstCodeRow < 0) firstCodeRow = r;
        if (kind === 'code') strong += 1;
        else near += 1;
      }
      if (firstCodeRow < 0 || strong === 0) continue;

      const codes = [];
      for (let r = firstCodeRow; r < rows.length; r += 1) {
        const value = cellText(rows[r][c]);
        if (value) codes.push(value);
      }
      if (codes.length === 0) continue;

      // Non-empty cells above the first code are the header (usually one cell).
      const headerCells = [];
      for (let r = 0; r < firstCodeRow; r += 1) {
        const value = cellText(rows[r][c]);
        if (value) headerCells.push(value);
      }
      const headerText = headerCells.length ? headerCells[headerCells.length - 1] : '';
      const rounded = sheet.rounded || { count: 0, samples: [] };

      candidates.push({
        sheetIndex: s,
        sheetName: sheet.name,
        columnIndex: c,
        columnLetter: columnLetter(c),
        headerText,
        skippedHeader: headerCells.length,
        strong,
        near,
        score: strong * 3 + near,
        count: codes.length,
        codes,
        roundedCount: rounded.count,
        roundedSamples: rounded.samples,
      });
    }
  }

  if (candidates.length === 0) return null;
  candidates.sort(
    (a, b) => b.score - a.score || a.sheetIndex - b.sheetIndex || a.columnIndex - b.columnIndex,
  );
  return { candidates };
}

/**
 * One-line description of a candidate for buttons and the column picker.
 * @param {object} candidate
 */
export function candidateLabel(candidate) {
  const where = `${candidate.sheetName} · column ${candidate.columnLetter}`;
  const what = candidate.headerText ? ` (“${candidate.headerText.length > 24 ? `${candidate.headerText.slice(0, 23)}…` : candidate.headerText}”)` : '';
  return `${where}${what} — ${candidate.count} ${candidate.count === 1 ? 'line' : 'lines'}`;
}
