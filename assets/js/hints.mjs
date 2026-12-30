// Hint system: configurable preferences + per-file setup.
//
// Two different things, kept apart in the UI and in the data:
//   "my usual preferences" — ordered language list, preferred
//     braille system/grade per language, preferred output mode,
//     transliteration preference. Persisted in localStorage,
//     exportable/importable as JSON.
//   "this file" setup — languages actually present in a document
//     (most common first), system chosen per language for this
//     file, output mode. Travels in the mixed interchange header
//     and as a sidecar JSON, so reopening restores it.
//
// Hints break ties in the heuristics; they never override
// confident evidence. When a hint decides, the reason says so.

export const PREFERENCES_KEY = 'helipad.preferences';
export const DOCUMENT_SETUP_KEY = 'helipad.documentSetup';

// Language code -> default table/system file. Codes match the
// mixed-document system codes (mixed.mjs SYSTEMS).
export const DEFAULT_SYSTEMS = {
  en: 'en-ueb-g1.ctb', cs: 'cs.tbl', nl: 'nl-NL-g0.utb',
  de: 'de-g1.ctb', ja: 'ja-tenji', kan: 'ja-kantenji.utb',
  eo: 'eo.tbl', fr: 'fr-bfu-comp6.utb', es: 'es-g1.ctb',
  pt: 'pt-pt-g1.utb', it: 'it-it-comp6.utb', pl: 'pl.tbl',
  tr: 'tr-g1.ctb', ru: 'ru-ru-g1.ctb', uk: 'uk.utb', bg: 'bg.utb',
  sr: 'sr-g1.ctb', mk: 'mk-g1.utb', el: 'el.ctb', ar: 'ar.tbl',
  fa: 'fa-ir-g1.utb', he: 'he-IL.utb', ko: 'ko-g1.ctb',
  zh: 'zhcn-g1.ctb', hy: 'hy.tbl', ka: 'ka.utb', hi: 'hi.tbl',
  th: 'th-g1.ctb', no: 'no-no-g1.ctb', sv: 'sv-6g1d.ctb',
  da: 'da-dk-g16.ctb',
};
const DEFAULT_GRADES = { bg: '1', ru: '1', de: '1', en: '1', cs: '1',
  ja: '1', nl: '0', fr: '1', es: '1', no: '1', sv: '1', da: '1',
  it: '1', pt: '1' };
export const TRANSLITERATIONS = ['native', 'romaji', 'pinyin', 'transliteration'];

export function defaultPreferences() {
  return {
    version: 1,
    kind: 'helipad-preferences',
    // Sensible polyglot seed; order and systems are editable.
    languages: ['bg', 'ru', 'de', 'en', 'cs', 'ja', 'nl', 'fr', 'es',
      'no', 'sv', 'da', 'it', 'pt'].map((code) => ({
      code,
      system: DEFAULT_SYSTEMS[code],
      grade: DEFAULT_GRADES[code] || '',
      transliteration: code === 'ja' ? 'romaji' : 'native',
    })),
    outputMode: 'B',
    sixDotDisplay: false,
  };
}

const CODE_RE = /^[a-z][a-z0-9-]*$/;

// Validate/normalise anything that claims to be preferences
// (localStorage, imported JSON). Unknown fields are dropped,
// duplicates removed keeping first (highest priority) occurrence.
export function normalizePreferences(input) {
  const base = defaultPreferences();
  if (!input || typeof input !== 'object') return base;
  const seen = new Set();
  const languages = [];
  for (const entry of Array.isArray(input.languages) ? input.languages : []) {
    const code = typeof entry === 'string' ? entry : entry?.code;
    if (!code || !CODE_RE.test(code) || seen.has(code)) continue;
    seen.add(code);
    languages.push({
      code,
      system: typeof entry?.system === 'string' && entry.system
        ? entry.system : (DEFAULT_SYSTEMS[code] || ''),
      grade: typeof entry?.grade === 'string' ? entry.grade : '',
      transliteration: TRANSLITERATIONS.includes(entry?.transliteration)
        ? entry.transliteration : 'native',
    });
  }
  return {
    version: 1,
    kind: 'helipad-preferences',
    languages: languages.length ? languages : base.languages,
    // 6-dot display mode hides 8-dot options; mixed output is
    // then pure BRF (mode C) only.
    sixDotDisplay: input.sixDotDisplay === true,
    outputMode: input.sixDotDisplay === true ? 'C'
      : ['A', 'B', 'C'].includes(input.outputMode)
        ? input.outputMode : base.outputMode,
  };
}

export function parsePreferences(text) {
  let data;
  try { data = JSON.parse(text); }
  catch { throw new Error('preferences file is not valid JSON'); }
  if (data?.kind && data.kind !== 'helipad-preferences')
    throw new Error(`not a HELIPAD preferences file (kind: ${data.kind})`);
  return normalizePreferences(data);
}

export const serializePreferences = (prefs) =>
  JSON.stringify(normalizePreferences(prefs), null, 2) + '\n';

