// Wishlist course books: Greek, Hungarian, Finnish, Icelandic, Hebrew.
// Named commercial courses (Klik sta Ellinika, MagyarOK, Suomen
// mestari, Islenska fyrir alla, Ulpan textbooks) are not openly
// licensed; these editions use the best open alternatives, verified
// at source 2026-12-27 (see licenses/wishlist-books-NOTICE.md and
// the survey update). Wikibooks text CC BY-SA (en 4.0, de 3.0);
// Ylhyra course CC0. Preface + mixed segments with =XX= switch
// markers, 40x25, BRF strict Braille ASCII + Unicode + plain text.
// Run: node tools/build-wishlist-books.mjs [--check] [book-id...]
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { translate } from '../assets/js/liblouis-wrapper.js';
import { markerForBrf } from '../assets/js/mixed.mjs';
import { detectLatin } from '../assets/js/autosplit.mjs';
import { paginateBook, sanitizeForEn, normalizePunctuation } from '../learn/courses/book.mjs';
import { printDescription } from '../learn/courses/lib.mjs';
import { wrapBraille } from '../assets/js/braille-cells.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const downloads = path.join(root, 'learn/courses/downloads');
const CACHE = '/tmp/wishlist-books-cache';
const YLHYRA_SHA = '9749e34e774ee9e1e1c43ac760fe4fc755968bd6';

async function fetchCached(url, name) {
  fs.mkdirSync(CACHE, { recursive: true });
  const hash = crypto.createHash('sha256').update(url).digest('hex').slice(0, 16);
  const file = path.join(CACHE, hash + '-' +
    name.replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 80));
  if (!fs.existsSync(file)) {
    const res = await fetch(url, { signal: AbortSignal.timeout(120000),
      headers: { 'User-Agent': 'helipad-book-builder (braille edition)' } });
    if (!res.ok) throw new Error(`fetch ${url}: ${res.status}`);
    fs.writeFileSync(file, await res.text());
  }
  return fs.readFileSync(file, 'utf8');
}

async function wikiPages(lang, titles) {
  const out = [];
  for (let i = 0; i < titles.length; i += 20) {
    const batch = titles.slice(i, i + 20);
    const url = `https://${lang}.wikibooks.org/w/api.php?action=query` +
      `&prop=revisions&rvprop=ids|content&rvslots=main&format=json` +
      `&formatversion=2&titles=${encodeURIComponent(batch.join('|'))}`;
    const data = JSON.parse(await fetchCached(url,
      `${lang}-wiki-${batch.join('_')}.json`));
    const byTitle = new Map(data.query.pages.map((p) => [p.title, p]));
    for (const title of batch) {
      const page = byTitle.get(title);
      const rev = page?.revisions?.[0];
      if (!rev) throw new Error(`wikibooks page missing: ${lang}:${title}`);
      out.push({ title, revid: rev.revid,
        text: rev.slots.main.content });
    }
  }
  return out;
}

async function wikiList(lang, prefix, filter) {
  const titles = [];
  let cont = '';
  do {
    const url = `https://${lang}.wikibooks.org/w/api.php?action=query` +
      `&list=allpages&apprefix=${encodeURIComponent(prefix)}&aplimit=500` +
      `&format=json${cont ? '&apcontinue=' + encodeURIComponent(cont) : ''}`;
    const data = JSON.parse(await fetchCached(url,
      `${lang}-list-${prefix}-${cont}.json`));
    titles.push(...data.query.allpages.map((p) => p.title));
    cont = data.continue?.apcontinue || '';
  } while (cont);
  return titles.filter(filter);
}

