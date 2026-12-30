// HELIPAD tests. Run: node --test tests/
// Each test fails if the feature it covers is removed.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { translate, liblouisVersion } from '../assets/js/liblouis-wrapper.js';
import { convertTenji, romajiToKana } from '../assets/js/tenji.js';
import { encodeLegacySjis, tenjiAscTable } from '../assets/js/legacy-sjis.js';
import { formatBrf, formatUnicode, cellToBrf, cellFromDots, wrapBraille, brfAscTable, NABCC }
  from '../assets/js/braille-cells.js';
import { diacriticsWarning } from '../assets/js/ocr.js';
import { extractMarkdown } from '../assets/js/extract.js';

test('liblouis vendored build loads', async () => {
  assert.equal(await liblouisVersion(), '3.40.0');
});

test('Czech háčky survive with correct cells', async () => {
  const out = await translate('cs.tbl',
    'Příliš žluťoučký kůň úpěl ďábelské ódy 123');
  // P capital sign + p, ř, í, l, i, š ...
  assert.equal(out,
    '⠠⠏⠺⠌⠇⠊⠱⠀⠮⠇⠥⠳⠕⠥⠩⠅⠯⠀⠅⠾⠫⠀⠬⠏⠣⠇⠀⠹⠡⠃⠑⠇⠎⠅⠜⠀⠪⠙⠽⠀⠼⠁⠃⠉');
  for (const cell of ['⠩', '⠺', '⠱', '⠮', '⠫', '⠳', '⠾']) {
    assert.ok(out.includes(cell), `missing háček cell ${cell}`);
  }
});

test('BRF uses real capital and number signs (no dot7/8 hacks)', async () => {
  const braille = await translate('cs.tbl', 'Praha 123');
  assert.ok(braille.startsWith('⠠⠏'), 'capital sign dot 6');
  assert.ok(braille.includes('⠼⠁⠃⠉'), 'number sign dots 3456 + a b c');
  const { text } = formatBrf(braille, { width: 40, linesPerPage: 25 });
  assert.ok(text.startsWith(',P'), 'BRF capital sign is comma cell');
  assert.ok(text.includes('#ABC'), 'BRF number sign is # cell');
});

test('English grade 2 contractions and grade 3 exist', async () => {
  const g2 = await translate('en-ueb-g2.ctb', 'the and with');
  assert.equal(g2, '⠮⠀⠯⠀⠾');
  const g1 = await translate('en-ueb-g1.ctb', 'the');
  assert.equal(g1, '⠞⠓⠑');
  const g3 = await translate('en-g3.ctb', 'the');
  assert.ok(g3.length < g1.length, 'grade 3 contracts');
});

test('NABCC mapping matches vendored en-us-brf.dis', () => {
  const dis = fs.readFileSync(
    new URL('../vendor/liblouis/tables/en-us-brf.dis', import.meta.url), 'utf8');
  let checked = 0;
  for (const line of dis.split('\n')) {
    const m = line.match(/^display\s+(\\s|\\\\|\S)\s+([0-9]*)\s*$/);
    if (!m) continue;
    const ch = m[1] === '\\s' ? ' ' : m[1] === '\\\\' ? '\\' : m[1];
    const dots = (m[2] === '' || m[2] === '0') ? [] : [...m[2]].map(Number);
    assert.equal(cellToBrf(cellFromDots(dots)).ch, ch, `dots ${m[2]}`);
    checked++;
  }
  assert.equal(checked, 64);
});

test('BRF.asc maps all 64 Braille-ASCII bytes to 6-dot cells', () => {
  const rows = brfAscTable().trim().split('\r\n');
  assert.equal(rows[0], 'Code Letter');
  assert.equal(rows.length, 65);
  const byByte = new Map(rows.slice(1).map((r) => {
    const [dots, letter] = r.includes(' ') ? r.split(' ') : ['', r];
    const byte = /^[A-Za-z]$/.test(letter) ? letter.charCodeAt(0) : Number(letter);
    return [byte, dots];
  }));
  NABCC.forEach((ch, mask) => {
    const dots = [1,2,3,4,5,6].filter((d) => mask & (1 << (d-1))).join('');
    assert.equal(byByte.get(ch.charCodeAt(0)), dots, `byte ${ch}`);
  });
  // Fixture: 'A' byte = dot 1 (no dot 7), ',' = dot 6 capital sign.
  assert.equal(byByte.get(65), '1');
  assert.equal(byByte.get(44), '6');
  assert.equal(fs.readFileSync(new URL('../BRF.asc', import.meta.url), 'utf8'),
    brfAscTable());
});

