// Mixed braille for helipad: two modes over one segment model.
//
// A document is a list of segments {system, kind, text} where kind is
// "print" (source text, braille derived via that system's table) or
// "braille" (Unicode braille cells, already converted). Systems are
// short codes: nl, cs, ja (tenji), kan (kantenji), mus, en, eo, ...
//
// Mode A "computer": the document as direct 8-dot Unicode braille,
// systems mixed freely cell-by-cell, the way computers do it. For an
// 8-dot device with a custom table it becomes fake-BRF: a
// per-document generated .asc table from the patterns actually used
// (<=250 usable bytes, see ./unicode8.mjs) + single-byte ANSI file.
// Documents using
// more patterns get an escape scheme (below), flagged in a manifest.
//
// Mode B "markers": segments labelled in-band by switch markers a
// reader can feel and helipad can parse back:
//     blank ⣿ <code letters> ⣿ blank
// ⣿ is the full 8-dot cell (mask 255). Code letters are plain 6-dot
// letter cells (a=⠁ ... z=⠵, hyphen=⠤). A literal ⣿ in content is
// escaped by doubling: ⣿⣿. A false marker in foreign text would
// need blank + full cell + a valid code + full cell + blank; in
// 6-dot systems the full 8-dot cell cannot occur at all, and the
// doubling escape makes encoded output unambiguous regardless.
//
// Interchange format (plain text, round-trips segments exactly):
//     # helipad-mixed 1
//     # helipad-setup 1 {"kind":"helipad-document-setup",...}
//     :: nl print
// The optional setup line is this file's setup (languages most
// common first, system per language, output mode — hints.mjs);
// reopening the document restores it. Segment headers may carry
// table=<file> when a non-default table/grade was chosen.
//     Goedemorgen...
//     :: kan braille
//     ⢏⢇⢎...
import { assignBytes, ascTable, parseAsc, encodeUnicode8,
  maskOfCell, dotsOfMask, EXCLUDED_BYTES } from './unicode8.mjs';

export const FULL = '⣿'; // mask 255
export const SYSTEMS = {
  nl: 'Dutch (nl-NL-g0)', cs: 'Czech', ja: 'Japanese tenji',
  kan: 'Japanese kantenji (8-dot)', mus: 'Music braille (subset)',
  en: 'English UEB', eo: 'Esperanto', de: 'German', comp8: 'Computer braille 8-dot',
  fr: 'French', es: 'Spanish', pt: 'Portuguese', it: 'Italian',
  pl: 'Polish', tr: 'Turkish', ru: 'Russian', uk: 'Ukrainian',
  bg: 'Bulgarian', sr: 'Serbian', mk: 'Macedonian', el: 'Greek',
  ar: 'Arabic', fa: 'Persian', he: 'Hebrew', ko: 'Korean',
  zh: 'Chinese (Mandarin, with tones)', hy: 'Armenian',
  no: 'Norwegian', sv: 'Swedish', da: 'Danish',
  ka: 'Georgian', hi: 'Hindi', th: 'Thai',
};
const LETTER = {};
'abcdefghijklmnopqrstuvwxyz'.split('').forEach((c, i) => {
  LETTER[c] = String.fromCodePoint(0x2800 +
    [1,3,9,25,17,11,27,19,10,26,5,7,13,29,21,15,31,23,14,30,37,39,58,45,61,53][i]);
});
LETTER['-'] = '⠤';
const CODE_RE = /^[a-z][a-z0-9-]*$/;
// Some liblouis tables (Dutch grade 0, computer braille) emit ASCII
// capitals/digits that are already BRF/NABCC cells. Normalise those
// to Unicode cells; other ASCII is flagged, never folded.
const NABCC = ' A1B\'K2L@CIF/MSP"E3H9O6R^DJG>NTQ,*5<-U8V.%[$+X!&;:4\\0Z7(_?W]#Y)=';
export const normalizeCells = (text) => [...text].map((ch) => {
  if (ch === '\n' || maskOfCell(ch) !== null) return ch;
  const i = NABCC.indexOf(ch);
  if (i >= 0) return String.fromCodePoint(0x2800 + i);
  throw new Error(`non-braille character ${JSON.stringify(ch)}`);
}).join('');

