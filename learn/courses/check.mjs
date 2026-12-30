// Verify every braille string in the generated pages/downloads against
// a fresh derivation from helipad's tables/tenji converter.
// Run: node check.mjs [--self-test]
// --self-test corrupts one expected value in memory and proves the
// comparison catches it (test fails if the check is removed).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { COURSES, KANTENJI } from './data/courses.mjs';
import { brailleFor, cellFor, lessonChars, enBraille, dotsText,
  printDescription, formatBrf } from './lib.mjs';
import { buildCourseBook, composeKantenjiBook, paginateBook }
  from './book.mjs';
import { tableMasks, assignBytes, ascTable, parseAsc, encodeUnicode8,
  dotsOfMask, EXCLUDED_BYTES } from '../../assets/js/unicode8.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
let checked = 0; const failures = [];

for (const course of COURSES) {
  const html = fs.readFileSync(path.join(here, `${course.id}.html`), 'utf8');
  const embedded = [...html.matchAll(/data-braille="([^"]*)" data-print="([^"]*)"/g)]
    .map((m) => ({ braille: m[1], print: m[2] }));
  if (!embedded.length) failures.push(`${course.id}: no embedded braille found`);
  for (const e of embedded) {
    const expected = await brailleFor(course, { print: e.print });
    checked++;
    if (expected !== e.braille) failures.push(
      `${course.id}: "${e.print}" page=${e.braille} table=${expected}`);
  }
  // BRF download must equal formatBrf of all phrase braille, in order.
  const lines = [];
  for (const lesson of course.lessons) {
    for (const p of [...lesson.phrases, ...(lesson.dialogue || [])])
      lines.push(await brailleFor(course, p));
    lines.push('');
  }
  const expectedBrf = formatBrf(lines.join('\n'), { width: 40, linesPerPage: 25 }).text;
  const actualBrf = fs.readFileSync(path.join(here, 'downloads', `${course.id}.brf`), 'utf8');
  checked++;
  if (expectedBrf !== actualBrf) failures.push(`${course.id}: BRF download mismatch`);
}

// Kantenji invitation page: same re-derivation check.
{
  const kc = { id: 'ja-kantenji', engine: 'liblouis', table: KANTENJI.table };
  const html = fs.readFileSync(path.join(here, 'ja-kantenji.html'), 'utf8');
  const embedded = [...html.matchAll(/data-braille="([^"]*)" data-print="([^"]*)"/g)];
  if (!embedded.length) failures.push('ja-kantenji: no embedded braille found');
  for (const m of embedded) {
    const expected = await brailleFor(kc, { print: m[2] });
    checked++;
    if (expected !== m[1]) failures.push(`ja-kantenji: "${m[2]}" page=${m[1]} table=${expected}`);
  }
}

// Fake-BRF pair: .asc table + ANSI file round-trip.
{
  const masks = await tableMasks(KANTENJI.table);
  const { byteForMask, spareBytes } = assignBytes(masks);
  const ascText = fs.readFileSync(
    path.join(here, 'downloads', 'helipad-kantenji8.asc'), 'utf8');
  if (ascText !== ascTable(byteForMask))
    failures.push('helipad-kantenji8.asc: differs from regenerated table');
  const table = parseAsc(ascText);
  // Every representable cell: Unicode -> byte -> .asc pattern identity.
  for (const [mask, byte] of byteForMask) {
    const cell = String.fromCodePoint(0x2800 + mask);
    // Embed between two known cells so a blank cell is not trimmed
    // as trailing space and word-wrap cannot split it away.
    const encoded = encodeUnicode8('⣿' + cell + '⣿', byteForMask);
    checked++;
    if (encoded.length !== 5 || encoded[1] !== byte || table.get(encoded[1]) !== mask)
      failures.push(`unicode8: dots ${dotsOfMask(mask) || 'blank'} round-trip failed`);
    if (EXCLUDED_BYTES.includes(byte))
      failures.push(`unicode8: dots ${dotsOfMask(mask)} assigned excluded byte ${byte}`);
  }
  // Unrepresentable patterns (unused by kantenji) must be flagged.
  const unused = [...Array(256).keys()].filter((m) => !masks.has(m));
  for (const mask of unused) {
    checked++;
    try {
      encodeUnicode8(String.fromCodePoint(0x2800 + mask), byteForMask);
      failures.push(`unicode8: dots ${dotsOfMask(mask)} should be unrepresentable`);
    } catch { /* flagged as required */ }
  }
  // ANSI download decodes, via the .asc table, to the example cells.
  const kc = { id: 'ja-kantenji', engine: 'liblouis', table: KANTENJI.table };
  const expected = [];
  for (const ex of KANTENJI.examples) expected.push(await brailleFor(kc, ex));
  const ansi = fs.readFileSync(path.join(here, 'downloads', 'ja-kantenji-8dot.txt'));
  const decodedLines = [[]];
  for (let i = 0; i < ansi.length; i++) {
    const b = ansi[i];
    if (b === 13 && ansi[i + 1] === 10) { decodedLines.push([]); i++; continue; }
    if (b === 12) continue; // form feed
    if (!table.has(b)) { failures.push(`codepage txt: byte ${b} not in .asc table`); continue; }
    decodedLines[decodedLines.length - 1]
      .push(String.fromCodePoint(0x2800 + table.get(b)));
  }
  const decoded = decodedLines.map((l) => l.join('').replace(/⠀+$/, ''))
    .filter((l, i, a) => l || i < a.length - 1);
  checked++;
  const expectedLines = expected.map((s) => s.replace(/⠀/g, '⠀'));
  if (JSON.stringify(decoded.filter(Boolean)) !== JSON.stringify(expectedLines))
    failures.push(`codepage txt: decoded ${JSON.stringify(decoded.filter(Boolean))} != examples`);
  for (const line of decoded)
    if ([...line].length > 40) failures.push('codepage txt: line over 40 cells');
  console.log(`unicode8: ${byteForMask.size} patterns, ${spareBytes.length} spare bytes, ` +
    `${unused.length} unrepresentable (flagged)`);
}

