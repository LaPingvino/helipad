// Reality Czech braille book (COERLL / UT Austin).
//
// Source: https://realityczech.org/ unit pages 1-10, which embed
// Google Docs (vocabulary list + activity book per unit; unit 6 has
// no separate vocabulary doc). Author: Christian Hilchey, with the
// Center for Open Educational Resources and Language Learning
// (COERLL), University of Texas at Austin; US Dept. of Education
// grants P229A140005 and P229A180003 (site footer).
// Licence verified at source 2026-12-27: realityczech.org footer
// carries CC BY 4.0; COERLL's materials listing says CC-BY-SA.
// This edition is released CC BY-SA 4.0, satisfying both.
// See licenses/reality-czech-NOTICE.md.
//
// Run: node tools/build-reality-czech.mjs [--check]
// Fetches unit pages + vocabulary/activity doc text exports
// (cached in /tmp), composes preface + 10 units (vocabulary pairs
// Czech/English, activity book lines classified Czech vs English),
// Czech in cs braille grade 1 (háčky intact), English in UEB
// grade 1, mode-C switch markers =CS= / =EN=, 40x25 pagination
// with contents page numbers. Writes
// learn/courses/downloads/cs-reality-book.{brf,txt} and
// cs-reality-book-unicode.txt. Homework docs, videos, quizzes and
// images are not included (preface says so, with the source link).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { translate } from '../assets/js/liblouis-wrapper.js';
import { markerForBrf } from '../assets/js/mixed.mjs';
import { detectLatin } from '../assets/js/autosplit.mjs';
import { paginateBook, sanitizeForEn, normalizePunctuation }
  from '../learn/courses/book.mjs';
import { printDescription } from '../learn/courses/lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const downloads = path.join(root, 'learn/courses/downloads');
const CACHE = '/tmp/reality-czech-cache';
const UNIT_TITLES = [
  'Unit 1: About Yourself / O sobě',
  'Unit 2: Family and Acquaintances / Rodina a známí',
  'Unit 3: Food and Drink / Jídlo a pití',
  'Unit 4: Weather and Clothing / Počasí a oblečení',
  'Unit 5: Health / Zdraví',
  'Unit 6: Sports and Hobbies / Sport a koníčky',
  'Unit 7: Daily Schedule / Denní program',
  'Unit 8: Studies and Life in the City / Studium a život ve městě',
  'Unit 9: Holidays and Celebrations / Svátky a oslavy',
  'Unit 10: Travel and Transport / Cestování a doprava',
];

async function fetchCached(url, name) {
  fs.mkdirSync(CACHE, { recursive: true });
  const file = path.join(CACHE, name);
  if (!fs.existsSync(file)) {
    const res = await fetch(url, { signal: AbortSignal.timeout(120000) });
    if (!res.ok) throw new Error(`fetch ${url}: ${res.status}`);
    fs.writeFileSync(file, await res.text());
  }
  return fs.readFileSync(file, 'utf8');
}

const unescapeHtml = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'")
  .replace(/&nbsp;/g, ' ');

async function loadUnits() {
  const units = [];
  for (let unit = 1; unit <= 10; unit++) {
    const html = await fetchCached(
      `https://realityczech.org/unit-${unit}`, `unit-${unit}.html`);
    const docs = [];
    const seen = new Set();
    const re = /href="?https:\/\/docs\.google\.com\/document\/d\/([A-Za-z0-9_-]+)[^ >"]*"?[^>]*>(.*?)<\/a>/gs;
    for (const m of html.matchAll(re)) {
      const title = unescapeHtml(m[2].replace(/<[^>]+>/g, ' '))
        .replace(/\s+/g, ' ').trim();
      if (seen.has(m[1])) continue;
      seen.add(m[1]);
      docs.push({ title, id: m[1] });
    }
    const vocab = docs.find((d) => /vocabulary/i.test(d.title));
    const activity = docs.find((d) => /activity book/i.test(d.title));
    if (!activity) throw new Error(`unit ${unit}: no activity book doc`);
    const get = async (doc, kind) => doc ? await fetchCached(
      `https://docs.google.com/document/export?format=txt&id=${doc.id}`,
      `unit-${unit}-${kind}.txt`) : null;
    units.push({ unit, title: UNIT_TITLES[unit - 1],
      vocabText: await get(vocab, 'vocab'),
      activityText: await get(activity, 'activity'),
      homeworkCount: docs.filter((d) => /úkol/i.test(d.title)).length });
    console.log(`unit ${unit}: vocab ${units.at(-1).vocabText?.length ?? 0} chars, ` +
      `activity ${units.at(-1).activityText.length} chars`);
  }
  return units;
}

