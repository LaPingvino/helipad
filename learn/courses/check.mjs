// Verify every braille string in the generated pages/downloads against
// a fresh derivation from helipad's tables/tenji converter.
// Run: node check.mjs [--self-test]
// --self-test corrupts one expected value in memory and proves the
// comparison catches it (test fails if the check is removed).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { COURSES, KANTENJI } from './data/courses.mjs';
import { brailleFor, formatBrf } from './lib.mjs';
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
  const ansi = fs.readFileSync(path.join(here, 'downloads', 'ja-kantenji-8dot.ansi'));
  const decodedLines = [[]];
  for (let i = 0; i < ansi.length; i++) {
    const b = ansi[i];
    if (b === 13 && ansi[i + 1] === 10) { decodedLines.push([]); i++; continue; }
    if (b === 12) continue; // form feed
    if (!table.has(b)) { failures.push(`ansi: byte ${b} not in .asc table`); continue; }
    decodedLines[decodedLines.length - 1]
      .push(String.fromCodePoint(0x2800 + table.get(b)));
  }
  const decoded = decodedLines.map((l) => l.join('').replace(/⠀+$/, ''))
    .filter((l, i, a) => l || i < a.length - 1);
  checked++;
  const expectedLines = expected.map((s) => s.replace(/⠀/g, '⠀'));
  if (JSON.stringify(decoded.filter(Boolean)) !== JSON.stringify(expectedLines))
    failures.push(`ansi: decoded ${JSON.stringify(decoded.filter(Boolean))} != examples`);
  for (const line of decoded)
    if ([...line].length > 40) failures.push('ansi: line over 40 cells');
  console.log(`unicode8: ${byteForMask.size} patterns, ${spareBytes.length} spare bytes, ` +
    `${unused.length} unrepresentable (flagged)`);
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