// ---------- interchange format ----------
export function serializeSegments(segments, setup = null) {
  const out = ['# helipad-mixed 1'];
  if (setup) out.push('# helipad-setup 1 ' + JSON.stringify(setup));
  for (const s of segments) {
    if (!CODE_RE.test(s.system)) throw new Error(`bad system code ${s.system}`);
    if (!['print', 'braille'].includes(s.kind)) throw new Error(`bad kind ${s.kind}`);
    // Mode C approximation: header carries type+target, body keeps the
    // original print, '~' line shows the intermediate transliteration.
    const approx = s.approx ? ` approx ${s.approx.type}>${s.approx.target}` : '';
    const table = s.table ? ` table=${s.table}` : '';
    out.push(`:: ${s.system} ${s.kind}${approx}${table}`, s.text.replace(/\n+$/, ''));
    if (s.approx) out.push(`~ ${s.approx.transliteration}`);
  }
  return out.join('\n') + '\n';
}
export function parseDocument(text) {
  const lines = text.split('\n');
  if (lines[0] !== '# helipad-mixed 1') throw new Error('missing helipad-mixed header');
  const segments = [];
  let setup = null;
  let cur = null;
  for (const line of lines.slice(1)) {
    const setupMatch = line.match(/^# helipad-setup 1 (.+)$/);
    if (setupMatch && !cur) {
      try { setup = JSON.parse(setupMatch[1]); }
      catch { throw new Error('bad helipad-setup line in document header'); }
      continue;
    }
    const m = line.match(/^:: ([a-z][a-z0-9-]*) (print|braille)(?: approx ([a-z]+)>([a-z][a-z0-9-]*))?(?: table=([A-Za-z0-9._-]+))?$/);
    if (m) {
      cur = { system: m[1], kind: m[2], lines: [],
        ...(m[5] ? { table: m[5] } : {}),
        ...(m[3] ? { approx: { type: m[3], target: m[4], transliteration: null } } : {}) };
      segments.push(cur);
    } else if (cur?.approx && line.startsWith('~ '))
      cur.approx.transliteration = line.slice(2);
    else if (cur) cur.lines.push(line);
    else if (line.trim()) throw new Error(`content before first segment: ${line}`);
  }
  return { setup, segments: segments.map(({ system, kind, lines, approx, table }) =>
    ({ system, kind, text: lines.join('\n').replace(/\n+$/, ''),
      ...(table ? { table } : {}),
      ...(approx ? { approx } : {}) })) };
}
export function parseSegments(text) {
  return parseDocument(text).segments;
}

// ---------- mode B: switch markers ----------
export function markerFor(system) {
  if (!CODE_RE.test(system)) throw new Error(`bad system code ${system}`);
  const letters = [...system].map((c) => {
    if (LETTER[c]) return LETTER[c];
    if (/[0-9]/.test(c)) return LETTER['abcdefghij'[Number(c)]]; // digit as a-j, after hyphen only in practice
    throw new Error(`system code char ${c} not encodable`);
  }).join('');
  return `⠀${FULL}${letters}${FULL}⠀`;
}
// segments: [{system, braille}] -> one Unicode braille string.
// Literal FULL cells in content are doubled.
export function encodeMarkers(segments) {
  return segments.map((s) =>
    markerFor(s.system) + normalizeCells(s.braille).replaceAll(FULL, FULL + FULL)).join('\n');
}
const LETTER_REV = Object.fromEntries(Object.entries(LETTER).map(([k, v]) => [v, k]));
export function decodeMarkers(text) {
  const segments = [];
  let cur = null;
  const push = (ch) => { if (!cur) { if (ch === '⠀' || ch === ' ') return; throw new Error('content before first marker'); } cur.braille += ch; };
  const chars = [...text];
  for (let i = 0; i < chars.length; i++) {
    if (chars[i] === FULL && chars[i + 1] === FULL) { push(FULL); i++; continue; }
    if (chars[i] === FULL) {
      // marker: FULL letters FULL ; surrounding blanks are separators
      let j = i + 1, code = '';
      while (j < chars.length && LETTER_REV[chars[j]]) { code += LETTER_REV[chars[j]]; j++; }
      if (!code || chars[j] !== FULL) throw new Error(`malformed marker at ${i}`);
      cur = { system: code, braille: '' };
      segments.push(cur);
      i = j;
      continue;
    }
    if (chars[i] === '\n') { if (cur) cur.braille += '\n'; continue; }
    push(chars[i]);
  }
  // Strip exactly one separator blank at each segment edge (marker syntax).
  for (const s of segments) s.braille =
    s.braille.replace(/^⠀/, '').replace(/\n⠀$/, '').replace(/\n$/, '');
  return segments;
}

// ---------- mode A: computer-style, per-document table ----------
// Count distinct patterns in Unicode braille text (blank counts).
export function patternMasks(brailleText) {
  brailleText = normalizeCells(brailleText);
  const masks = new Set([0]);
  for (const ch of brailleText) {
    if (ch === '\n') continue;
    const m = maskOfCell(ch);
    if (m === null) throw new Error(`non-braille character ${JSON.stringify(ch)}`);
    masks.add(m);
  }
  return masks;
}
const USABLE = 256 - EXCLUDED_BYTES.length; // 250

// Encode Unicode braille -> {ansi, asc, manifest}.
// <=250 patterns: direct per-document table, no escapes.
// >250: escape scheme. The full cell ⣿ is reserved as escape marker
// (its byte assigned in the table); the 249 most frequent
// patterns are direct (full cell always escaped), the rest are encoded escape-byte + index byte
// (index into manifest.escaped, itself a usable byte value 0..n-1
// remapped through usable bytes). Cost, stated in manifest: on a
// device/reader without escape support each escaped cell shows as
// two cells (full cell + wrong cell) and line lengths grow; helipad
// decodes exactly using the manifest. The .asc alone cannot express
// the escape, so manifest must travel with the pair.
export function encodeComputer(brailleText, { width = 40, linesPerPage = 25 } = {}) {
  brailleText = normalizeCells(brailleText);
  const masks = patternMasks(brailleText);
  const freq = new Map();
  for (const ch of brailleText) {
    const m = maskOfCell(ch);
    if (m !== null) freq.set(m, (freq.get(m) || 0) + 1);
  }
  if (masks.size <= USABLE) {
    const { byteForMask, spareBytes } = assignBytes(masks);
    return {
      ansi: encodeUnicode8(brailleText, byteForMask, { width, linesPerPage }),
      asc: ascTable(byteForMask),
      manifest: { mode: 'computer', patterns: masks.size, usableBytes: USABLE,
        spareBytes: spareBytes.length, escaped: [], escapeCell: null },
    };
  }
  // Escape scheme.
  const byFreq = [...masks].filter((m) => m !== 255)
    .sort((a, b) => (freq.get(b) || 0) - (freq.get(a) || 0) || a - b);
  // Mask 255 is reserved as the escape marker itself, never direct:
  // a literal full cell in content is an escaped pattern like any other.
  const direct = new Set([255, ...byFreq.slice(0, USABLE - 1)]);
  const escaped = [...masks].filter((m) => m === 255 || !direct.has(m))
    .sort((a, b) => a - b);
  const { byteForMask } = assignBytes(direct);
  const usableBytes = [];
  for (let b = 0; b < 256; b++) if (!EXCLUDED_BYTES.includes(b)) usableBytes.push(b);
  if (escaped.length > usableBytes.length)
    throw new Error(`${escaped.length} escaped patterns > ${usableBytes.length} index bytes`);
  const escByte = byteForMask.get(255);
  // Rewrite text: escaped cell -> FULL + index-cell whose byte is the
  // index byte. We encode via a synthetic text where index cells are
  // masks assigned those bytes; simpler: encode direct text with a
  // placeholder mask per escaped cell is impossible (only 249 direct),
  // so build bytes line by line reusing encodeUnicode8 wrapping by
  // first replacing escaped cells with FULL and recording positions.
  // Instead: direct byte stream construction with same wrapping rules
  // is duplicated minimally here via word wrap on cell arrays.
  const cellBytes = (ch) => {
    const m = maskOfCell(ch);
    if (m !== 255 && direct.has(m)) return [byteForMask.get(m)];
    return [escByte, usableBytes[escaped.indexOf(m)]];
  };
  const lines = [];
  for (const para of brailleText.split('\n')) {
    const words = para.split(/[⠀ ]+/).filter(Boolean).map((w) => [...w]);
    if (!words.length) { lines.push([]); continue; }
    let line = [];
    const cellLen = (cells) => cells.reduce((n, c) => n + cellBytes(c).length, 0);
    for (let word of words) {
      while (cellLen(word) > width) {
        if (line.length) { lines.push(line); line = []; }
        let take = 0, len = 0;
        while (take < word.length && len + cellBytes(word[take]).length <= width)
          len += cellBytes(word[take++]).length;
        lines.push(word.slice(0, take)); word = word.slice(take);
      }
      if (!line.length) line = word;
      else if (cellLen(line) + 1 + cellLen(word) <= width) line = [...line, '⠀', ...word];
      else { lines.push(line); line = word; }
    }
    if (line.length) lines.push(line);
  }
  while (lines.length && !lines[lines.length - 1].length) lines.pop();
  const out = [];
  lines.forEach((line, i) => {
    if (i > 0) out.push(13, 10, ...(i % linesPerPage === 0 ? [12] : []));
    for (const c of line) out.push(...cellBytes(c));
  });
  out.push(13, 10);
  return {
    ansi: new Uint8Array(out),
    asc: ascTable(byteForMask),
    manifest: { mode: 'computer-escape', patterns: masks.size, usableBytes: USABLE,
      directPatterns: direct.size, escaped: escaped.map(dotsOfMask),
      escapeCell: '12345678',
      cost: 'escaped cells show as two cells (full + wrong) without escape support; manifest must travel with .asc+.ansi' },
  };
}

// Decode fake-BRF bytes + .asc (+ manifest if escape mode) back to
// Unicode braille. Wrapping is not reversible exactly: lines join
// with a blank, blank line = paragraph, form feed = page break (\n\n).
export function decodeComputer(ansi, asc, manifest = null) {
  const byteToMask = parseAsc(asc);
  const usableBytes = [];
  for (let b = 0; b < 256; b++) if (!EXCLUDED_BYTES.includes(b)) usableBytes.push(b);
  const escapedMasks = manifest?.escaped?.map((dots) =>
    [...dots].reduce((m, c) => m | (1 << (Number(c) - 1)), 0)) || [];
  const escByte = manifest?.escapeCell
    ? [...byteToMask.entries()].find(([, m]) => m === 255)?.[0] : null;
  let out = '';
  for (let i = 0; i < ansi.length; i++) {
    const b = ansi[i];
    if (b === 13) continue;
    if (b === 12) { out += '\n'; continue; }
    if (b === 10) { out += '\n'; continue; }
    if (escByte !== null && b === escByte && manifest.escaped.length) {
      const idx = usableBytes.indexOf(ansi[++i]);
      if (idx < 0 || idx >= escapedMasks.length) throw new Error('bad escape index byte');
      out += String.fromCodePoint(0x2800 + escapedMasks[idx]);
      continue;
    }
    if (!byteToMask.has(b)) throw new Error(`byte ${b} not in .asc table`);
    out += String.fromCodePoint(0x2800 + byteToMask.get(b));
  }
  return out.replace(/\n+$/, '');
}
// Normalised comparison for wrapped round-trips: word sequence.
export const normalizeBraille = (t) =>
  t.split(/[\s⠀]+/).filter(Boolean).join('⠀');

// ---------- mode C: pure BRF (6-dot Braille ASCII only) ----------
// Strict NABCC BRF: no dots 7/8, no .asc table, any BRF reader with
// US table. Switch markers adapt mode B to 6-dot: the full 6-dot
// cell ⠿ (Braille ASCII '=') frames the code:
//     blank ⠿ <source> ⠿ blank            native, e.g.  =nl=
//     blank ⠿ <source>-<type>@<target> ⠿ blank
//                                          approximation, e.g. =ja-r@nl=
// type abbrev: r romaji, p pinyin, s spelled/escaped, t transliteration.
// '@' is cell ⠈ (dots 4). Literal ⠿ in content is doubled (⠿⠿),
// making helipad output unambiguous; a false marker in foreign text
// needs blank + ⠿ + valid code + ⠿ + blank, and ⠿ (=) is rare in
// literary braille (math/music equals is the main collision source,
// hence doubling rather than hoping). Segment input:
// {system, braille, approx?: {type, target, transliteration, original}}
// where braille is the cells to emit (native, or transliteration
// converted in the target system). Encoder throws on any cell with
// dots 7/8 — flagged, never folded to 6-dot.
export const FULL6 = '⠿'; // mask 63, Braille ASCII '='
const APPROX_TYPES = { r: 'romaji', p: 'pinyin', s: 'spelled', t: 'transliteration' };
const APPROX_ABBREV = Object.fromEntries(
  Object.entries(APPROX_TYPES).map(([k, v]) => [v, k]));
const codeCells = (code) => [...code].map((c) => {
  if (LETTER[c]) return LETTER[c];
  if (c === '@') return '⠈';
  throw new Error(`marker code char ${c} not encodable`);
}).join('');
export function markerForBrf(segment) {
  if (!/^[a-z][a-z-]*$/.test(segment.system))
    throw new Error(`mode C marker code must be letters/hyphen: ${segment.system} (register comp8 as "comp")`);
  let code = segment.system;
  if (segment.approx) {
    const abbrev = APPROX_ABBREV[segment.approx.type];
    if (!abbrev) throw new Error(`unknown approximation type ${segment.approx.type}`);
    if (!CODE_RE.test(segment.approx.target))
      throw new Error(`bad target code ${segment.approx.target}`);
    code += `-${abbrev}@${segment.approx.target}`;
  }
  return `⠀${FULL6}${codeCells(code)}${FULL6}⠀`;
}
export function encodePureBrf(segments, { width = 40, linesPerPage = 25 } = {}) {
  const paras = segments.map((s) => {
    const cells = normalizeCells(s.braille);
    const bad = [...cells].filter((ch) => ch !== '\n' && maskOfCell(ch) >= 64);
    if (bad.length) throw new Error(
      `mode C: segment ${s.system} has 7/8-dot cell(s) ` +
      `${[...new Set(bad)].join(' ')} — transliterate or use mode A/B`);
    return markerForBrf(s) + cells.replaceAll(FULL6, FULL6 + FULL6);
  });
  // Word-wrap to width cells, CRLF, form feed per page (BRF shape).
  const lines = [];
  for (const para of paras.join('\n').split('\n')) {
    const words = para.split(/[⠀ ]+/).filter(Boolean);
    if (!words.length) { lines.push(''); continue; }
    let line = '';
    for (let word of words) {
      while ([...word].length > width) {
        if (line) { lines.push(line); line = ''; }
        lines.push([...word].slice(0, width).join(''));
        word = [...word].slice(width).join('');
      }
      if (!line) line = word;
      else if ([...line].length + 1 + [...word].length <= width) line += '⠀' + word;
      else { lines.push(line); line = word; }
    }
    if (line) lines.push(line);
  }
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  const out = [];
  lines.forEach((line, i) => {
    if (i > 0) out.push(13, 10, ...(i % linesPerPage === 0 ? [12] : []));
    for (const ch of line) out.push(NABCC.charCodeAt(maskOfCell(ch)));
  });
  out.push(13, 10);
  return new Uint8Array(out);
}
// Decode pure BRF -> [{system, approx:{type,target}|null, braille}]
// (Unicode cells, word-sequence exact; wrap points are layout).
export function decodePureBrf(bytes) {
  let text = '';
  for (const b of bytes) {
    if (b === 13 || b === 12) continue;
    if (b === 10) { text += '\n'; continue; }
    const mask = NABCC.indexOf(String.fromCharCode(b));
    if (mask < 0) throw new Error(`mode C: byte ${b} not in Braille ASCII set`);
    text += String.fromCodePoint(0x2800 + mask);
  }
  const segments = [];
  let cur = null;
  const chars = [...text];
  const push = (ch) => {
    if (!cur) {
      if (ch === '⠀' || ch === '\n') return;
      throw new Error('mode C: content before first marker');
    }
    cur.braille += ch;
  };
  for (let i = 0; i < chars.length; i++) {
    if (chars[i] === FULL6 && chars[i + 1] === FULL6) { push(FULL6); i++; continue; }
    if (chars[i] === FULL6) {
      let j = i + 1, code = '';
      while (j < chars.length && (LETTER_REV[chars[j]] || chars[j] === '⠈')) {
        code += chars[j] === '⠈' ? '@' : LETTER_REV[chars[j]]; j++;
      }
      if (chars[j] !== FULL6) throw new Error(`mode C: malformed marker at ${i}`);
      const m = code.match(/^([a-z][a-z0-9-]*?)(?:-([a-z])@([a-z][a-z0-9-]*))?$/);
      if (!m) throw new Error(`mode C: bad marker code "${code}"`);
      let approx = null;
      if (m[2]) {
        if (!APPROX_TYPES[m[2]])
          throw new Error(`mode C: unknown approximation type "${m[2]}"`);
        approx = { type: APPROX_TYPES[m[2]], target: m[3] };
      }
      cur = { system: m[1], approx, braille: '' };
      segments.push(cur);
      i = j;
      continue;
    }
    push(chars[i]);
  }
  if (!segments.length) throw new Error('mode C: no markers found');
  for (const s of segments)
    s.braille = s.braille.split(/[\s⠀]+/).filter(Boolean).join('⠀');
  return segments;
}