const cache = new Map();
async function braille(table, text) {
  const key = table + '\n' + text;
  if (!cache.has(key)) cache.set(key, await translate(table, text));
  return cache.get(key);
}
const enBraille = (text) =>
  braille('en-ueb-g1.ctb', sanitizeForEn(text, printDescription));
const csBraille = (text) => braille('cs.tbl', normalizePunctuation(text));

const MARK = { cs: markerForBrf({ system: 'cs' }),
  en: markerForBrf({ system: 'en' }) };
const MARK_PLAIN = { cs: '=CS=', en: '=EN=' };
const CZECH_DIACRITICS = /[áčďéěíňóřšťúůýžÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ]/;

// Czech braille can carry English letters; English braille cannot
// carry háčky. So any line with Czech diacritics goes Czech, other
// lines follow the Latin detector with a Czech/English hint pair.
export function classifyLine(line) {
  if (CZECH_DIACRITICS.test(line)) return 'cs';
  const hints = { languages: [{ code: 'cs' }, { code: 'en' }] };
  const detected = detectLatin(line, hints);
  return detected?.code === 'cs' ? 'cs' : 'en';
}

const cleanLines = (text) => text.replace(/^\uFEFF/, '')
  .split(/\r?\n/).map((l) => l.replace(/\t/g, ' ').replace(/\s+/g, ' ').trim())
  .filter((l) => l && !/^_+$/.test(l) && l !== 'OR' ? true : l === 'OR')
  .filter((l) => !/^_+$/.test(l));

async function compose(units, tocPages = []) {
  const plain = [], brailleLines = [];
  const en = async (text) => {
    plain.push(MARK_PLAIN.en + ' ' + text);
    brailleLines.push(MARK.en + await enBraille(text));
  };
  const cs = async (text) => {
    plain.push(MARK_PLAIN.cs + ' ' + text);
    brailleLines.push(MARK.cs + await csBraille(text));
  };
  const blank = () => { plain.push(''); brailleLines.push(''); };

  await en('Reality Czech in braille');
  await en('A braille book from HELIPAD, for learning on the road.');
  await cs('Dobrý den! Vítejte v českém braillu.');
  blank();
  await en('Preface');
  await en('This is Reality Czech, the openly licensed Czech textbook by Christian Hilchey with COERLL at the University of Texas at Austin, set in braille: ten units, each with its vocabulary list and activity book. Czech is in Czech braille grade 1, with every háček and čárka in its own cell. English explanations are in English braille, UEB grade 1. Switch markers tell you which system follows: =CS= for Czech, =EN= for English. Lines mixing both follow the Czech marker when they contain Czech letters, because Czech braille can carry English words but not the other way round.');
  await en('Not included: the homework documents, interview videos, quizzes and images of the online curriculum. They live at realityczech.org, unit by unit. This book is the reading and study core for the road.');
  await en('Attribution and licence: Reality Czech by Christian Hilchey, Center for Open Educational Resources and Language Learning (COERLL), University of Texas at Austin, https://realityczech.org/, developed under US Department of Education grants P229A140005 and P229A180003. The site carries a Creative Commons Attribution 4.0 licence; COERLL lists the materials as CC BY-SA. This braille edition is released under CC BY-SA 4.0, satisfying both. Source fetched 2026-12-27.');
  blank();
  await en('Contents');
  units.forEach((u, i) =>
    plain.push(`${MARK_PLAIN.en} page ${tocPages[i] ?? 1}: ${u.title}`));
  for (let i = 0; i < units.length; i++)
    brailleLines.push(MARK.en + await enBraille(
      `page ${tocPages[i] ?? 1}: ${units[i].title}`));
  blank();

  const headingLineIdx = [];
  for (const u of units) {
    blank();
    headingLineIdx.push(brailleLines.length);
    await en(u.title);
    blank();
    if (u.vocabText) {
      await en('Vocabulary');
      const lines = u.vocabText.replace(/^\uFEFF/, '').split(/\r?\n/);
      // Vocabulary docs are tab-separated Czech / English pairs,
      // sometimes split across lines; pair consecutive non-empty
      // cells in order after the header rows.
      const cells = [];
      for (const line of lines)
        for (const cell of line.split('\t')) {
          const t = cell.replace(/\s+/g, ' ').trim();
          if (t) cells.push(t);
        }
      let start = cells.findIndex((c) => /^Czech$/i.test(c));
      start = start >= 0 ? start + 2 : 0; // skip Czech/English header
      for (let i = start; i + 1 < cells.length; i += 2) {
        await cs(cells[i]);
        await en(cells[i + 1]);
      }
      blank();
    }
    await en('Activity book');
    for (const line of cleanLines(u.activityText)) {
      if (classifyLine(line) === 'cs') await cs(line);
      else await en(line);
    }
    blank();
  }
  await en('End of book. Generated by HELIPAD from Reality Czech (CC BY-SA 4.0 edition). Let your braille take off straight up!');
  return { plain, braille: brailleLines, headingLineIdx };
}

