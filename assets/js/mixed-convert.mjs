// Mixed-braille conversion core, shared by the main converter
// (index.html, segment list UI) and the legacy mixed page wiring.
// DOM-free: tools/mixed-check.mjs tests the exact code the pages run.
//
// Segments are {system, kind, text, approx?}; kind "print" derives
// braille via that system's table/converter, "braille" is Unicode
// cells already. Modes A/B/C as in mixed.mjs. Everything runs in
// the browser; text never leaves the device.

import { translate } from './liblouis-wrapper.js';
import { convertTenji } from './tenji.js';
import { parseSegments, encodeMarkers, encodeComputer, encodePureBrf,
  normalizeCells, SYSTEMS } from './mixed.mjs';

// Print-kind derivation per system. mus/comp8 are braille-kind only:
// there is no verified print->cells derivation for them here (music
// braille in particular is not generated; supplied cells pass
// through as-is), so print input for them is a clear error, never a
// guess.
export const TABLES = {
  nl: 'nl-NL-g0.utb', cs: 'cs.tbl', eo: 'eo.tbl',
  en: 'en-ueb-g1.ctb', de: 'de-g1.ctb', kan: 'ja-kantenji.utb',
  fr: 'fr-bfu-comp6.utb', es: 'es-g1.ctb', pt: 'pt-pt-g1.utb',
  it: 'it-it-comp6.utb', pl: 'pl.tbl', tr: 'tr-g1.ctb',
  ru: 'ru-ru-g1.ctb', uk: 'uk.utb', bg: 'bg.utb', sr: 'sr-g1.ctb',
  mk: 'mk-g1.utb', el: 'el.ctb', ar: 'ar.tbl', fa: 'fa-ir-g1.utb',
  he: 'he-IL.utb', ko: 'ko-g1.ctb', zh: 'zhcn-g1.ctb',
  hy: 'hy.tbl', ka: 'ka.utb', hi: 'hi.tbl', th: 'th-g1.utb',
  no: 'no-no-g1.ctb', sv: 'sv-6g1d.ctb', da: 'da-dk-g16.ctb',
};
export const BRAILLE_ONLY = ['mus', 'comp8'];

// Derive native braille cells for one segment. Tenji warnings are
// collected into `warnings` ({system, char, index, kind}) and must be
// surfaced to the user as text; the cells contain the converter's
// placeholder for flagged characters.
export async function deriveBraille(segment, warnings = []) {
  const { system, kind, text } = segment;
  if (kind === 'braille') return normalizeCells(text);
  if (BRAILLE_ONLY.includes(system)) throw new Error(
    `segment "${system} print": ${system} is braille-kind only here — ` +
    `supply Unicode braille cells as ":: ${system} braille" instead ` +
    `(no print-to-${system} conversion is offered)`);
  if (system === 'ja') {
    const r = convertTenji(text);
    for (const w of r.warnings) warnings.push({ system, ...w });
    return r.braille;
  }
  // A per-file/preference table choice (grade) wins over the
  // default table for the system.
  const table = segment.table || TABLES[system];
  if (!table) throw new Error(
    `unknown system "${system}" — known systems: ` +
    `${Object.keys(SYSTEMS).join(', ')}`);
  const lines = [];
  for (const line of text.split('\n'))
    lines.push(line === '' ? '' : await translate(table, line));
  return lines.join('\n');
}

// Segments ready for a mode encoder: [{system, braille, approx?}].
// Mode C: an approx segment's cells are its transliteration derived
// in the target system (the original is labelled in the marker, not
// present in the BRF); comp8 registers as "comp" in mode C markers
// (letters/hyphen only). Modes A/B always use native cells and
// ignore approx — nothing is approximated there.
export async function deriveForMode(segments, mode, warnings = []) {
  const out = [];
  for (const s of segments) {
    if (mode === 'C' && s.approx) {
      if (!s.approx.transliteration) throw new Error(
        `segment "${s.system}": approx ${s.approx.type}>${s.approx.target} ` +
        `has no "~ transliteration" line — mode C needs the ` +
        `transliteration text to convert`);
      const target = s.approx.target;
      const braille = await deriveBraille(
        { system: target, kind: 'print', text: s.approx.transliteration },
        warnings);
      out.push({ system: s.system === 'comp8' ? 'comp' : s.system,
        approx: { type: s.approx.type,
          target: target === 'comp8' ? 'comp' : target },
        braille });
    } else {
      out.push({ system: mode === 'C' && s.system === 'comp8' ? 'comp' : s.system,
        braille: await deriveBraille(s, warnings) });
    }
  }
  return out;
}