test('BRF.asc diagnostic variants: lowercase + literal', () => {
  const parse = (t) => new Map(t.trim().split('\r\n').slice(1).map((r) => {
    const [dots, letter] = r.includes(' ') ? r.split(' ') : ['', r];
    const byte = letter.length === 1 && !/[0-9]/.test(letter)
      ? letter.charCodeAt(0) : Number(letter);
    return [byte, dots];
  }));
  const lower = parse(brfAscTable({ lowercase: true }));
  assert.equal(lower.size, 90, '64 Braille-ASCII + 26 lowercase');
  // 'a' byte maps to the same cell as 'A' byte: dot 1, no dot 7.
  assert.equal(lower.get(97), '1');
  assert.equal(lower.get(65), '1');
  NABCC.forEach((ch, mask) => {
    const dots = [1,2,3,4,5,6].filter((d) => mask & (1 << (d-1))).join('');
    assert.equal(lower.get(ch.charCodeAt(0)), dots, `byte ${ch}`);
    if (/[A-Z]/.test(ch))
      assert.equal(lower.get(ch.toLowerCase().charCodeAt(0)), dots,
        `lowercase byte ${ch.toLowerCase()}`);
  });
  const literal = brfAscTable({ literal: true });
  assert.ok(literal.includes('\r\n6 ,\r\n'),
    'capital-sign byte written as literal comma, not decimal 44');
  assert.ok(!literal.trim().split('\r\n').slice(1).some((r) => {
    const letter = r.split(' ').at(-1);
    return /^[0-9]+$/.test(letter) &&
      letter !== '32' && !(Number(letter) >= 48 && Number(letter) <= 57);
  }), 'no decimal punctuation codes remain');
  assert.ok(literal.includes('\r\n32\r\n'), 'space stays decimal 32');
  assert.ok(literal.includes('\r\n356 48\r\n'),
    'digit byte 0 stays decimal 48');
});

test('BRF line width, CRLF and page breaks', () => {
  const braille = Array(30).fill('⠁⠃⠉⠙').join('⠀');
  const { text, pageCount } = formatBrf(braille, { width: 10, linesPerPage: 2 });
  for (const line of text.split('\r\n')) {
    assert.ok(line.replace('\f', '').length <= 10, `line too long: ${line}`);
  }
  assert.ok(text.includes('\r\n'), 'CRLF endings');
  assert.ok(text.includes('\f'), 'form feed between pages');
  assert.ok(pageCount > 1);
  assert.ok(!/[ ]\r\n/.test(text), 'no trailing spaces');
  const uni = formatUnicode(braille, { width: 10, linesPerPage: 2 });
  assert.ok(uni.text.includes('\f'));
  assert.deepEqual(wrapBraille('⠁⠃⠀⠉', 10), ['⠁⠃⠀⠉']);
});

test('Japanese tenji sample words', () => {
  assert.equal(convertTenji('ありがとう').braille, '⠁⠓⠐⠡⠞⠒');
  assert.equal(convertTenji('がっこう').braille, '⠐⠡⠂⠪⠒');
  assert.equal(convertTenji('きょう').braille, '⠈⠪⠒');
  assert.equal(convertTenji('とうきょう').braille, '⠞⠒⠈⠪⠒');
  assert.equal(convertTenji('でんしゃ').braille, '⠐⠟⠴⠈⠱');
  assert.equal(convertTenji('ぱん').braille, '⠠⠥⠴');
  // ra row is the standard one (dots 15,125,145,1245,245)
  assert.equal(convertTenji('らりるれろ').braille, '⠑⠓⠙⠛⠚');
  // numbers with number sign
  assert.ok(convertTenji('123').braille.startsWith('⠼'));
  // romaji input
  assert.equal(convertTenji('arigatou').braille, '⠁⠓⠐⠡⠞⠒');
  assert.equal(romajiToKana('gakkou'), 'がっこう');
  // kanji flagged, not guessed
  const r = convertTenji('今日は');
  assert.equal(r.warnings.length, 2);
  assert.ok(r.braille.includes('⠿'));
});

