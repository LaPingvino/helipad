// Device test kit: would a full 256-byte .asc mapping work?
//
// Joop's curiosity: if the device accepts a table mapping every
// byte value to its identity dot pattern (byte = mask), then any
// 8-dot content can be preprocessed into a plain .txt + .asc pair.
// Open questions this kit settles on the real device:
//   - decimal codes in .asc accepted for all bytes?
//   - high bytes (127-255) pass through file reading?
//   - control bytes (1-8, 11, 14-25, 27-31) pass?
//   - structural bytes (NUL 0, TAB 9, LF 10, FF 12, CR 13,
//     Ctrl-Z 26) — likely structural, tested isolated and last.
//   - full 256 mapping, or 250 usable as assumed?
//
// Files (learn/courses/downloads/):
//   device-test.asc           identity table, all 256 bytes
//   device-test.txt           ANSI test book (bytes, CRLF lines)
//   device-test-checklist.txt plain-English instructions + checklist
// Labels inside the test book are English braille cells written as
// identity bytes, so they read correctly once the table is loaded.
// Test rows: label line, then the bytes in order separated by the
// full cell (byte 255), so missing/blank cells are countable.
// Structural bytes each get their own labelled line with full-cell
// markers before/after; Ctrl-Z is the very last byte of the file.
//
// Run: node tools/build-device-test.mjs [--check]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { translate } from '../assets/js/liblouis-wrapper.js';
import { ascTable, dotsOfMask } from '../assets/js/unicode8.mjs';
import { cellToBrf } from '../assets/js/braille-cells.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const downloads = path.resolve(here, '../learn/courses/downloads');
export const STRUCTURAL = [0, 9, 10, 12, 13, 26];
export const CONTROL = [];
for (let b = 1; b < 32; b++) if (!STRUCTURAL.includes(b)) CONTROL.push(b);

const identity = new Map();
for (let b = 0; b < 256; b++) identity.set(b, b); // mask -> byte

async function labelBytes(text) {
  const cells = await translate('en-ueb-g1.ctb', text);
  return [...cells].map((c) => c.codePointAt(0) - 0x2800);
}

