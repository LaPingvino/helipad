// Dot-7 diagnostic kit (fallback): first fix is the device's
// 6-dot braille option, turned on. Only if there is no such
// option, or dot 7 stays: BRF.asc loaded (or not?) and dot 7 still
// on every letter. Three variants, try in order, report which one
// removes dot 7 — each isolates one hypothesis:
//   A brf-test.txt + brf-test.asc
//     Baseline pair: .asc is a codepage that gets added to the
//     device's codepage list, then selected as the active table.
//     A checks that add-then-select was actually done (same
//     basename kept only because it is cheap and unambiguous).
//   B lower-test.txt + lower-test.asc
//     Sample with A-Z bytes lowercased + table mapping lowercase
//     (and uppercase) bytes to the same 6-dot cells, in case the
//     device adds dot 7 for uppercase bytes before table lookup
//     (capital detection no table can override).
//   C brf-letter.txt + brf-letter.asc
//     Table with literal punctuation in the Letter field instead
//     of decimal codes, in case decimal codes are rejected.
//     Space/digit bytes stay decimal (literal space is invisible,
//     literal digit reads as a decimal code).
// Every sample carries the same short labelled text; expected
// reading: exactly those lines, no dot 7 anywhere, row 2 shows
// the capital sign (dot 6) before the a.
//
// Run: node tools/build-dot7-test.mjs [--check]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { translate } from '../assets/js/liblouis-wrapper.js';
import { brfAscTable, cellToBrf } from '../assets/js/braille-cells.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const downloads = path.resolve(here, '../learn/courses/downloads');

export const SAMPLE_LINES = [
  'dot seven test',
  'row 1 hello world',
  'row 2 capital A',
  'row 3 numbers 123',
  'row 4 a, b. c; d:',
  'no dot seven here',
];

export async function buildDot7Test() {
  const brfLines = [];
  for (const line of SAMPLE_LINES) {
    const cells = await translate('en-ueb-g1.ctb', line);
    brfLines.push([...cells].map((c) => cellToBrf(c).ch).join(''));
  }
  const sample = brfLines.join('\r\n') + '\r\n\f';
  const lowerSample = sample.replace(/[A-Z]/g, (c) => c.toLowerCase());
  const checklist = [
    'Dot 7 on every letter? First check the device settings',
    'for a 6-dot braille option and turn it on, then reopen',
    'the book. On an 8-dot display this is the usual fix.',
    'If dot 7 is gone, you are done — no tests needed.',
    '',
    'No 6-dot option, or dot 7 stays? Three tests, in order.',
    '',
    'Every sample should read exactly:',
    ...SAMPLE_LINES.map((l) => '  ' + l),
    'with no dot 7 anywhere. Row 2 has the capital sign (dot 6)',
    'before the a — that one is supposed to be there.',
    '',
    'First, the basics: a .asc file is a codepage. It must be',
    'added to the device codepage list, and then selected as the',
    'active table, before opening the book. Adding alone does',
    'nothing; selecting is the step that counts.',
    '',
    'Test A — baseline pair:',
    '1. Put brf-test.txt and brf-test.asc on the device.',
    '2. Add brf-test.asc as a codepage, then select it as the',
    '   active table (ANSI/codepage mode).',
    '3. Open brf-test.txt and read the rows.',
    'If dot 7 is gone, the earlier table was added but not',
    'selected (or not added). Done — tell us "A works".',
    '',
    'Test B — lowercase bytes (only if A still shows dot 7):',
    '1. Put lower-test.txt and lower-test.asc on the device.',
    '2. Add lower-test.asc as a codepage, select it as the active',
    '   table, then open lower-test.txt.',
    'If dot 7 is gone here, the device adds dot 7 for uppercase',
    'bytes itself, before any table. Tell us "B works" — books can',
    'then be prepared lowercase for your device.',
    '',
    'Test C — literal table (only if A and B still show dot 7):',
    '1. Put brf-letter.txt and brf-letter.asc on the device.',
    '2. Add brf-letter.asc as a codepage, select it as the active',
    '   table, then open brf-letter.txt.',
    'This table writes punctuation as literal characters instead',
    'of decimal codes. If dot 7 is gone, decimal codes were the',
    'problem. Tell us "C works".',
    '',
    'If none removes dot 7, tell us that too, and whether the rows',
    'otherwise read correctly — that narrows it down further.',
    '',
  ].join('\n');
  return {
    'brf-test.txt': sample,
    'brf-test.asc': brfAscTable(),
    'lower-test.txt': lowerSample,
    'lower-test.asc': brfAscTable({ lowercase: true }),
    'brf-letter.txt': sample,
    'brf-letter.asc': brfAscTable({ literal: true }),
    'dot7-checklist.txt': checklist,
  };
}

async function main() {
  const files = await buildDot7Test();
  if (process.argv.includes('--check')) {
    for (const [name, expected] of Object.entries(files)) {
      const actual = fs.readFileSync(path.join(downloads, name), 'utf8');
      if (actual !== expected)
        throw new Error(`${name} differs from regenerated kit`);
    }
    // Invariants the diagnosis depends on.
    if (files['brf-test.asc'] !== fs.readFileSync(
        path.resolve(here, '../BRF.asc'), 'utf8'))
      throw new Error('brf-test.asc must equal BRF.asc');
    if (/[A-Z]/.test(files['lower-test.txt']))
      throw new Error('lower-test.txt still has uppercase bytes');
    if (files['lower-test.txt'].toUpperCase() !==
        files['brf-test.txt'].toUpperCase())
      throw new Error('lower sample differs from sample beyond case');
    const rows = (t) => t.trim().split('\r\n').slice(1);
    if (rows(files['brf-test.asc']).length !== 64)
      throw new Error('brf-test.asc must have 64 rows');
    if (rows(files['lower-test.asc']).length !== 90)
      throw new Error('lower-test.asc must have 64 + 26 rows');
    if (rows(files['brf-letter.asc']).some((r) => {
        const letter = r.split(' ').at(-1);
        return /^[0-9]+$/.test(letter) &&
          letter !== '32' && !(Number(letter) >= 48 && Number(letter) <= 57);
      }))
      throw new Error('brf-letter.asc still has decimal punctuation');
    console.log('dot7-test check: OK (A baseline add+select, B lowercase, ' +
      'C literal table)');
    return;
  }
  fs.mkdirSync(downloads, { recursive: true });
  for (const [name, content] of Object.entries(files))
    fs.writeFileSync(path.join(downloads, name), content);
  console.log('dot7-test: wrote ' + Object.keys(files).join(', '));
  process.argv.push('--check');
  await main();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