test('legacy Shift_JIS halfwidth encoding (kakasi-compatible)', () => {
  const r = encodeLegacySjis('ありがとう。がっこう、きょう');
  assert.equal(r.halfwidth, 'ｱﾘｶﾞﾄｳ｡ｶﾞｯｺｳ､ｷｮｳ');
  assert.deepEqual([...r.bytes],
    [0xb1, 0xd8, 0xb6, 0xde, 0xc4, 0xb3, 0xa1, 0xb6, 0xde, 0xaf,
     0xba, 0xb3, 0xa4, 0xb7, 0xae, 0xb3]);
  const kakasi = encodeLegacySjis('ありがとう。', { punctuation: 'kakasi' });
  assert.deepEqual([...kakasi.bytes].slice(-2), [0x81, 0x42]);
  // already-halfwidth input passes through (teacher check round-trip)
  const rt = encodeLegacySjis('ｴｽﾍﾟﾗﾝﾄ (Esperanto)');
  assert.equal(rt.warnings.length, 0);
});

test('device .asc table format and tenji mapping', () => {
  const asc = tenjiAscTable();
  assert.ok(asc.startsWith('Code Letter\r\n'));
  // ｱ = byte 0xB1 = 177, tenji a = dot 1
  assert.ok(asc.includes('\r\n1 177\r\n'));
  // ﾗ ra = byte 0xD7 = 215, dots 15 (standard, not the wrong table)
  assert.ok(asc.includes('\r\n15 215\r\n'));
  // capital A uses dot 7 in device table; BRF mode does not need it
  assert.ok(asc.includes('\r\n17 A\r\n'));
});

test('language list generation covers grades 0-3', () => {
  const data = JSON.parse(fs.readFileSync(
    new URL('../assets/js/languages.json', import.meta.url), 'utf8'));
  assert.ok(data.tables.length >= 250, `${data.tables.length} tables`);
  const grades = new Set(data.tables.map((t) => t.grade));
  for (const g of ['0', '1', '2', '3']) assert.ok(grades.has(g), `grade ${g}`);
  assert.ok(data.favorites.includes('ja-tenji'));
  assert.ok(data.favorites.includes('cs.tbl'));
  assert.ok(data.tables.some((t) => t.file === 'de-g2.ctb'));
  assert.ok(data.tables.some((t) => t.file === 'ar-ar-g2.ctb'));
});

test('learn pages generated with Unicode descriptions', () => {
  const cs = fs.readFileSync(new URL('../learn/cs.html', import.meta.url), 'utf8');
  assert.ok(cs.includes('č'), 'Czech chart has č');
  assert.ok(cs.includes('U+010D LATIN SMALL LETTER C WITH CARON'),
    'č print Unicode name');
  assert.ok(cs.includes('⠩ U+2829 BRAILLE PATTERN DOTS-146 (dots 1-4-6)'),
    'č cell description');
  assert.ok(cs.includes('aria-label="Sample in braille: Příliš'),
    'sample labelled with print text');
  assert.ok(cs.includes('Příliš'), 'Czech sample');
  const ja = fs.readFileSync(new URL('../learn/ja-tenji.html', import.meta.url), 'utf8');
  assert.ok(ja.includes('ありがとう'));
  assert.ok(ja.includes('⠁⠓⠐⠡⠞⠒'));
  const index = fs.readFileSync(new URL('../learn/index.html', import.meta.url), 'utf8');
  assert.ok(index.includes('cs.html'));
});

test('OCR diacritics sanity check', () => {
  const stripped = 'Prilis zlutoucky kun upel dabelske ody a dalsi text bez hacku vubec zadne.';
  assert.equal(diacriticsWarning(stripped, 'ces'), 'no-diacritics');
  const good = 'Příliš žluťoučký kůň úpěl ďábelské ódy a další text s háčky všude kolem.';
  assert.equal(diacriticsWarning(good, 'ces'), null);
  assert.equal(diacriticsWarning('short', 'ces'), null);
});

test('markdown extraction keeps text, drops markup', () => {
  assert.equal(extractMarkdown('# Title\n\nHello **world** [link](x)'),
    'Title\n\nHello world link');
});

import { pageTextFromItems, joinPdfPages, isScannedPdf, classifyPdfError,
  PDFJS_VERSION, PDFJS_URLS } from '../assets/js/pdf.js';
import { makeTextPdf, makeImageOnlyPdf, makeCorruptPdf }
  from './pdf-fixture.mjs';