// Plain-language readme that travels with the two device files.
// (Internally this data is the manifest; the user never sees that
// word — two files and one instruction is the whole story.)
function readmeText(manifest, bookName, tableName) {
  const lines = [
    'Two files for your braille reader:',
    `  ${bookName}  — the ANSI book (.txt file, one character per cell)`,
    `  ${tableName}  — its table`,
    '',
    'Load the table on the device, then open the book.',
    'Keep the two files together; the book only reads correctly',
    'with its own table active.',
    '',
    `Cell patterns used: ${manifest.patterns} of ${manifest.usableBytes} possible.`,
  ];
  if (manifest.escaped?.length) {
    lines.push('',
      'This book uses more patterns than one table can hold, so some',
      'rare cells are written as two characters (a full cell first).',
      'On a reader that does not know this trick those cells show as',
      'two cells. The details, for whoever converts it back:',
      `  direct patterns: ${manifest.directPatterns}`,
      `  two-character patterns (dots): ${manifest.escaped.join(' ')}`,
      `  first character of the pair (dots): ${manifest.escapeCell}`);
  }
  return lines.join('\n') + '\n';
}

// Full conversion for one mode. Returns {preview, downloads, info,
// warnings}; downloads are {name, data (string|Uint8Array), type}.
// Throws with a user-readable message on any problem — errors are
// flagged, never folded or guessed.
export const DEMO_DOCUMENT = `# helipad-mixed 1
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

export async function buildOutputs(sourceText, mode) {
  return buildOutputsFromSegments(parseSegments(sourceText), mode);
}

export async function buildOutputsFromSegments(segments, mode) {
  if (!segments.length) throw new Error('no segments found — add at least one segment');
  const warnings = [];
  const derived = await deriveForMode(segments, mode, warnings);
  if (mode === 'A') {
    const preview = derived.map((s) => s.braille).join('\n');
    const { ansi, asc, manifest } = encodeComputer(preview);
    return { preview, warnings, manifest,
      info: 'two files for your device: ANSI book mixed-book.txt and its ' +
        'table mixed-book.asc — load the table, then open the book',
      downloads: [
        { name: 'mixed-book.txt', data: ansi, type: 'application/octet-stream' },
        { name: 'mixed-book.asc', data: asc, type: 'text/plain' },
        { name: 'mixed-book-readme.txt',
          data: readmeText(manifest, 'mixed-book.txt', 'mixed-book.asc'),
          type: 'text/plain' },
      ] };
  }
  if (mode === 'B') {
    const preview = encodeMarkers(derived);
    const { ansi, asc, manifest } = encodeComputer(preview);
    return { preview, warnings, manifest,
      info: 'two files for your device: ANSI book mixed-markers-book.txt and ' +
        'its table mixed-markers-book.asc — load the table, then open the book',
      downloads: [
        { name: 'mixed-markers.txt', data: preview + '\n', type: 'text/plain;charset=utf-8' },
        { name: 'mixed-markers-book.txt', data: ansi, type: 'application/octet-stream' },
        { name: 'mixed-markers-book.asc', data: asc, type: 'text/plain' },
        { name: 'mixed-markers-readme.txt',
          data: readmeText(manifest, 'mixed-markers-book.txt',
            'mixed-markers-book.asc'),
          type: 'text/plain' },
      ] };
  }
  if (mode === 'C') {
    const brf = encodePureBrf(derived);
    const preview = [...brf].map((b) => String.fromCharCode(b)).join('');
    return { preview, warnings, manifest: null,
      info: `${brf.length} bytes, pure Braille ASCII (6-dot)`,
      downloads: [
        { name: 'mixed.brf', data: brf, type: 'application/octet-stream' },
      ] };
  }
  throw new Error(`unknown mode "${mode}" (expected A, B or C)`);
}

