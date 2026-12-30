// Shared derivation + rendering for braille-first courses.
// Braille is always derived from helipad's own converters/tables:
//   ja -> assets/js/tenji.js convertTenji
//   cs/eo -> liblouis via assets/js/liblouis-wrapper.js translate
// HELIPAD_DIR defaults to the helipad root (../.. from here).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const HELIPAD_DIR = process.env.HELIPAD_DIR ||
  path.resolve(here, '../..');

const imp = (rel) => import(pathToFileURL(path.join(HELIPAD_DIR, rel)).href);
const { translate } = await imp('assets/js/liblouis-wrapper.js');
const { convertTenji } = await imp('assets/js/tenji.js');
const { formatBrf, formatUnicode } = await imp('assets/js/braille-cells.js');
const { describeCells, describePrintChar } =
  await imp('assets/js/unicode-describe.js');
export { formatBrf, formatUnicode };

// Print character Unicode names (tools/unicode-names.json, generated
// from Unicode data — see licenses/unicode-NOTICE.md).
export const UNICODE_NAMES = JSON.parse(fs.readFileSync(
  path.join(HELIPAD_DIR, 'tools/unicode-names.json'), 'utf8')).names;
export const printDescription = (ch) => describePrintChar(ch, UNICODE_NAMES);
export const cellDescriptions = (braille) => describeCells(braille, UNICODE_NAMES);

// English explanations for course books: en UEB grade 1.
export const enBraille = (text) => translate('en-ueb-g1.ctb', text);

export async function brailleFor(course, phrase) {
  const input = phrase.brailleInput || phrase.print;
  if (course.engine === 'tenji') {
    const { braille, warnings } = convertTenji(input);
    if (warnings.length) throw new Error(
      `${course.id}: tenji warnings for "${input}": ${JSON.stringify(warnings)}`);
    return braille;
  }
  return translate(course.table,
    input.replace(/[\u2010-\u2015\u2212]/g, '-'));
}

export async function cellFor(course, ch) {
  return brailleFor(course, { print: ch });
}

// Unique new print characters in a lesson, in first-use order.
export function lessonChars(lesson) {
  const seen = new Set(); const out = [];
  const texts = [...lesson.phrases, ...(lesson.dialogue || [])]
    .map((p) => p.brailleInput || p.print);
  for (const t of texts) for (const ch of t) {
    if (/[\s。、？！?!.,:;ゃゅょャュョっッ]/.test(ch)) continue; // small kana: prefix, taught in notes
    const key = ch.toLowerCase();
    if (!seen.has(key)) { seen.add(key); out.push(key); }
  }
  return out;
}

export const esc = (s) => String(s).replace(/&/g, '&amp;')
  .replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Plain-text Unicode description of every cell, in order. This is
// what breaks the impossible loop: an unfamiliar cell renders
// through the reader's current table as a wrong familiar letter,
// but this text reads correctly in the reader's own system.
export function dotsText(braille) {
  return cellDescriptions(braille);
}