test('PDF text items rebuild lines and paragraphs, háčky intact', () => {
  const item = (str, x, y, width = 100) =>
    ({ str, transform: [14, 0, 0, 14, x, y], width, height: 14 });
  const text = pageTextFromItems([
    item('Příliš', 56, 780, 50), item('žluťoučký', 112, 780, 80),
    item('kůň úpěl', 56, 760), item('ďábelské ódy', 56, 720),
  ]);
  assert.equal(text, 'Příliš žluťoučký\nkůň úpěl\n\nďábelské ódy');
  assert.equal(joinPdfPages([' strana 1 ', '', 'strana 2']),
    'strana 1\n\nstrana 2');
});

test('scanned PDF detection and error classification', () => {
  assert.equal(isScannedPdf(['', '  ']), true);
  assert.equal(isScannedPdf(['Příliš žluťoučký kůň úpěl ďábelské ódy']), false);
  assert.equal(classifyPdfError({ name: 'PasswordException' }), 'pdf-password');
  assert.equal(classifyPdfError({ name: 'InvalidPDFException' }), 'pdf-invalid');
  assert.equal(classifyPdfError(new Error('boom')), 'pdf-error');
});

test('PDF fixtures: text layer with ToUnicode, image-only, corrupt', () => {
  const pdf = makeTextPdf([['Příliš žluťoučký kůň'], ['Druhá strana']]);
  const asText = new TextDecoder('latin1').decode(pdf);
  assert.ok(asText.startsWith('%PDF-1.4'));
  assert.ok(asText.includes('/ToUnicode'), 'ToUnicode CMap present');
  // ř = U+0159 mapped in the CMap, so extraction yields the háček.
  assert.ok(asText.includes('<0159>'), 'ř mapping present');
  const img = new TextDecoder('latin1').decode(makeImageOnlyPdf());
  assert.ok(img.includes('/Subtype /Image'));
  assert.ok(!img.includes(' Tj'), 'image-only PDF has no text operators');
  assert.ok(new TextDecoder().decode(makeCorruptPdf()).startsWith('%PDF-'));
});

test('PDF is offered in the UI and pdf.js is pinned', () => {
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('.pdf'), 'file label/accept mentions .pdf');
  assert.ok(PDFJS_URLS.lib.includes(PDFJS_VERSION));
  assert.ok(PDFJS_URLS.worker.includes(PDFJS_VERSION),
    'worker version matches library');
});

import { describeCell, describeCells, describePrintChar, braillePatternName }
  from '../assets/js/unicode-describe.js';

test('Unicode descriptions break the impossible loop', () => {
  const names = JSON.parse(fs.readFileSync(
    new URL('../tools/unicode-names.json', import.meta.url), 'utf8')).names;
  // Blank and 6-dot cells.
  assert.equal(describeCell('⠀'),
    '⠀ U+2800 BRAILLE PATTERN BLANK (blank)');
  assert.equal(describeCell('⠩'),
    '⠩ U+2829 BRAILLE PATTERN DOTS-146 (dots 1-4-6)');
  // 8-dot cell (kantenji-style): dots 7/8 in the pattern name.
  assert.equal(braillePatternName('⣿'), 'BRAILLE PATTERN DOTS-12345678');
  assert.equal(describeCell('⣿'),
    '⣿ U+28FF BRAILLE PATTERN DOTS-12345678 (dots 1-2-3-4-5-6-7-8)');
  // Multi-cell sequence describes each cell in order.
  assert.equal(describeCells('⠁⠀⠃'),
    '⠁ U+2801 BRAILLE PATTERN DOTS-1 (dots 1); ' +
    '⠀ U+2800 BRAILLE PATTERN BLANK (blank); ' +
    '⠃ U+2803 BRAILLE PATTERN DOTS-12 (dots 1-2)');
  // Print names across scripts, from generated Unicode data.
  assert.equal(describePrintChar('č', names),
    'č U+010D LATIN SMALL LETTER C WITH CARON');
  assert.equal(describePrintChar('α', names),
    'α U+03B1 GREEK SMALL LETTER ALPHA');
  assert.equal(describePrintChar('ж', names),
    'ж U+0436 CYRILLIC SMALL LETTER ZHE');
  assert.equal(describePrintChar('あ', names),
    'あ U+3042 HIRAGANA LETTER A');
  assert.equal(describePrintChar('漢', names),
    '漢 U+6F22 CJK UNIFIED IDEOGRAPH-6F22');
  // Unnamed/control codepoints are honest, never raw control bytes.
  assert.equal(describePrintChar('\u0085', names),
    'U+0085 (control character, no Unicode name)');
});