export async function buildDeviceTest() {
  const lines = []; // arrays of bytes
  const checklist = [];
  const push = async (text) => lines.push(await labelBytes(text));
  const blank = () => lines.push([]);

  await push('device test');
  await push('load the table device-test.asc');
  await push('then open this book');
  await push('each row: label, then test cells');
  await push('separated by full cells');
  await push('report rows with missing or wrong cells');
  blank();

  const sections = [
    ['section 1 printable bytes 32 to 126',
      Array.from({ length: 95 }, (_, i) => 32 + i)],
    ['section 2 high bytes 127 to 255',
      Array.from({ length: 129 }, (_, i) => 127 + i)],
    ['section 3 control bytes', CONTROL],
  ];
  let rowNo = 0;
  for (const [title, bytes] of sections) {
    await push(title);
    blank();
    for (let i = 0; i < bytes.length; i += 16) {
      const chunk = bytes.slice(i, i + 16);
      rowNo++;
      await push(`row ${rowNo} bytes ${chunk[0]} to ${chunk.at(-1)}`);
      const row = [];
      for (const b of chunk) row.push(255, b);
      row.push(255);
      lines.push(row);
      checklist.push(
        `Row ${rowNo}: bytes ${chunk[0]}-${chunk.at(-1)} — expected dots: ` +
        chunk.map((b) => `${b}:${dotsOfMask(b) || 'blank'}`).join(' '));
      blank();
    }
  }

  await push('section 4 structural bytes');
  await push('each alone between full cells');
  await push('these may break lines or end the file');
  blank();
  const names = { 0: 'nul', 9: 'tab', 10: 'line feed', 12: 'form feed',
    13: 'carriage return', 26: 'control z end of file' };
  for (const b of [9, 10, 12, 13, 0]) {
    rowNo++;
    await push(`row ${rowNo} byte ${b} ${names[b]}`);
    lines.push([255, b, 255]);
    checklist.push(`Row ${rowNo}: byte ${b} (${names[b]}) alone between ` +
      `full cells — expected dots ${dotsOfMask(b) || 'blank'} if it passes, ` +
      'or a line/page break or nothing if structural.');
    blank();
  }
  rowNo++;
  await push(`row ${rowNo} byte 26 control z`);
  await push('last byte of the file');
  lines.push([255, 26]);
  checklist.push(`Row ${rowNo}: byte 26 (Ctrl-Z) as the last byte — ` +
    `expected dots ${dotsOfMask(26)} if it passes; if the file simply ` +
    'ends after the full cell, Ctrl-Z is structural (end of file).');

  const book = Buffer.concat(lines.flatMap((line) =>
    [Buffer.from(line), Buffer.from('\r\n')]));
  const asc = ascTable(identity);
  const checklistText = [
    'Test your device: the full 256-byte table',
    '',
    'What this settles: whether your braille reader accepts a table',
    'mapping every byte value to a dot pattern. If it does, any',
    '8-dot braille (kantenji, computer braille, mixed systems) can',
    'be prepared as a plain .txt book plus its .asc table.',
    '',
    'How to test:',
    '1. Load device-test.asc as the table on your device, the same',
    '   way you load other .asc tables.',
    '2. Open device-test.txt (the ANSI book).',
    '3. The labels are English braille. Each row label says which',
    '   byte values follow. Test cells are separated by full cells',
    '   (all eight dots), so you can count them.',
    '4. For each row below, note: all cells present and correct,',
    '   or which positions are missing, blank, or different.',
    '   Answering by row number is enough, for example:',
    '   "rows 1 to 12 fine, row 13 cells blank, row 20 breaks".',
    '',
    'Sections: 1 printable bytes, 2 high bytes, 3 control bytes,',
    '4 structural bytes (NUL, TAB, line feed, form feed, carriage',
    'return, Ctrl-Z) — those last ones may act as line breaks or',
    'end the file instead of showing a cell. That is expected and',
    'useful to know.',
    '',
    'Checklist (expected dot patterns per byte):',
    ...checklist,
    '',
    'Also try the candidate files (same folder). No standard 8-dot',
    'BRF exists — BANA notes eight-dot braille ASCII has never had',
    'a standard — so these are candidates to test, not promises:',
    '- device-test-eurobraille.brf / .txt: Eurobraille bytes',
    '  (German 8-dot computer braille, DIN 32982 tradition).',
    '- device-test-nabcc.brf / .brl: NABCC bytes (North American',
    '  Braille Computer Code).',
    '- device-test.pef: Portable Embosser Format (XML, Unicode',
    '  braille rows).',
    '- device-test-unicode.txt: plain Unicode braille text.',
    'Each has labelled rows: row a = blank, dot 7, dot 8, dots 7+8,',
    'a, a+7, a+8, a+7+8, full 6-dot, full 8-dot (separated by full',
    'cells); row b = alphabet a-z. (NABCC has no byte for dot 7/8',
    'alone, a+8 or the full cell: those positions are blank in',
    'that file, separated by full 6-dot cells.) For each file',
    'report: does it',
    'open at all, and do the rows show those cells?',
    '',
    'Thank you — the result decides how HELIPAD prepares 8-dot books.',
    '',
  ].join('\n');
  const feedbackText = [
    'Device test feedback:',
    '1 BRF: works / partly / no — notes:',
    '2 ANSI 256 probe: works / partly / no — rows fine / problem rows:',
    '3 Kantenji pair: works / partly / no — notes:',
    '4 Eurobraille: works / partly / no — notes:',
    '5 NABCC: works / partly / no — notes:',
    '6 PEF: works / partly / no — notes:',
    '7 Unicode braille: works / partly / no — notes:',
    '',
  ].join('\n');
  return { book, asc, checklistText, feedbackText, rowCount: rowNo,
    candidates: await candidateFiles() };
}

