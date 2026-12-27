// Round-trip checks for mixed braille (modes A/B/C), adapted from
// the mixed-braille design. Demo braille is derived with the same code
// the page runs (assets/js/mixed-convert.mjs buildOutputs/deriveForMode
// over the helipad liblouis tables + tenji converter), never
// hand-typed — except the music snippet, a documented quarter-note
// subset mapping supplied as braille-kind cells, not verified against Music Braille Code and
// unverified against the Music Braille Code.
//
//   node tools/mixed-check.mjs              checks
//   node tools/mixed-check.mjs --self-test  corrupt copies in memory
//                                           and prove checks catch it
import fs from 'node:fs';
import { serializeSegments, parseSegments, encodeMarkers, decodeMarkers,
  encodeComputer, decodeComputer, normalizeBraille, normalizeCells,
  patternMasks, FULL, encodePureBrf, decodePureBrf, FULL6 }
  from '../assets/js/mixed.mjs';
import { buildOutputs, deriveBraille, deriveForMode, TABLES }
  from '../assets/js/mixed-page.js';

const DEMO = `# helipad-mixed 1
:: en print
Good morning, this is a mixed document.
:: cs print
Příliš žluťoučký kůň úpěl ďábelské ódy.
:: ja print approx romaji>en
おはようございます
~ ohayou gozaimasu
:: kan print approx romaji>en
木林森
~ ki hayashi mori
:: mus braille
⠐⠙⠑⠋⠛⠓⠊⠚
`;

let checks = 0;
const eq = (a, b, label) => {
  checks++;
  if (JSON.stringify(a) !== JSON.stringify(b))
    throw new Error(`${label}:\n  got ${JSON.stringify(a)}\n  exp ${JSON.stringify(b)}`);
};
const ok = (cond, label) => { checks++; if (!cond) throw new Error(label); };
const throws = (fn, label) => {
  checks++;
  try { fn(); } catch { return; }
  throw new Error(`${label}: expected throw`);
};
const throwsAsync = async (fn, label, match) => {
  checks++;
  try { await fn(); } catch (e) {
    if (match && !match.test(e.message))
      throw new Error(`${label}: wrong error: ${e.message}`);
    return;
  }
  throw new Error(`${label}: expected throw`);
};
const byName = (downloads, name) => {
  const d = downloads.find((x) => x.name === name);
  if (!d) throw new Error(`missing download ${name}`);
  return d.data;
};