import { splitIntoSegments, assessMatch, detectLatin }
  from '../assets/js/autosplit.mjs';
import { buildOutputs, buildOutputsFromSegments, DEMO_DOCUMENT }
  from '../assets/js/mixed-convert.mjs';
import { parseSegments, serializeSegments } from '../assets/js/mixed.mjs';

test('auto-split: Dutch paragraph quoting Czech', () => {
  const segs = splitIntoSegments(
    'Goedemorgen, dit is een Nederlandse zin met het woord ijzer. ' +
    'Příliš žluťoučký kůň úpěl ďábelské ódy.', { defaultSystem: 'cs' });
  assert.deepEqual(segs.map((s) => s.system), ['nl', 'cs']);
  assert.ok(segs.every((s) => !s.uncertain));
});

test('auto-split: kana and kanji runs, kanji flagged uncertain', () => {
  const segs = splitIntoSegments('おはようございます。今日はいい天気です。');
  assert.deepEqual(segs.map((s) => s.system),
    ['ja', 'kan', 'ja', 'kan', 'ja']);
  assert.ok(segs.filter((s) => s.system === 'kan')
    .every((s) => s.uncertain));
});

test('auto-split: Cyrillic + Latin, Esperanto + English', () => {
  assert.deepEqual(splitIntoSegments(
    'Hello world, this is English. Привет мир, как дела?')
    .map((s) => s.system), ['en', 'ru']);
  assert.deepEqual(splitIntoSegments(
    'Saluton, mi parolas Esperanton kaj ĝi estas bela lingvo. ' +
    'This sentence is English and it is here.')
    .map((s) => s.system), ['eo', 'en']);
  // Ukrainian distinctive letters beat the Russian default.
  assert.equal(splitIntoSegments('Привіт, як справи?')[0].system, 'uk');
});

test('auto-split: numbers and punctuation stay with their section', () => {
  const segs = splitIntoSegments(
    'Praha 123, cena 45,60 Kč! Další věta (test) — 789.',
    { defaultSystem: 'cs' });
  assert.equal(segs.length, 1);
  assert.equal(segs[0].system, 'cs');
  assert.ok(segs[0].text.includes('45,60'));
  assert.deepEqual(splitIntoSegments('123 456'), [
    { system: 'en', kind: 'print', text: '123 456', uncertain: true,
      reason: 'Latin, no language evidence; kept en — please check' }]);
});

test('auto-match: clean single system, mixed text suggested', () => {
  const cs = 'Příliš žluťoučký kůň úpěl ďábelské ódy.';
  assert.equal(assessMatch(cs, { chosenSystem: 'cs' }).clean, true);
  const mixed = assessMatch(
    'Goedemorgen, dit is Nederlands. ' + cs, { chosenSystem: 'cs' });
  assert.equal(mixed.clean, false);
  assert.deepEqual(mixed.segments.map((s) => s.system), ['nl', 'cs']);
  const script = assessMatch('Hello. Привет мир.', { chosenSystem: 'en' });
  assert.equal(script.clean, false);
  assert.ok(script.reasons.some((r) => r.includes('Cyrillic')));
  const kanji = assessMatch('今日は', { chosenSystem: 'ja',
    braille: '⠿⠿⠿', warnings: [{ char: '今' }, { char: '日' }] });
  assert.equal(kanji.clean, false);
  assert.equal(detectLatin(cs)[0].system, 'cs');
});

test('mixed in main converter: demo outputs unchanged, segments round-trip', async () => {
  const segments = parseSegments(DEMO_DOCUMENT);
  // Edited segments (as the segment list UI produces) round-trip
  // through the interchange format exactly.
  const edited = segments.map((s) => ({ ...s }));
  edited[0].text = 'Good evening, this is a mixed document.';
  assert.deepEqual(parseSegments(serializeSegments(edited)), edited);
  // Segment-list conversion is byte-identical to interchange input.
  for (const mode of ['A', 'B', 'C']) {
    const viaText = await buildOutputs(DEMO_DOCUMENT, mode);
    const viaSegments = await buildOutputsFromSegments(segments, mode);
    assert.equal(viaSegments.preview, viaText.preview, `mode ${mode} preview`);
    assert.deepEqual(
      viaSegments.downloads.map((d) => [d.name, [...new Uint8Array(
        typeof d.data === 'string'
          ? new TextEncoder().encode(d.data) : d.data)]]),
      viaText.downloads.map((d) => [d.name, [...new Uint8Array(
        typeof d.data === 'string'
          ? new TextEncoder().encode(d.data) : d.data)]]),
      `mode ${mode} downloads byte-identical`);
  }
  const b = await buildOutputsFromSegments(segments, 'B');
  assert.ok(b.preview.startsWith('⠀⣿⠑⠝⣿⠀⠠⠛⠕⠕⠙'),
    'mode B demo starts with en marker + Good');
  const c = await buildOutputsFromSegments(segments, 'C');
  assert.equal(c.downloads[0].data.length, 168, 'mode C demo BRF bytes');
});

