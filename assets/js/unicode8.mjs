// Fake-BRF for 8-dot systems: single-byte ANSI file + .asc device table.
//
// BRF carries 6 dots/cell; dots 7/8 are lost. But some braille
// displays have 8 dots and read a custom table (.asc: "Code Letter"
// header, then "<dots> <letter>" lines) mapping each byte in a text
// file to the 8-dot cell to show. So: assign every cell pattern a
// document or system actually uses to one byte, ship the table + a
// BRF-shaped byte file (40 cells/line, CRLF, form feed per page),
// and 8-dot braille rides through a 6-dot-shaped file.
//
// Byte budget: 256 patterns exist, but bytes that are structural in a
// text file cannot carry cells: NUL, TAB, LF, FF, CR, and Ctrl-Z
// (DOS EOF). That leaves 250 usable bytes, so a *universal* 8-dot
// table is impossible single-byte-per-cell (an escape byte would show
// as a cell on the display). Per-document/per-system tables fit when
// the patterns used number <= 250 incl. blank. Patterns not in the
// assignment are unrepresentable in its table; the encoder flags
// them by throwing, never silently drops or folds a cell.
//
// .asc Letter field: a literal character for A-Z/a-z, otherwise the
// decimal byte value (space = 32, digit bytes as 48-57, high bytes
// decimal). Dots field is concatenated dot numbers, empty for the
// blank cell. Whether a given device accepts decimal codes for every
// byte used, and whether other control bytes (1-8, 11, 14-25, 27-31,
// 127) pass through file reading to table lookup, needs a device
// test on the target display.
//
// Browser-safe: no top-level Node imports. tableMasks() below is the
// one Node-only helper (it reads vendored liblouis table files); it
// loads node:fs lazily and throws in the browser. Everything else is
// pure and shared by the page and the Node check.
export const EXCLUDED_BYTES = [0, 9, 10, 12, 13, 26]; // NUL TAB LF FF CR EOF
export const BLANK_BYTE = 32; // space

export const dotsOfMask = (mask) =>
  [1, 2, 3, 4, 5, 6, 7, 8].filter((d) => mask & (1 << (d - 1))).join('');
export const maskOfCell = (cell) => {
  const cp = cell.codePointAt(0);
  if (cp >= 0x2800 && cp <= 0x28ff) return cp - 0x2800;
  if (cell === ' ') return 0;
  return null;
};


// Distinct cell masks a liblouis table can emit, parsed from its dot
// pattern fields (incl. @-patterns in context rules and 0- blank
// cells in sequences; virtual dots 9/a and hex escapes excluded).
export async function tableMasks(tableFile) {
  if (typeof window !== 'undefined')
    throw new Error('tableMasks reads table files from disk (Node only)');
  const fs = await import('node:fs');
  const masks = new Set();
  const seen = new Set();
  const queue = [tableFile];
  while (queue.length) {
    const file = queue.shift();
    if (seen.has(file)) continue;
    seen.add(file);
    const text = fs.readFileSync(
      new URL('../../vendor/liblouis/tables/' + file, import.meta.url), 'utf8');
    for (const line of text.split('\n')) {
      const s = line.trim();
      if (!s || s.startsWith('#')) continue;
      const toks = s.split(/\s+/);
      if (toks[0] === 'include') { queue.push(toks[1]); continue; }
      let pattern = null;
      for (let i = 0; i < toks.length; i++) {
        const t = toks[i];
        if (/^@[0-8]+(-[0-8]+)*$/.test(t)) { pattern = t.slice(1); break; }
        if (i >= 2 && /^[0-8]+(-[0-8]+)*$/.test(t)) { pattern = t; break; }
        if (i === 1 && ['numsign', 'capsletter', 'begcapsword', 'endcapsword']
          .includes(toks[0]) && /^[0-8]+(-[0-8]+)*$/.test(t)) { pattern = t; break; }
      }
      if (!pattern) continue;
      for (const cell of pattern.split('-')) {
        let mask = 0;
        for (const c of cell) if (c !== '0') mask |= 1 << (Number(c) - 1);
        masks.add(mask);
      }
    }
  }
  return masks;
}