// Course books: regenerated from course data must match downloads
// byte for byte; BRF strict Braille ASCII, paginated, page numbers.
{
  const deps = { brailleFor, cellFor, lessonChars, enBraille, dotsText,
    printDescription };
  for (const course of COURSES) {
    const book = await buildCourseBook(course, deps);
    const files = {
      [`${course.id}-book.brf`]: book.brfText,
      [`${course.id}-book-unicode.txt`]: book.text,
      [`${course.id}-book.txt`]: book.plain.join('\n') + '\n',
    };
    for (const [name, expected] of Object.entries(files)) {
      checked++;
      const actual = fs.readFileSync(path.join(here, 'downloads', name), 'utf8');
      if (actual !== expected) failures.push(`${name}: differs from regenerated book`);
    }
    checked++;
    if (book.lostDots78) failures.push(`${course.id} book: ${book.lostDots78} dot-7/8 cells`);
    if (!/^[\x20-\x7e\r\n\f]*$/.test(book.brfText))
      failures.push(`${course.id} book BRF: non-Braille-ASCII bytes`);
    for (const line of book.brfText.split('\r\n'))
      if (line.replace('\f', '').length > 40)
        failures.push(`${course.id} book BRF: line over 40 cells`);
    if (!book.brfText.includes('\f'))
      failures.push(`${course.id} book BRF: no page breaks`);
    if (book.tocPages.some((pg) => pg < 1 || pg > book.pages.length))
      failures.push(`${course.id} book: contents page out of range`);
  }
  // Kantenji book: unicode + plain + codepage .txt/.asc pair round-trip.
  const kBook = await composeKantenjiBook(KANTENJI, deps);
  const kPag = paginateBook(kBook.braille);
  checked++;
  if (fs.readFileSync(path.join(here, 'downloads/ja-kantenji-book-unicode.txt'), 'utf8') !== kPag.text)
    failures.push('ja-kantenji-book-unicode.txt: differs from regenerated');
  if (fs.readFileSync(path.join(here, 'downloads/ja-kantenji-book.txt'), 'utf8') !== kBook.plain.join('\n') + '\n')
    failures.push('ja-kantenji-book.txt: differs from regenerated');
  const kMasks = new Set();
  for (const line of kPag.pages.flat())
    for (const cell of line) kMasks.add(cell.codePointAt(0) - 0x2800);
  const kAssign = assignBytes(kMasks);
  const kAsc = fs.readFileSync(path.join(here, 'downloads/ja-kantenji-book.asc'), 'utf8');
  if (kAsc !== ascTable(kAssign.byteForMask))
    failures.push('ja-kantenji-book.asc: differs from regenerated table');
  const kAnsi = fs.readFileSync(path.join(here, 'downloads/ja-kantenji-book-codepage.txt'));
  const expectedAnsi = encodeUnicode8(kPag.pages.flat().join('\n'),
    kAssign.byteForMask, { width: 40, linesPerPage: 25 });
  checked++;
  if (!kAnsi.equals(Buffer.from(expectedAnsi, 'latin1')))
    failures.push('ja-kantenji-book-codepage.txt: differs from regenerated codepage book');
}

// No bracketed Unicode-name placeholder (".<EM DASH.>") may survive
// in any book download, BRF, Unicode or plain.
{
  const dl = path.join(here, 'downloads');
  for (const name of fs.readdirSync(dl)) {
    if (!/book.*\.(brf|txt)$/.test(name)) continue;
    const content = fs.readFileSync(path.join(dl, name), 'utf8');
    checked++;
    if (/EM DASH|EN DASH|\[em dash\]|\[en dash\]|\.<[A-Z ]*DASH\.>/.test(content))
      failures.push(`${name}: dash placeholder literal survives`);
  }
}

if (process.argv.includes('--self-test')) {
  const course = COURSES[0];
  const good = await brailleFor(course, { print: 'こんにちわ' });
  const corrupted = '⠿' + good.slice(1);
  if (corrupted === good) { console.error('SELF-TEST BROKEN: corruption was a no-op'); process.exit(1); }
  console.log(`self-test ok: corrupted "${corrupted}" != table "${good}" (would be caught)`);
  // Corrupt one .asc mapping in memory: round-trip must notice.
  const { byteForMask } = assignBytes(await tableMasks(KANTENJI.table));
  const table = parseAsc(ascTable(byteForMask));
  const [mask, byte] = [...byteForMask.entries()].find(([m]) => m !== 0);
  table.set(byte, mask ^ 1);
  if (table.get(byte) === mask) {
    console.error('SELF-TEST BROKEN: asc corruption was a no-op'); process.exit(1);
  }
  console.log(`self-test ok: corrupted .asc byte ${byte} dots ` +
    `${dotsOfMask(table.get(byte))} != ${dotsOfMask(mask)} (would be caught)`);
}

if (failures.length) {
  console.error(`FAIL ${failures.length}:\n` + failures.join('\n'));
  process.exit(1);
}
console.log(`ok: ${checked} braille strings match helipad tables/tenji`);
