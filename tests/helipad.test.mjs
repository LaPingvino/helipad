// HELIPAD tests. Run: node --test tests/
// Each test fails if the feature it covers is removed.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { translate, liblouisVersion } from '../assets/js/liblouis-wrapper.js';
import { convertTenji, romajiToKana } from '../assets/js/tenji.js';
import { encodeLegacySjis, tenjiAscTable } from '../assets/js/legacy-sjis.js';
import { formatBrf, formatUnicode, cellToBrf, cellFromDots, wrapBraille }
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
