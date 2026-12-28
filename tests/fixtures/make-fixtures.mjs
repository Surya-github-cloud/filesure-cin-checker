// Generates the .xlsx fixtures used by tests/sheet.test.js.
// Run with: node tests/fixtures/make-fixtures.mjs
//
// The files are ordinary OOXML workbooks: [Content_Types].xml,
// _rels/.rels, xl/workbook.xml, xl/_rels/workbook.xml.rels,
// xl/sharedStrings.xml and xl/worksheets/sheet1.xml. Entries are deflated
// (like real Excel files), which exercises the DecompressionStream path.

import { writeFileSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

// ---------------------------------------------------------------------------
// Minimal ZIP writer (optionally deflated entries)
// ---------------------------------------------------------------------------

function crc32(buf) {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  let c = -1;
  for (let i = 0; i < buf.length; i += 1) c = table[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function buildZip(files) {
  const chunks = [];
  const central = [];
  let offset = 0;
  for (const file of files) {
    const nameBuf = Buffer.from(file.name, 'utf8');
    const useDeflate = file.deflate !== false;
    const data = useDeflate ? deflateRawSync(file.data) : file.data;
    const method = useDeflate ? 8 : 0;
    const crc = crc32(file.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(file.data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    chunks.push(local, nameBuf, data);

    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(20, 4);
    c.writeUInt16LE(20, 6);
    c.writeUInt16LE(0, 8);
    c.writeUInt16LE(method, 10);
    c.writeUInt16LE(0, 12);
    c.writeUInt16LE(0, 14);
    c.writeUInt32LE(crc, 16);
    c.writeUInt32LE(data.length, 20);
    c.writeUInt32LE(file.data.length, 24);
    c.writeUInt16LE(nameBuf.length, 28);
    c.writeUInt16LE(0, 30);
    c.writeUInt16LE(0, 32);
    c.writeUInt16LE(0, 34);
    c.writeUInt16LE(0, 36);
    c.writeUInt32LE(0, 38);
    c.writeUInt32LE(offset, 42);
    central.push(Buffer.concat([c, nameBuf]));
    offset += 30 + nameBuf.length + data.length;
  }
  const cd = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat([...chunks, cd, eocd]);
}

// ---------------------------------------------------------------------------
// OOXML parts
// ---------------------------------------------------------------------------

function columnLetter(index) {
  let n = index + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function cellXml(ref, cell) {
  if (cell === null || cell === undefined) return '';
  if (typeof cell === 'number') return `<c r="${ref}"><v>${cell}</v></c>`;
  if (typeof cell === 'object' && cell.s !== undefined) return `<c r="${ref}" t="s"><v>${cell.s}</v></c>`;
  if (typeof cell === 'object' && cell.inline) return `<c r="${ref}" t="inlineStr"><is><t>${cell.text}</t></is></c>`;
  if (typeof cell === 'object' && cell.b) return `<c r="${ref}" t="b"><v>${cell.value}</v></c>`;
  return '';
}

function sheetXml(rows) {
  let xml = '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>';
  rows.forEach((row, r) => {
    xml += `<row r="${r + 1}">`;
    row.forEach((cell, c) => {
      const ref = `${columnLetter(c)}${r + 1}`;
      xml += cellXml(ref, cell);
    });
    xml += '</row>';
  });
  xml += '</sheetData></worksheet>';
  return Buffer.from(xml, 'utf8');
}

function sharedStringsXml(strings) {
  const items = strings.map((s) => `<si><t>${s}</t></si>`).join('');
  return Buffer.from(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><sst count="${strings.length}" uniqueCount="${strings.length}">${items}</sst>`,
    'utf8',
  );
}

function workbookXml(sheetName) {
  return Buffer.from(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${sheetName}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'utf8',
  );
}

function workbookRelsXml() {
  return Buffer.from(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
    'utf8',
  );
}

function rootRelsXml() {
  return Buffer.from(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'utf8',
  );
}

function contentTypesXml() {
  return Buffer.from(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>`,
    'utf8',
  );
}

function makeXlsx(sheetName, rows, strings) {
  // Rows hold string values; the worksheet cells hold shared-string indices.
  const resolved = rows.map((row) => row.map((cell) => {
    if (typeof cell === 'string') return { s: strings.indexOf(cell) };
    return cell;
  }));
  const files = [
    { name: '[Content_Types].xml', data: contentTypesXml() },
    { name: '_rels/.rels', data: rootRelsXml() },
    { name: 'xl/workbook.xml', data: workbookXml(sheetName) },
    { name: 'xl/_rels/workbook.xml.rels', data: workbookRelsXml() },
    { name: 'xl/sharedStrings.xml', data: sharedStringsXml(strings) },
    { name: 'xl/worksheets/sheet1.xml', data: sheetXml(resolved) },
  ];
  return buildZip(files);
}

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const sampleStrings = [
  'Company',
  'CIN',
  'Reliance Industries Ltd',
  'Tata Sons',
  'L17110MH1973PLC019786',
  'U62011KA2026PTC123456',
  'ZZZ',
];

const sampleRows = [
  ['Company', 'CIN'],
  ['Reliance Industries Ltd', 'L17110MH1973PLC019786'],
  ['Tata Sons', 'U62011KA2026PTC123456'],
  [null, 'ZZZ'],
];

const roundedRows = [
  ['Company', 'L17110MH1973PLC019786'],
  [null, null, 1710000000000000000],
];

const sampleDir = join(root, 'tests', 'fixtures');
writeFileSync(join(sampleDir, 'sample.xlsx'), makeXlsx('Sheet1', sampleRows, sampleStrings));

writeFileSync(
  join(sampleDir, 'rounded.xlsx'),
  makeXlsx('Sheet1', roundedRows, ['Company', 'L17110MH1973PLC019786']),
);

// A fake .xls (OLE compound file) so the "save as .xlsx" path can be tested.
writeFileSync(
  join(sampleDir, 'old.xls'),
  Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.alloc(64, 0)]),
);

console.log('wrote tests/fixtures/sample.xlsx, tests/fixtures/rounded.xlsx, tests/fixtures/old.xls');