test('mixed UI is in index.html, mixed.html redirects to it', () => {
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('id="mixed-suggestion"'), 'suggestion section');
  assert.ok(html.includes('Split into sections'), 'accept button');
  assert.ok(html.includes('id="mixed-segments"'), 'segment list');
  assert.ok(html.includes('name="mixed-mode"'), 'mode radios');
  assert.ok(html.includes('aria-live="polite"'), 'aria-live status');
  const mixed = fs.readFileSync(new URL('../mixed.html', import.meta.url), 'utf8');
  assert.ok(mixed.includes('index.html?demo=mixed#mixed'),
    'mixed.html redirects to main converter demo');
});

import { deriveForMode } from '../assets/js/mixed-convert.mjs';
import { encodePureBrf, decodePureBrf, normalizeCells }
  from '../assets/js/mixed.mjs';

const TEXTBOOK = `Lesson 1: Greetings
In this lesson you will learn how to say hello in Czech.

Dobrý den! Jak se máte?

Vocabulary:
kůň — horse
pes — dog
dům — house
voda — water

Dialogue:
Anna: Dobrý den, jak se máš?
Ben: I am well, thank you. And you?

Exercise: translate the words kůň, pes and dům.`;

test('auto-split: language-learning textbook alternates consistently', () => {
  const segs = splitIntoSegments(TEXTBOOK, { defaultSystem: 'en' });
  assert.deepEqual(segs.map((s) => s.system), [
    'en', 'cs', 'en',
    'cs', 'en', 'cs', 'en', 'cs', 'en', 'cs', 'en', // vocabulary pairs
    'cs', 'en', // dialogue; exercise prompt merges into the
    // English section (target words inside it, see limits)
  ]);
  // pes/voda have no diacritic evidence: the vocabulary column and
  // the document language pair (en/cs) classify them, not a default.
  const pes = segs.find((s) => s.text.startsWith('pes'));
  assert.equal(pes.system, 'cs');
  assert.equal(pes.uncertain, false);
  assert.ok(pes.reason.includes('vocabulary'));
  // A textbook is not a clean single-system match.
  assert.equal(assessMatch(TEXTBOOK, { chosenSystem: 'en' }).clean, false);
});

test('textbook round-trips in mode C pure BRF for the road', async () => {
  const segs = splitIntoSegments(TEXTBOOK, { defaultSystem: 'en' });
  const derived = await deriveForMode(segs, 'C');
  const brf = encodePureBrf(derived);
  // Strict Braille ASCII: printable ASCII + CRLF/form feed only.
  assert.ok([...brf].every((b) =>
    b === 13 || b === 10 || b === 12 || (b >= 32 && b <= 95)));
  const back = decodePureBrf(brf);
  assert.deepEqual(back.map((s) => s.system), segs.map((s) => s.system),
    'switch markers survive the round-trip in order');
  const words = (t) => t.split(/[\s⠀]+/).filter(Boolean).join('⠀');
  assert.deepEqual(back.map((s) => s.braille),
    derived.map((s) => words(normalizeCells(s.braille))),
    'cells survive word-for-word');
  assert.ok(new TextDecoder().decode(brf).includes('=CS='));
  assert.ok(new TextDecoder().decode(brf).includes('=EN='));
});

import { defaultPreferences, normalizePreferences, parsePreferences,
  serializePreferences, documentSetupFromSegments, parseDocumentSetup,
  serializeDocumentSetup, applySetupToSegments }
  from '../assets/js/hints.mjs';
import { parseDocument } from '../assets/js/mixed.mjs';