// Wikitext / markdown-ish source -> plain lines.
export function cleanSource(text) {
  let s = text.replace(/^---\n[\s\S]*?\n---\n/, '');
  s = s.replace(/<!--[\s\S]*?-->/g, '');
  s = s.replace(/<vocabulary>[\s\S]*?<\/vocabulary>/g, (m) =>
    'Vocabulary: ' + m.replace(/<\/?vocabulary>/g, '')
      .split('\n').map((x) => x.trim()).filter(Boolean).join(', '));
  s = s.replace(/<Conversation>([\s\S]*?)<\/Conversation>/g, '$1');
  s = s.replace(/\{\{phrase\|([^|}]*)\|([^}]*)\}\}/g, '$1 — $2');
  s = s.replace(/\{\{pron\|([^}]*)\}\}/g, '($1)');
  s = s.replace(/\{\{[^{}]*\}\}/g, '');
  s = s.replace(/<Audio[^>]*\/>/g, '');
  s = s.replace(/<[^>]+>/g, ' ');
  s = s.replace(/\[\[(?:File|Image|Category|Kategorie):[^\]]*\]\]/gi, '');
  s = s.replace(/\[\[([^|\]]*)\|([^\]]*)\]\]/g, '$2');
  s = s.replace(/\[\[([^\]]*)\]\]/g, '$1');
  s = s.replace(/\[https?:\/\/\S+ ([^\]]*)\]/g, '$1');
  s = s.replace(/https?:\/\/\S+/g, '');
  const lines = [];
  let tableRow = [];
  const flushRow = () => {
    if (tableRow.length) lines.push(tableRow.join(' — '));
    tableRow = [];
  };
  for (let line of s.split(/\r?\n/)) {
    line = line.trim();
    if (/^\{\|/.test(line) || /^\|\}/.test(line)) { flushRow(); continue; }
    if (/^\|-/.test(line)) { flushRow(); continue; }
    if (/^[!|]/.test(line)) {
      for (const cell of line.replace(/^[!|]/, '').split(/!!|\|\|/)) {
        const c = cell.replace(/^[^|]*\|/, (m) =>
          /class=|style=|colspan=|rowspan=/.test(m) ? '' : m)
          .replace(/'''?/g, '').trim();
        if (c) tableRow.push(c);
      }
      continue;
    }
    flushRow();
    line = line.replace(/^=+\s*(.*?)\s*=+$/, '$1')
      .replace(/^#+\s*/, '')
      .replace(/^[*#:]+\s*/, '')
      .replace(/'''?/g, '')
      .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/\s+/g, ' ').trim();
    if (line && !/^(BookCat|__TOC__)/.test(line)) lines.push(line);
  }
  flushRow();
  return lines;
}

const cache = new Map();
async function braille(table, text) {
  const key = table + '\n' + text;
  if (!cache.has(key)) cache.set(key, await translate(table, text));
  return cache.get(key);
}