export async function runChecks() {
  const segments = parseSegments(DEMO);
  eq(segments.map((s) => [s.system, s.kind]),
    [['en', 'print'], ['cs', 'print'], ['ja', 'print'],
     ['kan', 'print'], ['mus', 'braille']], 'demo segment shape');

  // Interchange round-trip (print/braille segments, approx kept).
  eq(parseSegments(serializeSegments(segments)), segments,
    'interchange round-trip incl. approx + transliteration');
  throws(() => parseSegments(':: nl print\nhallo\n'),
    'missing interchange header flagged');
  throws(() => parseSegments('# helipad-mixed 1\nlosse tekst\n'),
    'content before first segment flagged');

  // Derivation: native cells per system via helipad converters.
  const warnings = [];
  const native = await deriveForMode(segments, 'B', warnings);
  eq(warnings, [], 'demo derivation has no tenji warnings');
  ok(native.every((s) => s.braille.length > 0), 'every demo segment derives cells');
  ok([...native[3].braille].some((ch) => ch.codePointAt(0) - 0x2800 >= 64),
    'kantenji derivation is really 8-dot');
  // Extra print systems derive non-empty braille through their tables.
  for (const [system, text] of [['en', 'Hello world'], ['eo', 'Saluton mondo'],
      ['de', 'Guten Morgen'], ['nl', 'Goedemorgen'], ['cs', 'Dobrý den'],
      ['kan', '木']]) {
    const cells = await deriveBraille({ system, kind: 'print', text });
    ok(cells.length > 0 && [...normalizeCells(cells)].length > 0,
      `${system} print derives via ${TABLES[system]}`);
  }
  // mus/comp8 print is a clear error; braille kind passes through.
  await throwsAsync(() => deriveBraille({ system: 'mus', kind: 'print', text: 'C D E' }),
    'mus print flagged', /braille-kind only/);
  await throwsAsync(() => deriveBraille({ system: 'comp8', kind: 'print', text: 'Café' }),
    'comp8 print flagged', /braille-kind only/);
  eq(await deriveBraille({ system: 'comp8', kind: 'braille', text: '⣉⠁' }),
    '⣉⠁', 'comp8 braille passes through');
  await throwsAsync(() => deriveBraille({ system: 'xx', kind: 'print', text: 'hi' }),
    'unknown system flagged', /unknown system/);
  throws(() => normalizeCells('abc'), 'non-braille braille-kind flagged');
  // Tenji warnings are surfaced, not swallowed.
  const tenjiWarnings = [];
  await deriveBraille({ system: 'ja', kind: 'print', text: '木' }, tenjiWarnings);
  ok(tenjiWarnings.length === 1 && tenjiWarnings[0].kind === 'kanji',
    'ja kanji warning surfaced');

  // Mode A via buildOutputs: downloads decode back to the preview.
  const a = await buildOutputs(DEMO, 'A');
  eq(a.downloads.map((d) => d.name),
    ['mixed-book.txt', 'mixed-book.asc', 'mixed-book-readme.txt'],
    'mode A download set');
  eq(a.manifest.escaped, [], 'demo needs no escapes');
  eq(normalizeBraille(decodeComputer(byName(a.downloads, 'mixed-book.txt'),
      byName(a.downloads, 'mixed-book.asc'), a.manifest)),
    normalizeBraille(normalizeCells(a.preview)),
    'mode A computer round-trip (normalised)');
  ok(byName(a.downloads, 'mixed-book-readme.txt')
      .includes('Load the table on the device, then open the book.'),
    'mode A readme is plain language');
  ok(!byName(a.downloads, 'mixed-book-readme.txt').includes('manifest'),
    'mode A readme has no manifest jargon');
  console.log(`demo patterns: ${a.manifest.patterns}/250 usable bytes`);

  // Mode B: markers round-trip, incl. literal full-cell content, and
  // the marker text also rides the fake-BRF pair.
  const b = await buildOutputs(DEMO, 'B');
  eq(b.downloads.map((d) => d.name),
    ['mixed-markers.txt', 'mixed-markers-book.txt', 'mixed-markers-book.asc',
     'mixed-markers-readme.txt'],
    'mode B download set');
  eq(decodeMarkers(b.preview),
    native.map(({ system, braille }) =>
      ({ system, braille: normalizeCells(braille) })),
    'mode B marker round-trip');
  eq(decodeMarkers(decodeComputer(byName(b.downloads, 'mixed-markers-book.txt'),
        byName(b.downloads, 'mixed-markers-book.asc'), b.manifest))
      .map((s) => ({ ...s, braille: s.braille.replaceAll('\n', '⠀') })),
    native.map(({ system, braille }) =>
      ({ system, braille: normalizeCells(braille) })),
    'mode B markers via fake-BRF round-trip');
  const tricky = [{ system: 'kan', braille: `⠁${FULL}⠃${FULL}${FULL}` },
    { system: 'nl', braille: '⠓⠁⠇⠇⠕' }];
  eq(decodeMarkers(encodeMarkers(tricky)), tricky, 'marker full-cell escape');
  throws(() => decodeMarkers('⠁⠃'), 'content before marker flagged');
  throws(() => decodeMarkers(`${FULL}⠁`), 'unterminated marker flagged');

  // Approx handling: A/B native, C transliteration in target system.
  const cDerived = await deriveForMode(segments, 'C');
  eq(cDerived[2].braille,
    await deriveBraille({ system: 'nl', kind: 'print', text: 'ohayou gozaimasu' }),
    'mode C ja approx = romaji in Dutch braille');
  ok(cDerived[2].braille !== native[2].braille,
    'mode C ja approx differs from native tenji');
  await throwsAsync(() => deriveForMode(
    [{ system: 'kan', kind: 'print', text: '木',
       approx: { type: 'romaji', target: 'nl', transliteration: null } }], 'C'),
    'approx without transliteration line flagged', /transliteration/);

  // Mode C pure BRF: charset, line width, CRLF/FF, round-trip.
  const c = await buildOutputs(DEMO, 'C');
  eq(c.downloads.map((d) => d.name), ['mixed.brf'], 'mode C download set');
  const brf = byName(c.downloads, 'mixed.brf');
  const NABCC = ' A1B\'K2L@CIF/MSP"E3H9O6R^DJG>NTQ,*5<-U8V.%[$+X!&;:4\\0Z7(_?W]#Y)=';
  checks++;
  for (const byte of brf)
    if (![10, 12, 13].includes(byte) && !NABCC.includes(String.fromCharCode(byte)))
      throw new Error(`mode C byte ${byte} outside Braille ASCII`);
  const brfLines = Buffer.from(brf).toString('latin1').split('\r\n');
  ok(brfLines.every((l) => l.replace('\f', '').length <= 40),
    'mode C lines within 40 cells');
  ok(Buffer.from(brf).toString('latin1').includes('\r\n'), 'mode C has CRLF');
  ok(c.preview.includes('=EN=') && c.preview.includes('=JA-R@EN=') &&
     c.preview.includes('=KAN-R@EN=') && c.preview.includes('=MUS='),
    'mode C preview shows native + approx markers');
  const pureDecoded = decodePureBrf(brf);
  eq(pureDecoded.map((s) => [s.system, s.approx]),
    [['en', null], ['cs', null],
     ['ja', { type: 'romaji', target: 'en' }],
     ['kan', { type: 'romaji', target: 'en' }], ['mus', null]],
    'mode C systems + approximation flags');
  eq(pureDecoded.map((s) => s.braille),
    cDerived.map((s) => normalizeBraille(normalizeCells(s.braille))),
    'mode C content exact (native cells / transliteration cells)');
  // Music braille natively 6-dot; kantenji native is not, and mode C
  // without approx flags it instead of folding.
  ok([...native[4].braille].every((ch) => ch.codePointAt(0) - 0x2800 < 64),
    'music segment is 6-dot');
  throws(() => encodePureBrf([{ system: 'kan', braille: native[3].braille }]),
    'mode C 8-dot native flagged, not folded');
  await throwsAsync(() => buildOutputs(
    '# helipad-mixed 1\n:: kan print\n木林森\n', 'C'),
    'mode C kantenji without approx flagged', /7\/8-dot/);
  // comp8 braille-kind in mode C registers as "comp" when 6-dot.
  const compC = await buildOutputs(
    '# helipad-mixed 1\n:: comp8 braille\n⠉⠁⠋⠑\n', 'C');
  ok(compC.preview.includes('=COMP='), 'mode C comp8 marker is =COMP=');
  // Literal full-6 cell escape + malformed markers + bad bytes.
  const trickyC = [{ system: 'mus', braille: `⠁${FULL6}⠃${FULL6}${FULL6}` }];
  eq(decodePureBrf(encodePureBrf(trickyC))[0].braille, trickyC[0].braille,
    'mode C literal = escape');
  throws(() => decodePureBrf(new TextEncoder().encode('ABC\r\n')),
    'mode C content before marker flagged');
  throws(() => decodePureBrf(new TextEncoder().encode(' =NL ABC\r\n')),
    'mode C unterminated marker flagged');
  throws(() => decodePureBrf(new TextEncoder().encode(' =JA-X@NL= ABC\r\n')),
    'mode C unknown approx type flagged');
  throws(() => decodePureBrf(new Uint8Array([32, 61, 78, 76, 61, 32, 200])),
    'mode C non-Braille-ASCII byte flagged');
  const approxSegs = [
    { system: 'zh', approx: { type: 'pinyin', target: 'nl' }, braille: '⠝⠊⠈⠓⠁⠕' },
    { system: 'comp', approx: { type: 'spelled', target: 'en' }, braille: '⠉⠁⠋⠑' }];
  eq(decodePureBrf(encodePureBrf(approxSegs)).map((s) => [s.system, s.approx.type]),
    [['zh', 'pinyin'], ['comp', 'spelled']], 'mode C pinyin/spelled markers');
  ok(encodePureBrf([{ system: 'nl', braille: '⠁'.repeat(40 * 30) }]).includes(12),
    'mode C form feed at page break');
  console.log(`mode C demo BRF: ${brf.length} bytes, ${brfLines.length - 1} lines`);

  // >250 patterns: all 256 masks -> escape scheme, exact decode.
  const allCells = [...Array(256).keys()]
    .map((m) => String.fromCodePoint(0x2800 + m)).join('');
  const big = encodeComputer(allCells, { width: 40 });
  eq(big.manifest.patterns, 256, 'all-pattern count');
  ok(big.manifest.escaped.length > 0, 'escape scheme engaged over 250 patterns');
  const strip = (t) => t.replace(/[\s⠀]/g, '');
  eq(strip(decodeComputer(big.ansi, big.asc, big.manifest)),
    strip(allCells), 'escape round-trip (blank cell is content here)');
  console.log(`256-pattern doc: ${big.manifest.directPatterns} direct, ` +
    `${big.manifest.escaped.length} escaped (${big.manifest.escaped.join(' ')})`);
  eq(patternMasks('⠁⠃').size, 3, 'pattern count incl blank');
  throws(() => patternMasks('abc'), 'non-braille flagged');

  // Page wiring: mixed mode lives in the main converter now;
  // mixed.html redirects there with the demo document.
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  ok(html.includes('vendor/liblouis/build-no-tables-utf32.js'),
    'index.html loads vendor liblouis build');
  ok(html.includes('id="mixed-segments"') && html.includes('id="mixed-suggestion"'),
    'index.html has segment list + suggestion section');
  ok(html.includes('aria-live="polite"') && html.includes('role="alert"'),
    'index.html has aria-live status + alert errors');
  const redirect = fs.readFileSync(new URL('../mixed.html', import.meta.url), 'utf8');
  ok(redirect.includes('index.html?demo=mixed#mixed'),
    'mixed.html redirects to main converter demo');
  const { DEMO_DOCUMENT } = await import('../assets/js/mixed-convert.mjs');
  eq(parseSegments(DEMO_DOCUMENT), segments, 'demo document is the demo segments');
  return checks;
}