// Assign each used mask a byte: blank -> space; identity (byte = mask)
// where that byte is usable; displaced masks (identity byte excluded
// or taken by blank) get the free usable bytes, both sorted, so the
// assignment is deterministic and regenerable. Throws listing the
// overflow if the system uses more patterns than usable bytes.
export function assignBytes(usedMasks) {
  const usable = [];
  for (let b = 0; b < 256; b++) if (!EXCLUDED_BYTES.includes(b)) usable.push(b);
  const masks = [...usedMasks].sort((a, b) => a - b);
  if (masks.length > usable.length) throw new Error(
    `${masks.length} patterns > ${usable.length} usable bytes; ` +
    `unrepresentable: ${masks.slice(usable.length).map(dotsOfMask).join(' ')}`);
  const byteForMask = new Map();
  const taken = new Set();
  if (masks.includes(0)) { byteForMask.set(0, BLANK_BYTE); taken.add(BLANK_BYTE); }
  const displaced = [];
  for (const m of masks) {
    if (m === 0) continue;
    if (!EXCLUDED_BYTES.includes(m) && !taken.has(m)) {
      byteForMask.set(m, m); taken.add(m);
    } else displaced.push(m);
  }
  const free = usable.filter((b) => !taken.has(b));
  displaced.forEach((m, i) => byteForMask.set(m, free[i]));
  return { byteForMask, spareBytes: free.slice(displaced.length),
    displaced, usableCount: usable.length };
}

// .asc device table text (CRLF), sorted by byte.
export function ascTable(byteForMask) {
  const byByte = [...byteForMask.entries()]
    .map(([mask, byte]) => ({ mask, byte })).sort((a, b) => a.byte - b.byte);
  const lines = ['Code Letter'];
  for (const { mask, byte } of byByte) {
    const letter = (byte >= 65 && byte <= 90) || (byte >= 97 && byte <= 122)
      ? String.fromCharCode(byte) : String(byte);
    lines.push(`${dotsOfMask(mask)} ${letter}`);
  }
  return lines.join('\r\n') + '\r\n';
}

// Parse an .asc table back: byte -> mask. Letter is a literal A-Z/a-z
// or a decimal byte value (the format ascTable emits; also accepts
// other single literal bytes found in some device tables).
export function parseAsc(text) {
  const map = new Map();
  const lines = text.split(/\r\n|\n/);
  if (lines[0] !== 'Code Letter') throw new Error('asc: missing header');
  for (const line of lines.slice(1)) {
    if (!line) continue;
    const sp = line.indexOf(' ');
    const dots = line.slice(0, sp);
    const letter = line.slice(sp + 1);
    const byte = /^[0-9]+$/.test(letter) ? Number(letter)
      : letter.length === 1 ? letter.charCodeAt(0) : NaN;
    if (!(byte >= 0 && byte <= 255)) throw new Error(`asc: bad letter "${letter}"`);
    let mask = 0;
    for (const c of dots) mask |= 1 << (Number(c) - 1);
    if (map.has(byte)) throw new Error(`asc: duplicate byte ${byte}`);
    map.set(byte, mask);
  }
  return map;
}

// Encode Unicode braille text to BRF-shaped bytes. Throws listing
// every unrepresentable cell (mask not in the assignment, or a
// non-braille character) — flagged, never dropped or folded.
export function encodeUnicode8(brailleText, byteForMask,
  { width = 40, linesPerPage = 25 } = {}) {
  const bad = [];
  const encodeLine = (line) => {
    const bytes = [];
    for (const cell of line.replace(/[⠀ ]+$/, '')) {
      const mask = maskOfCell(cell);
      if (mask === null || !byteForMask.has(mask)) {
        bad.push(mask === null ? JSON.stringify(cell) : `dots ${dotsOfMask(mask)}`);
        bytes.push(BLANK_BYTE); // placeholder; we throw below
      } else bytes.push(byteForMask.get(mask));
    }
    return bytes;
  };
  // Word-wrap like formatBrf (words split on blank cells).
  const lines = [];
  for (const para of brailleText.split('\n')) {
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
    if (i > 0) {
      if (i % linesPerPage === 0) out.push(13, 10, 12); // CRLF + FF
      else out.push(13, 10);
    }
    out.push(...encodeLine(line));
  });
  out.push(13, 10);
  if (bad.length) throw new Error(
    `unrepresentable cell(s): ${[...new Set(bad)].join(', ')}`);
  return new Uint8Array(out);
}
