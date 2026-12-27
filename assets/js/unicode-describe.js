// Plain-text Unicode descriptions of print characters and braille
// cells, for learning pages.
//
// Why: a braille display or screen reader renders an unknown system's
// cell through the reader's *current* table, so the cell reads as a
// familiar wrong letter — an impossible loop when the page is trying
// to teach that very system. A description like
// "⠩ U+2829 BRAILLE PATTERN DOTS-146 (dots 1-4-6)" is ordinary text:
// speech reads it unambiguously and a braille display shows it in the
// reader's own system, whatever system the cell itself belongs to.
//
// Braille pattern names are algorithmic in Unicode (DOTS- followed by
// the raised dot numbers, BLANK for the empty cell), so they are
// derived here, never table-looked-up. Print character names come
// from tools/unicode-names.json (generated from Unicode data, see
// licenses/unicode-NOTICE.md) and are passed in by build tooling.
import { dotsOf } from './braille-cells.js';

export function codepointLabel(ch) {
  return 'U+' + ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0');
}

export function braillePatternName(cell) {
  const dots = dotsOf(cell);
  if (dots === null) return null;
  if (dots.length === 0) return 'BRAILLE PATTERN BLANK';
  return 'BRAILLE PATTERN DOTS-' + dots.join('');
}

// "⠩ U+2829 BRAILLE PATTERN DOTS-146 (dots 1-4-6)"
// "⠀ U+2800 BRAILLE PATTERN BLANK (blank)"
// Non-braille characters (ASCII pass-through from computer-braille
// tables) are described as print characters when names are given.
export function describeCell(cell, names = {}) {
  const name = braillePatternName(cell);
  if (name === null) return describePrintChar(cell, names);
  const dots = dotsOf(cell);
  const dotText = dots.length ? 'dots ' + dots.join('-') : 'blank';
  return `${cell} ${codepointLabel(cell)} ${name} (${dotText})`;
}

// Multi-cell sequences describe each cell in order.
export function describeCells(cells, names = {}) {
  return [...cells].map((c) => c === ' '
    ? describeCell('⠀', names)
    : describeCell(c, names)).join('; ');
}

// "č U+010D LATIN SMALL LETTER C WITH CARON"
// Falls back to codepoint only if the name table has no entry;
// build tooling treats a missing name as a regeneration prompt.
export function describePrintChar(ch, names = {}) {
  const hex = ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0');
  const name = names[hex];
  if (name) return `${ch} U+${hex} ${name}`;
  const cp = ch.codePointAt(0);
  // Control characters have no formal Unicode name and must not be
  // emitted raw into a page; unassigned codepoints likewise get an
  // honest codepoint-only description.
  return (cp < 0x20 || (cp >= 0x7f && cp <= 0x9f))
    ? `U+${hex} (control character, no Unicode name)`
    : `${ch} U+${hex} (no Unicode name)`;
}

export function printCharName(ch, names = {}) {
  const hex = ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0');
  return names[hex] || null;
}

// Every character of a print word, described in order (contraction
// rows, where the print side is more than one character).
export function describePrintText(text, names = {}) {
  return [...text].map((ch) => describePrintChar(ch, names)).join('; ');
}
