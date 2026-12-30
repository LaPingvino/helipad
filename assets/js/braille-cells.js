// Braille cell helpers + BRF (Braille ASCII / NABCC) formatting.
// Our own code. The dots->ASCII mapping below is the North American
// Braille ASCII Code; tools/generate.mjs verifies it against the
// vendored liblouis table vendor/liblouis/tables/en-us-brf.dis and
// the test suite re-checks that, so the two cannot silently drift.

// Index = dot bitmask (dot1=1, dot2=2, dot3=4, dot4=8, dot5=16, dot6=32).
export const NABCC = [
  ' ', 'A', '1', 'B', "'", 'K', '2', 'L', '@', 'C', 'I', 'F', '/', 'M', 'S', 'P',
  '"', 'E', '3', 'H', '9', 'O', '6', 'R', '^', 'D', 'J', 'G', '>', 'N', 'T', 'Q',
  ',', '*', '5', '<', '-', 'U', '8', 'V', '.', '%', '[', '$', '+', 'X', '!', '&',
  ';', ':', '4', '\\', '0', 'Z', '7', '(', '_', '?', 'W', ']', '#', 'Y', ')', '=',
];

export function dotsOf(cell) {
  const cp = typeof cell === 'number' ? cell : cell.codePointAt(0);
  if (cp < 0x2800 || cp > 0x28ff) return null;
  const bits = cp - 0x2800;
  const dots = [];
  for (let d = 1; d <= 8; d++) if (bits & (1 << (d - 1))) dots.push(d);
  return dots;
}

export function cellFromDots(dots) {
  let bits = 0;
  for (const d of dots) bits |= 1 << (d - 1);
  return String.fromCodePoint(0x2800 + bits);
}

export function dotsLabel(cell) {
  const dots = dotsOf(cell);
  if (dots === null) return cell;
  if (dots.length === 0) return 'blank';
  return 'dots ' + dots.join('-');
}

// Convert one Unicode braille cell to BRF ASCII.
// Dots 7/8 have no NABCC representation: they are dropped and counted,
// so the caller can warn instead of silently losing information.
export function cellToBrf(cell) {
  const cp = cell.codePointAt(0);
  if (cp >= 0x2800 && cp <= 0x28ff) {
    const bits = cp - 0x2800;
    return { ch: NABCC[bits & 0x3f], lostDots78: (bits & 0xc0) !== 0 };
  }
  if (cell === ' ' || cell === '\t') return { ch: ' ', lostDots78: false };
  // Non-braille characters pass through unchanged. This matters for
  // computer-braille tables (e.g. Dutch grade 0) that emit ASCII
  // capitals/digits, which are already valid BRF cells.
  return { ch: cell, lostDots78: false };
}

// Word-wrap braille text (Unicode cells, '\n' = new paragraph/line).
// Words are separated by blank cells / spaces. Long words are split.
export function wrapBraille(text, width) {
  const lines = [];
  for (const para of text.split('\n')) {
    const words = para.split(/[⠀ ]+/).filter((w) => w.length > 0);
    if (words.length === 0) { lines.push(''); continue; }
    let line = '';
    const push = () => { lines.push(line); line = ''; };
    for (let word of words) {
      while ([...word].length > width) {
        if (line) push();
        const cells = [...word];
        lines.push(cells.slice(0, width).join(''));
        word = cells.slice(width).join('');
      }
      if (!line) line = word;
      else if ([...line].length + 1 + [...word].length <= width) line += '⠀' + word;
      else { push(); line = word; }
    }
    if (line) push();
  }
  // Drop trailing blank lines, keep internal ones.
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

// Format as BRF: CRLF line endings, form feed between pages,
// no trailing spaces. Returns { text, lostDots78 }.
export function formatBrf(brailleText, { width = 40, linesPerPage = 25 } = {}) {
  const lines = wrapBraille(brailleText, width);
  let lost = 0;
  const pages = [];
  for (let i = 0; i < lines.length; i += linesPerPage) {
    const page = lines.slice(i, i + linesPerPage).map((line) =>
      [...line].map((cell) => {
        const r = cellToBrf(cell);
        if (r.lostDots78) lost++;
        return r.ch;
      }).join('').replace(/ +$/, ''));
    pages.push(page.join('\r\n'));
  }
  return { text: pages.join('\r\n\f') + '\r\n', lostDots78: lost, lineCount: lines.length, pageCount: pages.length };
}

// Same layout, Unicode braille cells.
export function formatUnicode(brailleText, { width = 40, linesPerPage = 25 } = {}) {
  const lines = wrapBraille(brailleText, width);
  const pages = [];
  for (let i = 0; i < lines.length; i += linesPerPage) {
    pages.push(lines.slice(i, i + linesPerPage)
      .map((l) => l.replace(/[⠀ ]+$/, '')).join('\r\n'));
  }
  return { text: pages.join('\r\n\f') + '\r\n', lineCount: lines.length, pageCount: pages.length };
}

// BRF.asc: device table (.asc) mapping every Braille-ASCII byte
// (space..underscore) to its 6-dot cell, for readers in ANSI /
// codepage mode that would otherwise show uppercase BRF bytes as
// capitals with dot 7. CRLF/FF stay structural (not in the table).
// Letter field: literal A-Z/a-z, else decimal byte (device format).
// Diagnostic variants (dot 7 still showing — which door is shut?):
//   lowercase: also map a-z bytes to the same cells as A-Z, for a
//     sample book whose A-Z bytes are lowercased, in case the device
//     adds dot 7 for uppercase bytes before table lookup.
//   literal: literal punctuation in the Letter field instead of
//     decimal codes, in case decimal codes are rejected. Space and
//     digit bytes stay decimal: a literal space is invisible and a
//     literal digit is indistinguishable from a decimal code.
export function brfAscTable({ lowercase = false, literal = false } = {}) {
  const lines = ['Code Letter'];
  const entries = NABCC.map((ch, mask) => ({ ch, mask }));
  if (lowercase)
    for (const { ch, mask } of [...entries])
      if (/[A-Z]/.test(ch)) entries.push({ ch: ch.toLowerCase(), mask });
  entries.sort((a, b) => a.ch.charCodeAt(0) - b.ch.charCodeAt(0));
  for (const { ch, mask } of entries) {
    const dots = [1,2,3,4,5,6].filter((d) => mask & (1 << (d-1))).join('');
    const byte = ch.charCodeAt(0);
    const letter = /[A-Za-z]/.test(ch) ||
      (literal && ch !== ' ' && !/[0-9]/.test(ch)) ? ch : String(byte);
    lines.push(`${dots} ${letter}`.trim());
  }
  return lines.join('\r\n') + '\r\n';
}