const BOOKS = [
  { id: 'el-wikibooks', file: 'el-book', lang: 'el', medium: 'en',
    table: 'el.ctb', mediumTable: 'en-ueb-g1.ctb',
    title: 'Modern Greek in braille',
    greeting: 'Γεια σας! Καλώς ήρθατε στα ελληνικά μπράιγ.',
    script: /[\u0370-\u03ff\u1f00-\u1fff]/,
    preface: 'This is the openly licensed Wikibooks Modern Greek course, set in braille: alphabet and lessons in order. Greek is in Greek braille (el table, six dots; the eight diphthong cells ai, au, ei, eu, iu, oi, ou, yi are single cells, tonos is a dot-5 prefix, final sigma uses the sigma cell, diaeresis is not marked). English explanations are in English braille, UEB grade 1. Switch markers tell you which system follows: =EL= for Greek, =EN= for English. The Wikibooks course is uneven and still being restructured; it is a starter, not a B2 course. Klik sta Ellinika B2, the commercial exam course, is not openly licensed, so it cannot be included; a permission request is the route there.',
    attribution: 'Source: Wikibooks Modern Greek contributors, https://en.wikibooks.org/wiki/Modern_Greek , CC BY-SA 4.0 (dual GFDL). This braille edition is CC BY-SA 4.0. Page revision ids are recorded in the build script output and provenance note.',
    load: async () => {
      const lessons = await wikiList('en', 'Modern Greek/',
        (t) => /^Modern Greek\/Lesson \d+\.\d+$/.test(t));
      lessons.sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
      return wikiPages('en', ['Modern Greek/Alphabet', ...lessons]);
    } },
  { id: 'hu-wikibooks', file: 'hu-book', lang: 'hu', medium: 'de',
    table: 'hu-hu-g1.ctb', mediumTable: 'de-g1.ctb',
    title: 'Ungarisch in Braille',
    greeting: 'Szia! Üdvözöllek a magyar braille-ben.',
    diacritics: /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/,
    preface: 'This is a curated core of the German Wikibooks Ungarisch course, set in braille: dialogues first, then grammar chapters. Hungarian is in Hungarian braille grade 1 (digraphs cs, gy, ly, ny, ty, sz, zs are single cells). Explanations are in German braille grade 1, because the open course is German-medium. Switch markers: =HU= for Hungarian, =DE= for German. Line classification is heuristic; mixed lines follow the Hungarian marker when they carry Hungarian letters. MagyarOK A1 to B2, the modern commercial course, is all rights reserved and cannot be included without permission.',
    attribution: 'Source: Wikibooks Ungarisch contributors (German Wikibooks), https://de.wikibooks.org/wiki/Ungarisch , CC BY-SA 3.0 Unported (dual GFDL). This braille edition is CC BY-SA 3.0.',
    load: async () => {
      const dialogues = await wikiList('de', 'Ungarisch/Dialoge',
        (t) => /^Ungarisch\/Dialoge \d/.test(t));
      dialogues.sort((a, b) => a.localeCompare(b, 'de', { numeric: true }));
      const grammar = [
        'Die Fälle im Überblick', 'Akkusativ', 'Dativ', 'Causal',
        'Essiv', 'Futur', 'Imperativ', 'Instrumentalis', 'Kausativ',
        'Komparativ und Superlativ', 'Konditional', 'Potentialis',
        'Demonstrativpronomen', 'Fragen Fragewörter und Fragepartikel',
      ].map((g) => `Ungarisch/Ungarisch-Grammatik/${g}`);
      const pages = [];
      for (const title of [...dialogues, ...grammar]) {
        try { pages.push(...await wikiPages('de', [title])); }
        catch { console.log(`hu: skipping missing ${title}`); }
      }
      return pages;
    } },
  { id: 'fi-wikibooks', file: 'fi-book', lang: 'fi', medium: 'en',
    table: 'fi.utb', mediumTable: 'en-ueb-g1.ctb',
    title: 'Finnish in braille',
    greeting: 'Hei! Tervetuloa suomen pistekirjoitukseen.',
    diacritics: /[äöÄÖ]/,
    preface: 'This is the openly licensed Wikibooks Finnish course, set in braille. Finnish is in Finnish braille grade 1 (fi table). English explanations are in English braille, UEB grade 1. Switch markers: =FI= for Finnish, =EN= for English. Honest scope: the Wikibooks course is fragmentary, a starter with alphabet, phrases, dialogue and grammar chapters, not a full A1 to B2 course. Suomen mestari is commercial and A Taste of Finnish has no open licence; both are permission requests, not sources here.',
    attribution: 'Source: Wikibooks Finnish contributors, https://en.wikibooks.org/wiki/Finnish , CC BY-SA 4.0 (dual GFDL). This braille edition is CC BY-SA 4.0.',
    load: async () => wikiPages('en', [
      'Finnish/Introduction', 'Finnish/Aakkoset', 'Finnish/Phrases',
      'Finnish/Phrases/Time', 'Finnish/Hyvää päivää',
      'Finnish/Nimet ja kansalaisuudet', 'Finnish/Dialogue 1',
      'Finnish/Grammar-Vowel harmony', 'Finnish/Grammar-Cases',
      'Finnish/Grammar-Verbs', 'Finnish/Grammar-Suffixes',
      'Finnish/Grammar-Conditional', 'Finnish/Appendix A',
    ]) },
  { id: 'is-ylhyra', file: 'is-book', lang: 'is', medium: 'en',
    table: 'is.tbl', mediumTable: 'en-ueb-g1.ctb',
    title: 'Icelandic in braille',
    greeting: 'Halló! Velkomin í íslenskt blindraletur.',
    diacritics: /[þðæöáéíóúýÞÐÆÖÁÉÍÓÚÝ]/,
    preface: 'This is the Ylhyra introductory Icelandic course (seven A1 units), set in braille. Icelandic is in Icelandic braille grade 1 (is table; thorn is dots 1-2-4-6, eth is dots 1-5-6, accented vowels and ae and o-umlaut have their own cells). English explanations are in English braille, UEB grade 1. Switch markers: =IS= for Icelandic, =EN= for English. Honest scope: a starter covering the first part of A1, not a full course. Islenska fyrir alla is CC BY-NC-ND, which bars sharing a braille adaptation, and Icelandic Online has no reuse licence; both are permission requests.',
    attribution: `Source: Ylhyra course, https://www.ylhyra.is/course , content repository github.com/ylhyra/ylhyra_content pinned commit ${YLHYRA_SHA}, CC0 for Ylhyra own course articles and vocabulary. This braille edition is CC0.`,
    load: async () => {
      const tree = JSON.parse(await fetchCached(
        `https://api.github.com/repos/ylhyra/ylhyra_content/git/trees/${YLHYRA_SHA}?recursive=1`,
        'ylhyra-tree.json'));
      const files = tree.tree.map((x) => x.path)
        .filter((p) => /^not_data\/content\/course\/a1\/\d+\/[^/]+\.md$/.test(p))
        .sort();
      const pages = [];
      for (const f of files) {
        const text = await fetchCached(
          `https://raw.githubusercontent.com/ylhyra/ylhyra_content/${YLHYRA_SHA}/` +
          f.split('/').map(encodeURIComponent).join('/'),
          'ylhyra-' + f);
        pages.push({ title: 'Unit ' + f.split('/').slice(-2).join(' ')
          .replace(/\.md$/, '').replace(/[-_]/g, ' '), text });
      }
      return pages;
    } },
  { id: 'he-wikibooks', file: 'he-book', lang: 'he', medium: 'en',
    table: 'he-IL.utb', mediumTable: 'en-ueb-g1.ctb',
    title: 'Hebrew in braille',
    greeting: 'שלום! ברוכים הבאים לברייל עברי.',
    script: /[\u0590-\u05ff]/,
    preface: 'This is the openly licensed Wikibooks Hebrew aleph-bet and basic lessons, set in braille. Hebrew is in Israeli Hebrew braille grade 1 (he-IL table, six dots, vowel points encoded where the source gives them). Hebrew braille reads left to right like all braille, even though print Hebrew reads right to left; the cells here are in reading order. English explanations are in English braille, UEB grade 1. Switch markers: =HE= for Hebrew, =EN= for English. Honest scope: an aleph-bet primer plus basic lessons, not an ulpan course. Ulpan Aleph to Dalet are level names; the textbooks used there are commercial and cannot be included without permission.',
    attribution: 'Source: Wikibooks Hebrew contributors, https://en.wikibooks.org/wiki/Hebrew , CC BY-SA 4.0 (dual GFDL). This braille edition is CC BY-SA 4.0.',
    load: async () => wikiPages('en', [
      'Hebrew/Aleph-Bet/Introduction',
      ...Array.from({ length: 11 }, (_, i) => `Hebrew/Aleph-Bet/${i + 1}`),
      ...Array.from({ length: 6 }, (_, i) => `Hebrew/Basic/${i + 1}`),
      'Hebrew/Common phrases',
    ]) },
];