async function buildBook(units) {
  let toc = units.map(() => 1);
  for (let iter = 0; iter < 5; iter++) {
    const { plain, braille: lines, headingLineIdx } =
      await compose(units, toc);
    const paginated = paginateBook(lines);
    // True heading pages from logical line indices: count wrapped
    // lines before each heading (24 content lines per page).
    const { wrapBraille } = await import('../assets/js/braille-cells.js');
    const wrappedBefore = [0];
    for (const line of lines)
      wrappedBefore.push(wrappedBefore.at(-1) +
        (line === '' ? 1 : wrapBraille(line, 40).length));
    const found = headingLineIdx.map((idx) =>
      Math.floor(wrappedBefore[idx] / 24) + 1);
    if (JSON.stringify(found) === JSON.stringify(toc))
      return { plain, toc, ...paginated };
    toc = found;
  }
  throw new Error('contents page numbers did not settle');
}

function checkDownloads() {
  const failures = [];
  const brf = fs.readFileSync(path.join(downloads, 'cs-reality-book.brf'), 'utf8');
  const uni = fs.readFileSync(path.join(downloads, 'cs-reality-book-unicode.txt'), 'utf8');
  const txt = fs.readFileSync(path.join(downloads, 'cs-reality-book.txt'), 'utf8');
  if (!/^[\x20-\x7e\r\n\f]*$/.test(brf)) failures.push('BRF not strict Braille ASCII');
  for (const line of brf.split(/\r\n|\f/))
    if (line.length > 40) { failures.push('BRF line over 40 cells'); break; }
  const pages = brf.split('\f').length;
  if (pages < 50) failures.push(`BRF only ${pages} pages`);
  for (const needle of ['=CS=', '=EN=', 'Reality Czech', 'Hilchey',
    'CC BY-SA', 'Unit 10', 'háček', 'Dobrý den'])
    if (!txt.includes(needle)) failures.push(`plain text missing ${needle}`);
  // Czech háčky cell check: č is dots 1-4-6 in cs.tbl.
  if (/EM DASH|EN DASH|\[em dash\]|\[en dash\]|\.<[A-Z ]*DASH\.>/.test(brf + uni + txt))
    failures.push('dash placeholder literal survives');
  if (!uni.includes('⠩')) failures.push('no č cell (dots 1-4-6) in Unicode book');
  console.log(`cs-reality-book check: ${pages} BRF pages, ` +
    `${brf.length} BRF bytes, ${uni.length} Unicode chars, ` +
    `${txt.length} plain chars`);
  if (failures.length) throw new Error(failures.join('; '));
  console.log('cs-reality-book check: OK');
}

if (process.argv.includes('--check')) {
  checkDownloads();
} else {
  const units = await loadUnits();
  const book = await buildBook(units);
  if (book.lostDots78)
    throw new Error(`BRF would lose ${book.lostDots78} dot-7/8 cells`);
  fs.mkdirSync(downloads, { recursive: true });
  fs.writeFileSync(path.join(downloads, 'cs-reality-book.brf'), book.brfText);
  fs.writeFileSync(path.join(downloads, 'cs-reality-book-unicode.txt'), book.text);
  fs.writeFileSync(path.join(downloads, 'cs-reality-book.txt'),
    book.plain.join('\n') + '\n');
  console.log(`cs-reality-book: ${book.pages.length} pages, ` +
    `unit pages ${book.toc.join(', ')}`);
  checkDownloads();
}