if (process.argv.includes('--self-test')) {
  const segments = parseSegments(DEMO);
  const native = await deriveForMode(segments, 'B');
  let caught = 0;
  // 1. Corrupted marker content.
  const corrupted = encodeMarkers(native).replace('⠁', '⠿');
  try {
    eq(decodeMarkers(corrupted),
      native.map(({ system, braille }) => ({ system, braille })), 'self');
  } catch { caught++; }
  // 2. Corrupted .asc mapping.
  const enc = encodeComputer(native.map((s) => s.braille).join('\n'));
  const badAsc = enc.asc.replace(/\r\n([0-9]+) /, (m, d) => `\r\n${d === '1' ? '2' : '1'} `);
  try {
    eq(normalizeBraille(decodeComputer(enc.ansi, badAsc, enc.manifest)),
      normalizeBraille(normalizeCells(native.map((s) => s.braille).join('\n'))), 'self2');
  } catch { caught++; }
  // 3. Corrupted pure-BRF byte.
  const cDerived = await deriveForMode(segments, 'C');
  const badBrf = encodePureBrf(cDerived).slice();
  badBrf[10] = badBrf[10] === 65 ? 66 : 65;
  try {
    eq(decodePureBrf(badBrf).map((s) => s.braille),
      cDerived.map((s) => normalizeBraille(normalizeCells(s.braille))), 'self3');
  } catch { caught++; }
  if (caught !== 3) throw new Error(`self-test caught ${caught}/3 corruptions`);
  console.log('self-test: all 3 corruptions caught');
} else {
  console.log(`mixed-check: ${await runChecks()} checks green`);
}
