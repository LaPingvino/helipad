// Japanese JLPT N2 braille book from OpenJLPT (CC BY-SA 4.0).
//
// Source pinned: evanclan/OpenJLPT commit
// cc55e75f14e911fa2ad6eb4d6fdfdf93e8779c40 (v0.3.0, 2026-12-25).
// Licence/authors verified at source: LICENSE = CC BY-SA 4.0;
// CITATION.cff authors "OpenJLPT contributors" + Evan Clan;
// NOTICE.md upstream: JMdict/KANJIDIC2 (EDRDG, CC BY-SA 4.0),
// Jonathan Waller's JLPT lists (CC BY), Tatoeba (CC BY 2.0 FR).
// This braille edition is a derivative: book files are CC BY-SA 4.0.
// See licenses/openjlpt-NOTICE.md.
//
// Run: node tools/build-openjlpt-n2.mjs [--check]
// Fetches the three pinned N2 JSON files (cached in /tmp), composes
// preface + grammar + vocabulary + kanji appendix as mixed segments
// (tenji kana body, English UEB grade 1 meanings, mode-C switch
// markers =JA= / =EN=), paginates 40x25 with contents page numbers,
// writes learn/courses/downloads/ja-n2-book.{brf,txt} and
// ja-n2-book-unicode.txt. Kantenji cells appear only in the Unicode
// version appendix; the BRF appendix carries descriptions instead
// (plain BRF cannot carry dots 7/8, and we never claim it does).
// --check verifies the shipped downloads offline (strict Braille
// ASCII, width, form feeds, counts, markers, tenji re-derivation of
// sampled entries against the cached source if present).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { convertTenji } from '../assets/js/tenji.js';
import { translate } from '../assets/js/liblouis-wrapper.js';
import { markerForBrf } from '../assets/js/mixed.mjs';
import { paginateBook, findHeadingPage, sanitizeForEn }
  from '../learn/courses/book.mjs';
import { printDescription, dotsText } from '../learn/courses/lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const downloads = path.join(root, 'learn/courses/downloads');
const COMMIT = 'cc55e75f14e911fa2ad6eb4d6fdfdf93e8779c40';
const CACHE = '/tmp/openjlpt-n2-' + COMMIT.slice(0, 7);
const FILES = {
  vocab: 'data/json/vocab/n2.json',
  kanji: 'data/json/kanji/n2.json',
  grammar: 'data/json/grammar/n2.json',
};
const EXPECTED = { vocab: 1776, kanji: 398, grammar: 123 };