// Hint accessors. `hints` may be a preferences object, a plain
// ordered array of codes, or null/undefined (no hints).
export function hintCodes(hints) {
  if (!hints) return [];
  if (Array.isArray(hints))
    return hints.map((h) => (typeof h === 'string' ? h : h?.code)).filter(Boolean);
  return normalizePreferences(hints).languages.map((l) => l.code);
}
export function hintRank(hints, code) {
  const i = hintCodes(hints).indexOf(code);
  return i === -1 ? Infinity : i;
}
export function preferenceFor(hints, code) {
  if (!hints || Array.isArray(hints)) return null;
  return normalizePreferences(hints).languages.find((l) => l.code === code) || null;
}
// Highest-priority hinted code among candidates, or null.
export function bestHint(hints, candidates) {
  const codes = hintCodes(hints);
  return codes.find((c) => candidates.includes(c)) || null;
}

// ---------- per-file setup ----------
// Languages present, most common first (by characters, then
// sections), with the system/grade in force for this file.
export function documentSetupFromSegments(segments, outputMode = 'B', prefs = null) {
  const byCode = new Map();
  for (const seg of segments) {
    const code = seg.system;
    const entry = byCode.get(code) || {
      code, sections: 0, characters: 0,
      system: seg.table || preferenceFor(prefs, code)?.system ||
        DEFAULT_SYSTEMS[code] || '',
      grade: preferenceFor(prefs, code)?.grade || '',
      transliteration: seg.approx?.type ||
        preferenceFor(prefs, code)?.transliteration || 'native',
    };
    entry.sections++;
    entry.characters += [...(seg.text || '')].length;
    if (seg.table) entry.system = seg.table;
    byCode.set(code, entry);
  }
  return {
    version: 1,
    kind: 'helipad-document-setup',
    languages: [...byCode.values()].sort((a, b) =>
      b.characters - a.characters || b.sections - a.sections ||
      a.code.localeCompare(b.code)),
    outputMode: ['A', 'B', 'C'].includes(outputMode) ? outputMode : 'B',
  };
}

export function normalizeDocumentSetup(input) {
  if (!input || typeof input !== 'object') return null;
  if (input.kind && input.kind !== 'helipad-document-setup') return null;
  const seen = new Set();
  const languages = [];
  for (const entry of Array.isArray(input.languages) ? input.languages : []) {
    const code = typeof entry === 'string' ? entry : entry?.code;
    if (!code || !CODE_RE.test(code) || seen.has(code)) continue;
    seen.add(code);
    languages.push({
      code,
      sections: Number(entry?.sections) || 0,
      characters: Number(entry?.characters) || 0,
      system: typeof entry?.system === 'string' ? entry.system : '',
      grade: typeof entry?.grade === 'string' ? entry.grade : '',
      transliteration: TRANSLITERATIONS.includes(entry?.transliteration)
        ? entry.transliteration : 'native',
    });
  }
  return {
    version: 1,
    kind: 'helipad-document-setup',
    languages,
    outputMode: ['A', 'B', 'C'].includes(input.outputMode)
      ? input.outputMode : 'B',
  };
}

export function parseDocumentSetup(text) {
  let data;
  try { data = JSON.parse(text); }
  catch { throw new Error('setup file is not valid JSON'); }
  const setup = normalizeDocumentSetup(data);
  if (!setup) throw new Error('not a HELIPAD document setup file');
  return setup;
}
export const serializeDocumentSetup = (setup) =>
  JSON.stringify(normalizeDocumentSetup(setup), null, 2) + '\n';

// Apply a setup (this file) or preferences (usual) to segments:
// chosen table per language, and a transliteration approximation
// prefilled for ja/kan/zh when the preference asks for one and the
// segment does not already carry one. Returns new segment objects.
export function applySetupToSegments(segments, setupOrPrefs) {
  const setup = normalizeDocumentSetup(setupOrPrefs);
  const prefs = setup ? null : normalizePreferences(setupOrPrefs);
  const entryFor = (code) => setup
    ? setup.languages.find((l) => l.code === code)
    : prefs.languages.find((l) => l.code === code);
  const target = (setup?.languages || prefs.languages)
    .map((l) => l.code).find((c) => ['en', 'nl', 'de', 'cs', 'eo'].includes(c)) || 'en';
  return segments.map((seg) => {
    const entry = entryFor(seg.system);
    const out = { ...seg };
    if (entry?.system && entry.system !== 'ja-tenji') out.table = entry.system;
    else if (entry?.system === 'ja-tenji') delete out.table;
    const translit = entry?.transliteration;
    if (!out.approx && translit && translit !== 'native' &&
        ['ja', 'kan', 'zh'].includes(seg.system)) {
      out.approx = {
        type: seg.system === 'zh' && translit === 'romaji' ? 'pinyin' : translit,
        target,
        transliteration: '',
      };
    }
    return out;
  });
}
