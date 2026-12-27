// Regenerate tools/unicode-names.json: Unicode names for exactly the
// print characters the learning pages and courses describe.
// Names come from Python's unicodedata (the Unicode Character
// Database as shipped with Python) — never hand-typed. See
// licenses/unicode-NOTICE.md for provenance/licence.
// Run: node tools/make-unicode-names.mjs   (needs python3)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { listTables, chartChars, contractionWords, SAMPLES }
  from './generate.mjs';
import { KANA } from '../assets/js/tenji.js';
import { COURSES, KANTENJI } from '../learn/courses/data/courses.mjs';
import { lessonChars } from '../learn/courses/lib.mjs';

const root = path.dirname(fileURLToPath(import.meta.url)) + '/..';
const chars = new Set();
// Printable ASCII always (computer-braille pass-through, punctuation).
for (let cp = 0x21; cp <= 0x7e; cp++) chars.add(String.fromCodePoint(cp));
for (const table of listTables()) {
  for (const ch of chartChars(table)) chars.add(ch);
  for (const word of contractionWords(table.file))
    for (const ch of word) chars.add(ch);
}
for (const sample of Object.values(SAMPLES))
  for (const ch of sample) chars.add(ch);
for (const kana of Object.keys(KANA)) chars.add(kana);
const addText = (t) => { if (t) for (const ch of t) chars.add(ch); };
for (const course of COURSES) {
  for (const lesson of course.lessons) {
    for (const ch of lessonChars(lesson)) chars.add(ch);
    for (const p of [...lesson.phrases, ...(lesson.dialogue || [])]) {
      addText(p.print); addText(p.brailleInput);
    }
    if (lesson.exercise) {
      addText(lesson.exercise.answerPrint);
      addText(lesson.exercise.answerBrailleInput);
    }
  }
}
for (const ex of KANTENJI.examples) addText(ex.print);

const wanted = [...chars].filter((c) => {
  const cp = c.codePointAt(0);
  return cp > 0x20 && cp !== 0x7f && !(cp >= 0x2800 && cp <= 0x28ff) &&
    !(cp >= 0xe000 && cp <= 0xf8ff);
}).sort((a, b) => a.codePointAt(0) - b.codePointAt(0));

const py = spawnSync('python3', ['-c', `
import sys, json, unicodedata
chars = json.load(sys.stdin)
names = {}
missing = []
for ch in chars:
    name = unicodedata.name(ch, None)
    if name:
        names[f"{ord(ch):04X}"] = name
    else:
        missing.append(f"U+{ord(ch):04X}")
json.dump({"unicodeVersion": unicodedata.unidata_version,
           "names": names, "missing": missing}, sys.stdout)
`], { input: JSON.stringify(wanted), encoding: 'utf8' });
if (py.status !== 0) {
  console.error('python3 unicodedata failed:', py.stderr);
  process.exit(1);
}
const { unicodeVersion, names, missing } = JSON.parse(py.stdout);
const out = {
  source: `Unicode Character Database ${unicodeVersion} via Python unicodedata; ` +
    'names for print characters described on HELIPAD learning pages. ' +
    'See licenses/unicode-NOTICE.md.',
  unicodeVersion,
  names,
};
fs.writeFileSync(path.join(root, 'tools/unicode-names.json'),
  JSON.stringify(out, null, 1) + '\n');
console.log(`unicode-names.json: ${Object.keys(names).length} names ` +
  `(Unicode ${unicodeVersion}), ${missing.length} unnamed: ${missing.join(' ')}`);