function classify(book, line) {
  if (book.script) return book.script.test(line) ? book.lang : book.medium;
  if (book.diacritics?.test(line)) return book.lang;
  const ranked = detectLatin(line,
    { languages: [{ code: book.lang }, { code: book.medium }] });
  const best = ranked[0];
  return best && best.score >= 4 ? best.system : book.medium;
}

async function compose(book, pages, tocPages = []) {
  const plain = [], lines = [], headingIdx = [];
  const mark = { [book.lang]: markerForBrf({ system: book.lang }),
    [book.medium]: markerForBrf({ system: book.medium }) };
  const plainMark = { [book.lang]: `=${book.lang.toUpperCase()}=`,
    [book.medium]: `=${book.medium.toUpperCase()}=` };
  const sanitize = (code, text) => {
    text = normalizePunctuation(text);
    // Greek question mark (;) maps to a dot-7 cell in el.ctb;
    // the 6-dot book uses the question-mark cell instead.
    if (code === 'el') text = text.replace(/[;\u037e]/g, '?');
    if (code === 'en') return sanitizeForEn(text, printDescription);
    return [...text].map((ch) => {
      const cp = ch.codePointAt(0);
      if (cp <= 0x24f || (book.script && book.script.test(ch))) return ch;
      const d = printDescription(ch);
      return '[' + d.replace(/^\S+ U\+[0-9A-F]+ /, '').toLowerCase() + ']';
    }).join('');
  };
  const emit = async (code, text) => {
    // Script books: split runs so Greek/Hebrew inside an English
    // line stays native (and vice versa), markers inline.
    if (book.script && book.script.test(text) &&
        /[A-Za-z]/.test(text)) {
      const runs = text.split(new RegExp(
        `(${book.script.source}+|[^${book.script.source.slice(1, -1)}]+)`, 'g'))
        .filter(Boolean);
      let plainLine = '', brailleLine = '';
      for (const run of runs) {
        const c = book.script.test(run) ? book.lang : book.medium;
        plainLine += `${plainMark[c]} ${run.trim()} `;
        const table = c === book.lang ? book.table : book.mediumTable;
        brailleLine += mark[c] + await braille(table, sanitize(c, run));
      }
      plain.push(plainLine.trim());
      lines.push(brailleLine);
      return;
    }
    plain.push(`${plainMark[code]} ${text}`);
    const table = code === book.lang ? book.table : book.mediumTable;
    lines.push(mark[code] + await braille(table, sanitize(code, text)));
  };
  const blank = () => { plain.push(''); lines.push(''); };

  await emit(book.medium, book.title);
  await emit(book.medium,
    'A braille book from HELIPAD, for learning on the road.');
  await emit(book.lang, book.greeting);
  blank();
  await emit(book.medium, 'Preface');
  await emit(book.medium, book.preface);
  await emit(book.medium, 'Attribution and licence: ' + book.attribution);
  blank();
  await emit(book.medium, 'Contents');
  for (let i = 0; i < pages.length; i++)
    await emit(book.medium,
      `page ${tocPages[i] ?? 1}: ${pages[i].title.split('/').pop()}`);
  blank();
  for (const page of pages) {
    blank();
    headingIdx.push(lines.length);
    await emit(book.medium, page.title.split('/').pop());
    blank();
    for (const line of cleanSource(page.text))
      await emit(classify(book, line), line);
    blank();
  }
  await emit(book.medium,
    'End of book. Generated by HELIPAD. Let your braille take off straight up!');
  return { plain, lines, headingIdx };
}