test('hints: preference order breaks ties, reason says so', () => {
  // "Den casa." scores cs and de equally (word "den").
  const deFirst = normalizePreferences({ languages: [{ code: 'de' }, { code: 'cs' }] });
  const csFirst = normalizePreferences({ languages: [{ code: 'cs' }, { code: 'de' }] });
  const de = splitIntoSegments('Den casa.', { hints: deFirst });
  assert.equal(de[0].system, 'de');
  assert.ok(de[0].reason.includes('chose de from your preferences'));
  assert.equal(de[0].uncertain, true);
  const cs = splitIntoSegments('Den casa.', { hints: csFirst });
  assert.equal(cs[0].system, 'cs');
  assert.ok(cs[0].reason.includes('chose cs from your preferences'));
  // Cyrillic/Han ambiguity also follows hints.
  const bg = normalizePreferences({ languages: [{ code: 'bg' }] });
  assert.equal(splitIntoSegments('Привет мир, как дела?', { hints: bg })[0].system, 'bg');
  const zh = normalizePreferences({ languages: [{ code: 'zh' }] });
  assert.equal(splitIntoSegments('木林森', { hints: zh })[0].system, 'zh');
});

test('hints: confident evidence beats a hint (hint is not override)', () => {
  const enOnly = normalizePreferences({ languages: [{ code: 'en' }] });
  const segs = splitIntoSegments(
    'Příliš žluťoučký kůň úpěl ďábelské ódy.', { hints: enOnly });
  assert.equal(segs[0].system, 'cs');
  assert.equal(segs[0].uncertain, false);
  assert.ok(!segs[0].reason.includes('from your preferences'));
});

test('hints: preferences persist shape, export/import round-trip', () => {
  const prefs = defaultPreferences();
  assert.deepEqual(prefs.languages.map((l) => l.code),
    ['bg', 'ru', 'de', 'en', 'cs', 'ja', 'nl', 'fr', 'es',
     'no', 'sv', 'da', 'it', 'pt']);
  assert.ok(!prefs.languages.some((l) => l.code === 'eo'),
    'Esperanto is an invitation (course), not a default language');
  assert.equal(prefs.languages[0].system, 'bg.utb');
  assert.equal(prefs.languages[0].grade, '1');
  assert.equal(prefs.languages.find((l) => l.code === 'en').system,
    'en-ueb-g1.ctb');
  for (const code of ['no', 'sv', 'da'])
    assert.ok(prefs.languages.find((l) => l.code === code)?.system,
      `${code} has a default system`);
  assert.equal(prefs.languages.find((l) => l.code === 'ja').system, 'ja-tenji');
  const custom = normalizePreferences({ outputMode: 'C', languages: [
    { code: 'cs' }, { code: 'cs' }, { code: 'en', system: 'en-ueb-g2.ctb', grade: '2' },
    { code: 'BAD CODE!' }] });
  assert.deepEqual(custom.languages.map((l) => l.code), ['cs', 'en'],
    'duplicates and invalid codes dropped, order kept');
  assert.deepEqual(parsePreferences(serializePreferences(custom)), custom);
  assert.throws(() => parsePreferences('{"kind":"other"}'), /not a HELIPAD/);
  assert.throws(() => parsePreferences('nope'), /not valid JSON/);
});

test('hints: per-file setup frequency order + interchange round-trip', () => {
  const segments = [
    { system: 'cs', kind: 'print', text: 'Dobrý den, jak se máte?' },
    { system: 'en', kind: 'print', text: 'Good morning, this is a longer English section here.' },
    { system: 'cs', kind: 'print', text: 'Děkuji.' },
    { system: 'ja', kind: 'print', text: 'おはよう' },
  ];
  const setup = documentSetupFromSegments(segments, 'C', defaultPreferences());
  assert.deepEqual(setup.languages.map((l) => l.code), ['en', 'cs', 'ja'],
    'most common (characters) first');
  assert.equal(setup.outputMode, 'C');
  assert.equal(setup.languages.find((l) => l.code === 'ja').transliteration, 'romaji');
  // Sidecar JSON round-trip.
  assert.deepEqual(parseDocumentSetup(serializeDocumentSetup(setup)), setup);
  // Interchange header round-trip restores setup and segment tables.
  const withTable = applySetupToSegments(segments, {
    ...setup, languages: setup.languages.map((l) =>
      l.code === 'en' ? { ...l, system: 'en-ueb-g2.ctb', grade: '2' } : l),
  });
  assert.equal(withTable[1].table, 'en-ueb-g2.ctb');
  assert.equal(withTable[3].approx.type, 'romaji');
  const doc = parseDocument(serializeSegments(withTable, setup));
  assert.deepEqual(doc.setup, setup);
  assert.equal(doc.segments[1].table, 'en-ueb-g2.ctb');
  assert.deepEqual(doc.segments.map((s) => s.text),
    segments.map((s) => s.text));
  // Old documents without setup still parse.
  assert.deepEqual(parseSegments('# helipad-mixed 1\n:: en print\nHello.\n'),
    [{ system: 'en', kind: 'print', text: 'Hello.' }]);
});

