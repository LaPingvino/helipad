// Build script: generates assets/js/languages.json, learn/*.html and
// downloads/helipad-tenji.asc from the vendored liblouis tables.
// Single source of truth = the tables themselves; charts are made
// by translating each character with liblouis, not hand-copied.
// Run: node tools/generate.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { translate, liblouisVersion } from '../assets/js/liblouis-wrapper.js';
import { dotsOf, dotsLabel } from '../assets/js/braille-cells.js';
import { KANA, KANA_ROMAJI, PREFIX, convertTenji } from '../assets/js/tenji.js';
import { tenjiAscTable } from '../assets/js/legacy-sjis.js';

const root = path.dirname(fileURLToPath(import.meta.url)) + '/..';
const tablesDir = path.join(root, 'vendor/liblouis/tables');

export function parseMetadata(text) {
  const meta = {};
  for (const line of text.split('\n')) {
    const m = line.match(/^#([-+])(\w[\w-]*):\s*(.*)$/);
    if (m && !(m[2] in meta)) meta[m[2]] = m[3].trim();
  }
  return meta;
}

export function listTables() {
  const out = [];
  for (const file of fs.readdirSync(tablesDir).sort()) {
    if (!/\.(tbl|ctb|utb)$/.test(file)) continue;
    const text = fs.readFileSync(path.join(tablesDir, file), 'utf8');
    const meta = parseMetadata(text);
    if (!meta['index-name']) continue;
    if ((meta.direction || '').includes('backward') &&
        !(meta.direction || '').includes('forward') &&
        !(meta.direction || '').includes('both')) continue;
    out.push({
      file,
      indexName: meta['index-name'],
      displayName: meta['display-name'] || meta['index-name'],
      language: (meta.language || '').split(/[, ]/)[0],
      grade: meta.grade || '',
      contraction: meta.contraction || '',
      type: meta.type || '',
      dots: meta.dots || '',
      direction: meta.direction || '',
    });
  }
  return out;
}

// Favorites first, in this order (favourite languages + common ones).
export const FAVORITES = [
  'ja-tenji', 'cs.tbl', 'nl-NL-g0.utb', 'en-ueb-g1.ctb', 'en-ueb-g2.ctb', 'en-g3.ctb',
  'eo.tbl', 'de-g1.ctb', 'de-g2.ctb', 'fr-bfu-g2.ctb', 'es-g1.ctb',
  'es-g2.ctb', 'pt-pt-g1.utb', 'pt.tbl', 'it-it-comp6.utb',
  'pl.tbl', 'ru-ru-g1.ctb', 'uk.utb',
];

const SAMPLES = {
  'cs.tbl': 'Příliš žluťoučký kůň úpěl ďábelské ódy. 123',
  'nl-NL-g0.utb': 'Hallo wereld, dit is een test. 123',
  'en-ueb-g1.ctb': 'Hello world, this is a test. 123',
  'en-ueb-g2.ctb': 'Hello world, this is a test of contracted braille. 123',
  'eo.tbl': 'Saluton mondo, ĉu vi fartas bone? 123',
  'de-g1.ctb': 'Hallo Welt, dies ist ein Test. 123',
  'fr-bfu-g2.ctb': 'Bonjour le monde, ceci est un test. 123',
  'es-g1.ctb': 'Hola mundo, esto es una prueba. 123',
  'pt-pt-g1.utb': 'Olá mundo, isto é um teste. 123',
};

const INTRO = {
  'cs.tbl': `<p>Czech braille is uncontracted (grade 1): one cell per letter,
including the háčky and čárky — č is dots 1-4-6, ř is dots 2-4-5-6,
š is dots 1-5-6, ž is dots 2-3-4-6, ď/ť/ň and á/é/í/ó/ú/ý/ě/ů each
have their own cell, so nothing is lost. Capitals take the capital
sign (dot 6) before the letter and numbers take the number sign
(dots 3-4-5-6) before a–j cells. In a BRF file those signs are real
cells, so no dot-7/dot-8 device-table tricks are needed.</p>`,
  'nl-NL-g0.utb': `<p>Liblouis offers Dutch as a grade-0 (computer braille) table.
Letters and Dutch accented letters have their cells; capitals and
digits pass through as ASCII in the output, which a BRF reader shows
as the corresponding cells. There is no contracted Dutch table in
liblouis, so this is letter-by-letter Dutch.</p>`,
  'en-ueb-g1.ctb': `<p>Unified English Braille, grade 1: every letter spelled
out, capital sign dot 6, number sign dots 3-4-5-6 before a–j.</p>`,
  'en-ueb-g2.ctb': `<p>Unified English Braille, grade 2: contracted, with
whole-word and part-word signs (for example <i>the</i>, <i>and</i>,
<i>ing</i>). Use grade 1 if you want every letter spelled out.</p>`,
  'eo.tbl': `<p>Esperanto braille is uncontracted. The supersignoj have
their own cells: ĉ dots 1-4-6, ĝ dots 1-2-4-5-6, ĥ dots 1-2-5-6,
ĵ dots 2-4-5-6, ŝ dots 2-3-4-6, ŭ dots 3-4-6.</p>`,
};

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// Collect print characters a table defines, following includes.
function tableCharset(file, seen = new Set(), chars = new Map()) {
  if (seen.has(file)) return chars;
  seen.add(file);
  let text;
  try { text = fs.readFileSync(path.join(tablesDir, file), 'utf8'); }
  catch { return chars; }
  for (const line of text.split('\n')) {
    const inc = line.match(/^\s*include\s+([A-Za-z0-9_.-]+)/);
    if (inc) { tableCharset(inc[1], seen, chars); continue; }
    const m = line.match(/^(letter|lowercase|uppercase|digit|litdigit|punctuation|sign|math)\s+(\S+)\s+([0-9][0-9-]*)(?:\s|$)/);
    if (!m) continue;
    let ch = m[2];
    if (/^\\x[0-9a-fA-F]+$/.test(ch)) ch = String.fromCodePoint(parseInt(ch.slice(2), 16));
    else if (ch === '\\s') continue;
    else if (ch.startsWith('\\')) continue;
    if ([...ch].length !== 1) continue;
    if (!chars.has(ch)) chars.set(ch, m[1]);
  }
  return chars;
}

function contractionWords(file, seen = new Set(), words = []) {
  if (seen.has(file) || words.length >= 30) return words;
  seen.add(file);
  let text;
  try { text = fs.readFileSync(path.join(tablesDir, file), 'utf8'); }
  catch { return words; }
  for (const line of text.split('\n')) {
    const inc = line.match(/^\s*include\s+([A-Za-z0-9_.-]+)/);
    if (inc) { contractionWords(inc[1], seen, words); continue; }
    const m = line.match(/^(always|word|partword|begword|endword|lowword)\s+(\S+)\s+([0-9][0-9-]*)/);
    if (m && [...m[2]].length > 1 && !m[2].includes('\\') && words.length < 30 &&
        !words.includes(m[2])) words.push(m[2]);
  }
  return words;
}

async function chartRows(table) {
  const charset = tableCharset(table.file);
  const kindOrder = { lowercase: 0, letter: 1, uppercase: 2, digit: 3,
    litdigit: 3, punctuation: 4, sign: 5, math: 6 };
  const chars = [...charset.keys()]
    .filter((c) => { const cp = c.codePointAt(0);
      return cp > 0x20 && cp !== 0x7f && !(cp >= 0x2800 && cp <= 0x28ff) &&
        !(cp >= 0xe000 && cp <= 0xf8ff); })
    .sort((a, b) => (kindOrder[charset.get(a)] ?? 9) - (kindOrder[charset.get(b)] ?? 9))
    .slice(0, 160);
  if (!chars.length) return { rows: [], chars };
  let cells;
  try {
    const out = await translate(table.file, chars.join(' '));
    cells = out.split('⠀');
  } catch { return { rows: [], chars }; }
  const rows = chars.map((ch, i) => ({ ch, kind: charset.get(ch), cells: cells[i] || '' }))
    .filter((r) => r.cells && r.cells !== '⠀');
  return { rows, chars };
}

function cellDescription(cells) {
  return [...cells].map((c) =>
    dotsOf(c) ? `${c} (${dotsLabel(c)})` : c).join(', ');
}

function pageShell({ title, lang = 'en', body, depth = 1 }) {
  const up = '../'.repeat(depth);
  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} — HELIPAD</title>
<link rel="stylesheet" href="${up}assets/css/style.css">
</head>
<body>
<header><p><a href="${up}index.html">HELIPAD</a> · <a href="${up}learn/index.html">Learn / Leren</a></p></header>
<main>
${body}
</main>
<footer><p>Generated from the liblouis tables (LGPL-2.1) by
<code>tools/generate.mjs</code>. HELIPAD converts in your browser;
your text never leaves your device.</p></footer>
</body>
</html>
`;
}

async function learnPage(table) {
  const { rows } = await chartRows(table);
  const words = contractionWords(table.file);
  let wordRows = '';
  if (words.length) {
    try {
      const out = await translate(table.file, words.join(' '));
      const cells = out.split('⠀');
      wordRows = `<h2>Contractions and word signs (examples)</h2>
<table><caption>Print word, braille cells, dot numbers</caption>
<thead><tr><th scope="col">Print</th><th scope="col">Braille</th><th scope="col">Cells</th></tr></thead>
<tbody>${words.map((w, i) => cells[i]
        ? `<tr><th scope="row">${esc(w)}</th><td class="braille">${esc(cells[i])}</td><td>${esc(cellDescription(cells[i]))}</td></tr>`
        : '').join('\n')}</tbody></table>`;
    } catch { /* no contractions section */ }
  }
  const sample = SAMPLES[table.file] ||
    rows.filter((r) => r.kind !== 'punctuation').slice(0, 20).map((r) => r.ch).join('') + ' 123';
  let sampleBraille = '';
  try { sampleBraille = await translate(table.file, sample); } catch { /* leave empty */ }
  const metaBits = [
    table.language && `language ${table.language}`,
    table.grade && `grade ${table.grade}`,
    table.contraction && `contraction: ${table.contraction}`,
    table.type && `type: ${table.type}`,
    table.dots && `${table.dots}-dot`,
    `liblouis table ${table.file}`,
  ].filter(Boolean).join(' · ');
  const body = `<h1>${esc(table.displayName)}</h1>
<p>${esc(metaBits)}</p>
${INTRO[table.file] || ''}
${table.dots === '8' ? '<p><strong>Note:</strong> this is an 8-dot system. BRF files only hold 6 dots per cell, so dots 7 and 8 are lost in BRF output; Unicode braille keeps them.</p>' : ''}
<h2>Sample</h2>
<p lang="${esc(table.language || 'en')}">${esc(sample)}</p>
<p class="braille" aria-label="Sample in braille">${esc(sampleBraille)}</p>
<h2>Character chart</h2>
<p>Each row reads as: print character, braille cell, dot numbers.
Generated by translating every character with this table, so it
matches what the converter produces.</p>
<table><caption>${esc(table.displayName)} character chart</caption>
<thead><tr><th scope="col">Print</th><th scope="col">Braille</th><th scope="col">Cells</th></tr></thead>
<tbody>
${rows.map((r) => `<tr><th scope="row">${esc(r.ch)}</th><td class="braille">${esc(r.cells)}</td><td>${esc(cellDescription(r.cells))}</td></tr>`).join('\n')}
</tbody></table>
${wordRows}
<p><a href="../index.html?table=${encodeURIComponent(table.file)}">Convert text with this system</a></p>`;
  return pageShell({ title: table.displayName, body });
}

function tenjiPage() {
  const rows = Object.entries(KANA).map(([kana, dots]) => {
    const cell = String.fromCodePoint(0x2800 +
      [...dots].reduce((a, d) => a | (1 << (Number(d) - 1)), 0));
    return `<tr><th scope="row" lang="ja">${kana}</th><td>${KANA_ROMAJI[kana]}</td>` +
      `<td class="braille">${cell}</td><td>${dotsLabel(cell)}</td></tr>`;
  }).join('\n');
  const prefixRows = [
    ['dakuten (voiced: k→g, s→z, t→d, h→b)', PREFIX.dakuten],
    ['handakuten (h→p)', PREFIX.handakuten],
    ['yōon (adds -y-: kya, sha, cha…)', PREFIX.yoon],
    ['yōon + dakuten (gya, ja…)', PREFIX.yoonDakuten],
    ['yōon + handakuten (pya…)', PREFIX.yoonHandakuten],
    ['gōyōon (adds -w-: fa, wi, tsa…)', PREFIX.goyoon],
    ['gōyōon + dakuten (va…)', PREFIX.goyoonDakuten],
  ].map(([name, cell]) =>
    `<tr><th scope="row">${name}</th><td class="braille">${cell}</td><td>${dotsLabel(cell)}</td></tr>`).join('\n');
  const sample = 'ありがとう。がっこうで、きょうも べんきょうします。123';
  const body = `<h1>Japanese tenji (6-dot, kana)</h1>
<p>Tenji writes Japanese as it sounds, kana by kana — no kanji cells
(that 8-dot system is kantenji, deliberately not used here). Vowels
sit on dots 1-2-4; each consonant series adds dots from 3-5-6.
Dakuten, handakuten and yōon are <em>prefix</em> cells before the
kana they modify: ぎ is dakuten + き, きゃ is yōon + か.
Long ō and ū are written with the chōon cell (dots 2-5):
とうきょう becomes と・ちょうおん・きょ・ちょうおん in cells.
Numbers take the number sign (dots 3-4-5-6) and then the a-row
cells for 1-5 and ra-row cells for 6-0. Latin letters take the
gaiji sign (dots 5-6), capitals add dot 6 before the letter.</p>
<p>In BRF output these are real indicator cells — no dot-7/dot-8
device-table hacks. A legacy halfwidth-katakana Shift_JIS output
plus a custom device table is also available in the converter for
the original helicopter setup.</p>
<h2>Sample</h2>
<p lang="ja">${sample}</p>
<p class="braille" aria-label="Sample in tenji">${convertTenji(sample).braille}</p>
<h2>Kana chart</h2>
<table><caption>Tenji kana chart</caption>
<thead><tr><th scope="col">Kana</th><th scope="col">Romaji</th><th scope="col">Braille</th><th scope="col">Dots</th></tr></thead>
<tbody>${rows}</tbody></table>
<h2>Prefix signs</h2>
<table><caption>Tenji prefix signs</caption>
<thead><tr><th scope="col">Sign</th><th scope="col">Braille</th><th scope="col">Dots</th></tr></thead>
<tbody>${prefixRows}</tbody></table>
<p><a href="../index.html?table=ja-tenji">Convert text to tenji</a></p>`;
  return pageShell({ title: 'Japanese tenji', body });
}

async function main(batchStart = 0, batchCount = Infinity) {
  const tables = listTables();
  const byFile = new Map(tables.map((t) => [t.file, t]));
  const favorites = FAVORITES.filter((f) => f === 'ja-tenji' || byFile.has(f));
  const missing = FAVORITES.filter((f) => f !== 'ja-tenji' && !byFile.has(f));
  if (missing.length) console.warn('favorites not in metadata list:', missing);
  const languages = {
    generatedFrom: `liblouis ${await liblouisVersion()} tables (vendor/liblouis/tables)`,
    favorites,
    tenji: { file: 'ja-tenji', displayName: 'Japanese tenji (kana, 6-dot)',
      indexName: 'Japanese, tenji', language: 'ja', grade: '1',
      contraction: 'no', type: 'literary', dots: '6' },
    tables,
  };
  fs.writeFileSync(path.join(root, 'assets/js/languages.json'),
    JSON.stringify(languages, null, 1) + '\n');
  fs.mkdirSync(path.join(root, 'learn'), { recursive: true });
  fs.mkdirSync(path.join(root, 'downloads'), { recursive: true });
  fs.writeFileSync(path.join(root, 'downloads/helipad-tenji.asc'), tenjiAscTable());
  fs.writeFileSync(path.join(root, 'learn/ja-tenji.html'), tenjiPage());
  let done = 0;
  for (const table of tables.slice(batchStart, batchStart + batchCount)) {
    const slug = table.file.replace(/\.(tbl|ctb|utb)$/, '');
    fs.writeFileSync(path.join(root, 'learn', slug + '.html'), await learnPage(table));
    if (++done % 50 === 0) console.log(done, '/', tables.length);
  }
  const favLinks = favorites.map((f) => {
    const t = f === 'ja-tenji' ? languages.tenji : byFile.get(f);
    const slug = f.replace(/\.(tbl|ctb|utb)$/, '');
    return `<li><a href="${slug}.html">${esc(t.displayName)}</a></li>`;
  }).join('\n');
  const allLinks = tables.map((t) => {
    const slug = t.file.replace(/\.(tbl|ctb|utb)$/, '');
    return `<li><a href="${slug}.html">${esc(t.indexName)}</a> <span>(${esc(t.file)})</span></li>`;
  }).join('\n');
  const indexBody = `<h1>Learn a braille system / Leer een braillesysteem</h1>
<p>Charts for ${tables.length + 1} systems, generated from the same
liblouis tables the converter uses. Each chart row gives the print
character, the braille cell and its dot numbers, so it can be read
with a screen reader or on a braille display.</p>
<p>Learning a new language or system? Start with grade 1 (uncontracted): the letter mapping is transparent. Contractions (grade 2/3) are a later step.</p>
<p>🚁 <a href="courses/index.html">Language courses in braille / Taalcursussen in braille</a> — learn a language through braille from lesson 1 (Japanese in tenji, Czech, Esperanto), with an introduction to kantenji for whoever dares.</p>
<p><a href="../mixed.html">Mixed document / Gemengd document</a> — several languages and systems in one file, with switch markers.</p>
<h2>Favorites</h2>
<ul>${favLinks}</ul>
<h2>All systems</h2>
<ul>${allLinks}</ul>`;
  fs.writeFileSync(path.join(root, 'learn/index.html'),
    pageShell({ title: 'Learn / Leren', body: indexBody }));
  console.log('tables:', tables.length, 'favorites:', favorites.length);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [start, count] = process.argv.slice(2).map(Number);
  if (Number.isFinite(start)) {
    main(start, count).catch((e) => { console.error(e); process.exit(1); });
  } else {
    // The vendored Emscripten build has a fixed 16 MB heap; loading
    // every table in one process exhausts it. Run in batches.
    const { spawnSync } = await import('node:child_process');
    const total = listTables().length;
    for (let i = 0; i < total; i += 5) {
      const r = spawnSync(process.execPath,
        [process.argv[1], String(i), '5'], { stdio: 'inherit' });
      if (r.status !== 0) process.exit(r.status || 1);
    }
  }
}