// --- 8-dot BRF-equivalent candidates -------------------------------
// No standard 8-dot BRF exists: BANA (2020) notes eight-dot braille
// ASCII can represent all 256 characters "although there has never
// been a standard for doing this". These files are candidates to
// try on the device, not promises: Eurobraille bytes (German 8-dot
// computer braille, DIN 32982 tradition, via liblouis
// de-de-comp8.ctb), NABCC bytes (North American Braille Computer
// Code, via liblouis en-nabcc.utb), PEF (Portable Embosser Format
// XML with Unicode braille rows) and plain Unicode braille text.
// Each carries the same labelled pattern rows incl. dots 7/8.
function tableByteForMask(tableFile) {
  const text = fs.readFileSync(path.resolve(here,
    '../vendor/liblouis/tables/' + tableFile), 'utf8');
  const byteForMask = new Map();
  for (const line of text.split('\n')) {
    const m = line.trim().match(/^sign\s+\\x([0-9a-fA-F]{4})\s+([0-8]+)(\s|#|$)/);
    if (!m) continue;
    const byte = parseInt(m[1], 16);
    if (byte > 255) continue;
    let mask = 0;
    for (const d of m[2]) if (d !== '0') mask |= 1 << (Number(d) - 1);
    // Prefer printable bytes; keep first otherwise.
    const prev = byteForMask.get(mask);
    if (prev === undefined ||
        (prev < 32 && byte >= 32 && byte < 127))
      byteForMask.set(mask, byte);
  }
  return byteForMask;
}

// Known patterns: blank, dot7, dot8, dots78, a, A (a+7), a+8,
// a+78, full 6-dot, full 8-dot, and the alphabet a-z.
export const CANDIDATE_MASKS = [0, 64, 128, 192, 1, 65, 129, 193,
  63, 255, ...'abcdefghijklmnopqrstuvwxyz'].map((m) =>
  typeof m === 'number' ? m
    : [1, 3, 9, 25, 17, 11, 27, 19, 10, 26, 5, 7, 13, 29, 21, 15,
       31, 23, 14, 30, 37, 39, 58, 45, 61, 53][m.charCodeAt(0) - 97]);

async function candidateFiles() {
  const label = async (text) => [...await translate('en-ueb-g1.ctb', text)]
    .map((c) => c.codePointAt(0) - 0x2800);
  const rows = [
    ['candidate test', null],
    ['row a dots 7 8 78', CANDIDATE_MASKS.slice(0, 10)],
    ['row b alphabet', CANDIDATE_MASKS.slice(10)],
  ];
  const out = {};
  for (const [name, table] of [['eurobraille', 'de-de-comp8.ctb'],
                               ['nabcc', 'en-nabcc.utb']]) {
    const byteForMask = tableByteForMask(table);
    const lines = [];
    for (const [title, masks] of rows) {
      // Label as print text bytes: in both encodings letters map to
      // their letter cells, so the label reads in braille.
      lines.push(Buffer.from(title + '\r\n', 'latin1'));
      if (masks) {
        // NABCC covers only 128 patterns: dot 7/8 alone, a+8 and
        // the full cell have no byte there. Those positions are
        // blank in the NABCC file (checklist says so); separator
        // falls back to the full 6-dot cell.
        const sep = byteForMask.get(255) ?? byteForMask.get(63);
        const bytes = [];
        for (const mask of masks)
          bytes.push(sep, byteForMask.get(mask) ?? 32);
        bytes.push(sep);
        lines.push(Buffer.from(bytes), Buffer.from('\r\n'));
      }
    }
    out[name] = Buffer.concat(lines);
  }
  // Unicode braille text + PEF with the same rows.
  const uniRows = [];
  for (const [title, masks] of rows) {
    uniRows.push([...await translate('en-ueb-g1.ctb', title)]
      .join(''));
    if (masks) uniRows.push(masks.map((m) =>
      '⣿' + String.fromCodePoint(0x2800 + m)).join('') + '⣿');
  }
  out.unicode = uniRows.join('\r\n') + '\r\n';
  // Native 6-dot BRF: same rows, dots 7/8 patterns omitted by
  // design (BRF cannot carry them); row a shows 6-dot patterns.
  const nativeRows = [];
  for (const [title, masks] of rows) {
    nativeRows.push([...await translate('en-ueb-g1.ctb', title)]
      .map((c) => cellToBrf(c).ch).join(''));
    if (masks) nativeRows.push(masks.filter((m) => m < 64)
      .map((m) => '=' + cellToBrf(String.fromCodePoint(0x2800 + m)).ch)
      .join('') + '=');
  }
  out.native = nativeRows.join('\r\n') + '\r\n\f';
  const escXml = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  out.pef = '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<pef xmlns="http://www.daisy.org/ns/2008/pef" version="2008-1">\n' +
    '<head><meta xmlns:dc="http://purl.org/dc/elements/1.1/">' +
    '<dc:title>HELIPAD device test candidate</dc:title>' +
    '<dc:creator>HELIPAD</dc:creator></meta></head>\n' +
    '<body><volume cols="40" rows="25" rowgap="0" duplex="false">' +
    '<section><page>\n' +
    uniRows.map((r) => `<row>${escXml(r)}</row>`).join('\n') +
    '\n</page></section></volume></body></pef>\n';
  return out;
}

const FILES = { book: 'device-test.txt', asc: 'device-test.asc',
  checklistText: 'device-test-checklist.txt',
  feedbackText: 'device-test-feedback.txt' };
const CANDIDATE_FILES = {
  eurobraille: ['device-test-eurobraille.brf', 'device-test-eurobraille.txt'],
  nabcc: ['device-test-nabcc.brf', 'device-test-nabcc.brl'],
  unicode: ['device-test-unicode.txt'],
  native: ['device-test-native.brf'],
  pef: ['device-test.pef'],
};

async function main() {
  const built = await buildDeviceTest();
  if (process.argv.includes('--check')) {
    for (const [key, name] of Object.entries(FILES)) {
      const actual = fs.readFileSync(path.join(downloads, name));
      const expected = Buffer.isBuffer(built[key])
        ? built[key] : Buffer.from(built[key]);
      if (!actual.equals(expected))
        throw new Error(`${name} differs from regenerated kit`);
    }
    // .asc format: header + 256 entries, identity mapping.
    const ascLines = built.asc.trim().split('\r\n');
    if (ascLines[0] !== 'Code Letter' || ascLines.length !== 257)
      throw new Error(`asc: ${ascLines.length} lines, want header + 256`);
    for (const [key, names] of Object.entries(CANDIDATE_FILES))
      for (const name of names) {
        const actual = fs.readFileSync(path.join(downloads, name));
        const expected = Buffer.isBuffer(built.candidates[key])
          ? built.candidates[key] : Buffer.from(built.candidates[key]);
        if (!actual.equals(expected))
          throw new Error(`${name} differs from regenerated kit`);
      }
    console.log(`device-test check: OK (${built.rowCount} rows, ` +
      `${built.book.length} book bytes, 256-entry identity table, ` +
      'eurobraille/nabcc/pef/unicode candidates)');
    return;
  }
  fs.mkdirSync(downloads, { recursive: true });
  for (const [key, name] of Object.entries(FILES))
    fs.writeFileSync(path.join(downloads, name), built[key]);
  for (const [key, names] of Object.entries(CANDIDATE_FILES))
    for (const name of names)
      fs.writeFileSync(path.join(downloads, name), built.candidates[key]);
  console.log(`device-test: ${built.rowCount} rows, ` +
    `${built.book.length} book bytes`);
  process.argv.push('--check');
  await main();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