test('hints: textbook fixture still splits consistently with hints', () => {
  const segs = splitIntoSegments(TEXTBOOK,
    { defaultSystem: 'en', hints: defaultPreferences() });
  assert.deepEqual(segs.map((s) => s.system), [
    'en', 'cs', 'en',
    'cs', 'en', 'cs', 'en', 'cs', 'en', 'cs', 'en',
    'cs', 'en',
  ]);
});

test('hints UI present: preferences and this-file sections', () => {
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  for (const needle of ['id="preferences"', 'My usual preferences',
    'id="pref-languages"', 'id="pref-export"', 'id="pref-import"',
    'id="pref-reset"', 'This file', 'id="file-setup"',
    'id="file-download-document"', 'id="file-download-setup"',
    'id="file-open-setup"'])
    assert.ok(html.includes(needle), needle);
  const app = fs.readFileSync(new URL('../assets/js/app.js', import.meta.url), 'utf8');
  assert.ok(app.includes('hints: preferences'), 'heuristics receive hints');
  assert.ok(app.includes('PREFERENCES_KEY'), 'preferences persisted');
});

import { isEightDotSystem, visibleSystems, visibleCodes,
  visibleOutputModes } from '../assets/js/sixdot.mjs';

test('6-dot display: incompatible hidden, compatible remain', () => {
  const langs = JSON.parse(fs.readFileSync(
    new URL('../assets/js/languages.json', import.meta.url), 'utf8'));
  const all = [langs.tenji, ...langs.tables];
  const vis = visibleSystems(all, true);
  assert.ok(vis.length < all.length, 'some systems hidden');
  assert.ok(vis.every((s) => !isEightDotSystem(s)), 'no 8-dot left');
  for (const keep of ['cs.tbl', 'en-ueb-g1.ctb', 'ja-tenji', 'eo.tbl'])
    assert.ok(vis.some((s) => s.file === keep), keep + ' remains');
  for (const gone of ['ja-kantenji.utb', 'de-de-comp8.ctb', 'nl-comp8.utb'])
    assert.ok(!vis.some((s) => s.file === gone), gone + ' hidden');
  assert.equal(visibleSystems(all, false).length, all.length,
    'default off hides nothing');
  assert.deepEqual(visibleCodes(['en', 'kan', 'comp8', 'cs'], true),
    ['en', 'cs']);
  assert.deepEqual(visibleOutputModes(true), ['C']);
  assert.deepEqual(visibleOutputModes(false), ['A', 'B', 'C']);
});

test('6-dot display: preference remembered, default off, forces BRF mode', () => {
  assert.equal(defaultPreferences().sixDotDisplay, false);
  const on = parsePreferences(serializePreferences(
    { ...defaultPreferences(), sixDotDisplay: true, outputMode: 'A' }));
  assert.equal(on.sixDotDisplay, true);
  assert.equal(on.outputMode, 'C', 'ANSI modes unavailable in 6-dot');
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  for (const needle of ['id="six-dot-display"', '6-dot display',
    'data-eight-dot', 'id="download-brf"', 'id="download-unicode"'])
    assert.ok(html.includes(needle), needle);
  const app = fs.readFileSync(
    new URL('../assets/js/app.js', import.meta.url), 'utf8');
  assert.ok(app.includes('applySixDotDisplay'), 'toggle wired');
  assert.ok(app.includes("querySelectorAll('[data-eight-dot]')"),
    'marked options hidden');
  const dt = fs.readFileSync(new URL(
    '../learn/courses/device-test.html', import.meta.url), 'utf8');
  for (const card of ['4. Eurobraille', '5. NABCC', '3. Kantenji'])
    assert.ok(dt.includes(`data-eight-dot>\n<h2>${card}`), card + ' marked');
});