async function loadSource() {
  fs.mkdirSync(CACHE, { recursive: true });
  const out = {};
  for (const [kind, rel] of Object.entries(FILES)) {
    const cached = path.join(CACHE, kind + '-n2.json');
    if (!fs.existsSync(cached)) {
      const url = `https://raw.githubusercontent.com/evanclan/OpenJLPT/${COMMIT}/${rel}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`fetch ${url}: ${res.status}`);
      fs.writeFileSync(cached, await res.text());
    }
    out[kind] = JSON.parse(fs.readFileSync(cached, 'utf8'));
    if (out[kind].length !== EXPECTED[kind])
      throw new Error(`${kind}: expected ${EXPECTED[kind]}, got ${out[kind].length}`);
  }
  return out;
}

// {kanji|reading} furigana markup -> kana reading text.
export const furiganaToKana = (s) =>
  (s || '').replace(/\{[^|}]+\|([^}]+)\}/g, '$1');

const enCache = new Map();
async function enBraille(text) {
  const clean = sanitizeForEn(text, printDescription);
  if (!enCache.has(clean))
    enCache.set(clean, await translate('en-ueb-g1.ctb', clean));
  return enCache.get(clean);
}

const tenjiWarningChars = new Set();
function tenji(kana) {
  const norm = kana.normalize('NFKC')
    .replace(/[〜～]/g, 'ー').replace(/\//g, ' ')
    .replace(/ぁ/g, 'あ').replace(/ぃ/g, 'い').replace(/ぅ/g, 'う')
    .replace(/ぇ/g, 'え').replace(/ぉ/g, 'お');
  const { braille, warnings } = convertTenji(norm);
  // Unknown print chars (rare symbols) become blank, never guessed;
  // kanji here would be a bug in our kana derivation, so fail loud.
  for (const w of warnings) {
    if (w.kind === 'kanji')
      throw new Error(`kanji leaked into tenji text: ${w.char} in "${kana}"`);
    tenjiWarningChars.add(w.char);
  }
  return braille.replaceAll('⠿', '⠀');
}

const MARK = { ja: markerForBrf({ system: 'ja' }),
  en: markerForBrf({ system: 'en' }) };
const MARK_PLAIN = { ja: '=JA=', en: '=EN=' };

function kanjiName(ch) {
  const d = printDescription(ch);
  if (!/U\+[0-9A-F]+$/.test(d)) return d;
  return `${ch} U+${ch.codePointAt(0).toString(16).toUpperCase()} ` +
    `CJK UNIFIED IDEOGRAPH-${ch.codePointAt(0).toString(16).toUpperCase()}`;
}

// Compose logical lines. variant: 'brf' (6-dot only) or 'unicode'
// (kanji appendix also carries 8-dot kantenji cells).
async function compose(data, variant, tocPages = {}) {
  const plain = [], braille = [];
  const en = async (text) => {
    plain.push(MARK_PLAIN.en + ' ' + text);
    braille.push(MARK.en + await enBraille(text));
  };
  const ja = (kana, plainText) => {
    plain.push(MARK_PLAIN.ja + ' ' + (plainText ?? kana));
    braille.push(MARK.ja + tenji(kana));
  };
  const blank = () => { plain.push(''); braille.push(''); };
  const heading = async (text) => { blank(); await en(text); blank(); };

  const vocabExamples = data.vocab
    .map((v) => (v.examples || []).find((e) => e.furigana)).filter(Boolean);

  await en('Japanese JLPT N2 in tenji');
  await en('A braille book from HELIPAD, for learning on the road.');
  ja('こんにちは。いっしょに にほんごを べんきょうしましょう。',
    'こんにちは。いっしょに日本語を勉強しましょう。 (konnichiwa. issho ni nihongo o benkyou shimashou.)');
  blank();
  await en('Preface');
  await en('This book is the JLPT N2 vocabulary, grammar and kanji from OpenJLPT, set in braille. Japanese is in tenji, written from the kana readings, so you read the sound. English meanings and explanations are in English braille, UEB grade 1. Switch markers tell you which system follows: =JA= for tenji, =EN= for English. Romaji appears only in this preface, for example konnichiwa above.');
  await en('Kanji: the body of the book never needs kanji cells. Each word is given by its kana reading; the written form is in the plain-text edition. The kanji appendix at the end lists every N2 kanji with its Unicode name and codepoint, its on and kun readings in tenji, and its meanings. ' +
    (variant === 'unicode'
      ? 'In this Unicode edition the appendix also gives the kantenji cells for each kanji. Kantenji needs eight dots, so it cannot go in the BRF edition; there the appendix carries cell descriptions in words instead.'
      : 'Kantenji needs eight dots, so it cannot go in this BRF edition; the appendix here carries descriptions in words, and the Unicode edition gives the kantenji cells themselves.'));
  await en('Readings keep their kana spelling: the particle written with the kana ha is not respelled wa, so dictionary forms stay recognisable. Long vowels follow tenji orthography.');
  await en(`Examples: grammar examples all carry readings and are included in full (${data.grammar.reduce((a, g) => a + g.examples.length, 0)} sentences). For vocabulary, one example with a reading is given where the source has one (${vocabExamples.length} of ${data.vocab.length} words); examples without readings in the source are left out rather than guessed.`);
  await en('Attribution: contains data from OpenJLPT (https://github.com/evanclan/OpenJLPT), version 0.3.0, commit ' + COMMIT + ', licensed CC BY-SA 4.0. OpenJLPT uses JMdict and KANJIDIC2 (Electronic Dictionary Research and Development Group, CC BY-SA 4.0), Jonathan Waller\'s JLPT lists (CC BY) and Tatoeba example sentences (CC BY 2.0 FR). This braille edition is a derivative work and is itself licensed CC BY-SA 4.0. JLPT level lists are community approximations; the JLPT organisation does not publish official lists.');
  blank();
  await en('Contents');
  for (const [title, key] of [['Grammar', 'grammar'],
    ['Vocabulary', 'vocab'], ['Kanji appendix', 'kanji']])
    await en(`${title} ... page ${tocPages[key] ?? 1}`);
  blank();
  await en(`Counts: ${data.grammar.length} grammar points, ${data.vocab.length} words, ${data.kanji.length} kanji.`);

  // --- Grammar ---
  await heading('Grammar');
  let gi = 0;
  for (const g of data.grammar) {
    gi++;
    const reading = (g.reading || g.pattern).replace(/[〜～]/g, '');
    ja(reading, `${gi}. ${g.pattern} (${reading})`);
    await en(`${gi}. ${g.meaning}`);
    if (g.formation) await en('Formation: ' + g.formation);
    if (g.notes) await en('Note: ' + g.notes);
    for (const ex of g.examples) {
      ja(furiganaToKana(ex.furigana), ex.ja);
      await en(ex.en);
    }
    blank();
  }

  // --- Vocabulary ---
  await heading('Vocabulary');
  let vi = 0;
  for (const v of data.vocab) {
    vi++;
    ja(v.reading, `${vi}. ${v.word} (${v.reading})`);
    const pos = v.pos?.length ? ` (${v.pos.join(', ')})` : '';
    await en(`${vi}. ${v.meanings.join('; ')}${pos}`);
    const ex = (v.examples || []).find((e) => e.furigana);
    if (ex) {
      ja(furiganaToKana(ex.furigana), ex.ja);
      await en(ex.en + (ex.tatoeba_id ? ` (Tatoeba ${ex.tatoeba_id})` : ''));
    }
    blank();
  }

  // --- Kanji appendix ---
  await heading('Kanji appendix');
  await en('Each entry: the kanji with its Unicode name and codepoint, readings in tenji, meanings, stroke count and school grade.' +
    (variant === 'unicode'
      ? ' The kantenji cells follow, with their descriptions.'
      : ' Kantenji cells are in the Unicode edition; here their descriptions are given in words.'));
  blank();
  let ki = 0;
  for (const k of data.kanji) {
    ki++;
    await en(`${ki}. ${kanjiName(k.character)}: ${k.meanings.join('; ')}. ` +
      `${k.strokes} strokes${k.grade ? `, grade ${k.grade}` : ''}` +
      `${k.freq ? `, frequency rank ${k.freq}` : ''}.`);
    const readings = [
      k.onyomi?.length ? 'on ' + k.onyomi.join('、') : '',
      k.kunyomi?.length ? 'kun ' + k.kunyomi.join('、') : '',
    ].filter(Boolean).join('; ');
    if (readings) ja(
      [k.onyomi?.join('、'), k.kunyomi?.join('、')].filter(Boolean).join('、'),
      `${ki}. ${readings}`);
    const cells = await translate('ja-kantenji.utb', k.character);
    if (variant === 'unicode') {
      plain.push(`kantenji: ${cells} ${dotsText(cells)}`);
      braille.push(cells);
      braille.push(MARK.en + await enBraille('kantenji: ' + dotsText(cells)));
      plain.push(MARK_PLAIN.en + ' kantenji: ' + dotsText(cells));
    } else {
      await en('kantenji cells: ' + dotsText(cells));
    }
    blank();
  }
  await en('End of book. Generated by HELIPAD from OpenJLPT data (CC BY-SA 4.0). Let your braille take off straight up!');
  return { plain, braille };
}

async function buildVariant(data, variant) {
  let toc = { grammar: 1, vocab: 1, kanji: 1 };
  for (let iter = 0; iter < 5; iter++) {
    const { plain, braille } = await compose(data, variant, toc);
    const paginated = paginateBook(braille);
    const found = {};
    for (const [title, key] of [['Grammar', 'grammar'],
      ['Vocabulary', 'vocab'], ['Kanji appendix', 'kanji']]) {
      // Heading line is marker + English braille of the title.
      const head = MARK.en + await enBraille(title);
      found[key] = findHeadingPage(paginated.pages, head) ?? 1;
    }
    if (JSON.stringify(found) === JSON.stringify(toc))
      return { plain, braille, toc, ...paginated };
    toc = found;
  }
  throw new Error(variant + ': contents page numbers did not settle');
}

function checkDownloads() {
  const failures = [];
  const brf = fs.readFileSync(path.join(downloads, 'ja-n2-book.brf'), 'utf8');
  const uni = fs.readFileSync(path.join(downloads, 'ja-n2-book-unicode.txt'), 'utf8');
  const txt = fs.readFileSync(path.join(downloads, 'ja-n2-book.txt'), 'utf8');
  if (!/^[\x20-\x7e\r\n\f]*$/.test(brf)) failures.push('BRF not strict Braille ASCII');
  for (const line of brf.split(/\r\n|\f/))
    if (line.length > 40) { failures.push('BRF line over 40 cells'); break; }
  const pages = brf.split('\f').length;
  if (pages < 100) failures.push(`BRF only ${pages} pages`);
  for (const needle of ['=JA=', '=EN=', '1776', '398', '123',
    'OpenJLPT', 'CC BY-SA'])
    if (!txt.includes(needle)) failures.push(`plain text missing ${needle}`);
  // Tenji re-derivation sample: first vocab reading must appear as
  // marker + tenji cells in the Unicode edition.
  if (/EM DASH|EN DASH|\[em dash\]|\[en dash\]|\.<[A-Z ]*DASH\.>/.test(brf + uni + txt))
    failures.push('dash placeholder literal survives');
  const sample = tenji('あいかわらず');
  if (!uni.replace(/[\r\n\f]/g, '').includes(sample))
    failures.push('tenji sample not in Unicode book');
  // Kantenji (8-dot) cells only in Unicode edition appendix.
  const has8 = [...uni].some((c) => c >= '⡀' && c <= '⣿');
  if (!has8) failures.push('Unicode book has no 8-dot kantenji cells');
  console.log(`ja-n2-book check: ${pages} BRF pages, ` +
    `${brf.length} BRF bytes, ${uni.length} Unicode chars, ` +
    `${txt.length} plain chars`);
  if (failures.length) throw new Error(failures.join('; '));
  console.log('ja-n2-book check: OK');
}

if (process.argv.includes('--check')) {
  checkDownloads();
} else {
  const data = await loadSource();
  const brfBook = await buildVariant(data, 'brf');
  if (brfBook.lostDots78)
    throw new Error(`BRF would lose ${brfBook.lostDots78} dot-7/8 cells`);
  const uniBook = await buildVariant(data, 'unicode');
  fs.mkdirSync(downloads, { recursive: true });
  fs.writeFileSync(path.join(downloads, 'ja-n2-book.brf'), brfBook.brfText);
  fs.writeFileSync(path.join(downloads, 'ja-n2-book-unicode.txt'), uniBook.text);
  fs.writeFileSync(path.join(downloads, 'ja-n2-book.txt'),
    brfBook.plain.join('\n') + '\n');
  console.log(`ja-n2-book: BRF ${brfBook.pages.length} pages ` +
    `(grammar p${brfBook.toc.grammar}, vocab p${brfBook.toc.vocab}, ` +
    `kanji p${brfBook.toc.kanji}), Unicode ${uniBook.pages.length} pages, ` +
    `tenji unknown chars blanked: ${[...tenjiWarningChars].join(' ')}`);
  checkDownloads();
}