async function buildBook(book) {
  const pages = await book.load();
  console.log(`${book.id}: ${pages.length} source pages` +
    (pages[0].revid ? `, revids ${pages.map((p) => p.revid).join(',')}` : ''));
  let toc = pages.map(() => 1);
  for (let iter = 0; iter < 6; iter++) {
    const { plain, lines, headingIdx } = await compose(book, pages, toc);
    const paginated = paginateBook(lines);
    const wrappedBefore = [0];
    for (const line of lines)
      wrappedBefore.push(wrappedBefore.at(-1) +
        (line === '' ? 1 : wrapBraille(line, 40).length));
    const found = headingIdx.map((idx) =>
      Math.floor(wrappedBefore[idx] / 24) + 1);
    if (JSON.stringify(found) === JSON.stringify(toc))
      return { plain, lines, toc, ...paginated };
    toc = found;
  }
  throw new Error(`${book.id}: contents page numbers did not settle`);
}

function checkBook(book) {
  const failures = [];
  const brf = fs.readFileSync(path.join(downloads, book.file + '.brf'), 'utf8');
  const uni = fs.readFileSync(
    path.join(downloads, book.file + '-unicode.txt'), 'utf8');
  const txt = fs.readFileSync(path.join(downloads, book.file + '.txt'), 'utf8');
  if (!/^[\x20-\x7e\r\n\f]*$/.test(brf)) failures.push('BRF not strict ASCII');
  for (const line of brf.split(/\r\n|\f/))
    if (line.length > 40) { failures.push('BRF line over 40'); break; }
  const pages = brf.split('\f').length;
  if (pages < 5) failures.push(`only ${pages} pages`);
  for (const needle of [book.title, 'Preface', 'Contents',
    `=${book.lang.toUpperCase()}=`, `=${book.medium.toUpperCase()}=`])
    if (!txt.includes(needle)) failures.push(`plain missing ${needle}`);
  if (/EM DASH|EN DASH|\[em dash\]|\[en dash\]|\.<[A-Z ]*DASH\.>/.test(brf + uni + txt))
    failures.push('dash placeholder literal survives');
  if (!uni.includes('⠿')) failures.push('no switch marker cells');
  console.log(`${book.file} check: ${pages} BRF pages, ${brf.length} bytes`);
  if (failures.length) throw new Error(book.id + ': ' + failures.join('; '));
}

const args = process.argv.slice(2);
const selected = BOOKS.filter((b) =>
  !args.some((a) => !a.startsWith('--')) || args.includes(b.id));
if (args.includes('--check')) {
  for (const book of selected) checkBook(book);
  console.log('wishlist books check: OK');
} else {
  fs.mkdirSync(downloads, { recursive: true });
  for (const book of selected) {
    const built = await buildBook(book);
    if (built.lostDots78 && process.env.DEBUG_78) {
      built.plain.forEach((pl, i) => {
        const bad = [...(built.lines?.[i] || '')].filter(
          (c) => c.codePointAt(0) - 0x2800 >= 64);
        if (bad.length) console.log('78:', bad.join(''), pl.slice(0, 160));
      });
    }
    if (built.lostDots78)
      throw new Error(`${book.id}: BRF would lose ${built.lostDots78} 7/8 cells`);
    fs.writeFileSync(path.join(downloads, book.file + '.brf'), built.brfText);
    fs.writeFileSync(path.join(downloads, book.file + '-unicode.txt'),
      built.text);
    fs.writeFileSync(path.join(downloads, book.file + '.txt'),
      built.plain.join('\n') + '\n');
    console.log(`${book.file}: ${built.pages.length} pages`);
    checkBook(book);
  }
}
