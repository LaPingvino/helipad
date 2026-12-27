// Auto-match + auto-splitting for the mixed converter.
//
// Deterministic heuristics, no model, no network: script runs
// (Unicode script property) plus, inside Latin text, diacritic
// profiles and stopwords per sentence. Every result is a
// *suggestion*: segments carry `reason` and `uncertain`, the UI
// never switches silently, and the user can edit/merge/split.
//
// Hints (hints.mjs preferences): an ordered language list that
// breaks ties and seeds document-pair inference. Confident
// evidence always beats a hint; when a hint decides, the segment
// reason says "chose X from your preferences — please check".
//
// Honest limits: Latin language detection is only as good as the
// profiles below (short or diacritic-free sentences are often
// ambiguous and inherit context, flagged uncertain); Cyrillic
// defaults to Russian unless distinctive letters say otherwise;
// a Han-only run is suggested as kantenji but could be Chinese;
// Arabic-script defaults to Arabic unless Persian letters appear.

import { hintCodes, hintRank, bestHint } from './hints.mjs';

const SCRIPT_RES = [
  ['Latin', /\p{Script=Latin}/u],
  ['Cyrillic', /\p{Script=Cyrillic}/u],
  ['Greek', /\p{Script=Greek}/u],
  ['Arabic', /\p{Script=Arabic}/u],
  ['Hebrew', /\p{Script=Hebrew}/u],
  ['Hiragana', /\p{Script=Hiragana}/u],
  ['Katakana', /\p{Script=Katakana}/u],
  ['Han', /\p{Script=Han}/u],
  ['Hangul', /\p{Script=Hangul}/u],
  ['Armenian', /\p{Script=Armenian}/u],
  ['Georgian', /\p{Script=Georgian}/u],
  ['Devanagari', /\p{Script=Devanagari}/u],
  ['Thai', /\p{Script=Thai}/u],
  ['Braille', /[\u2800-\u28ff]/u],
];

export function scriptOf(ch) {
  for (const [name, re] of SCRIPT_RES) if (re.test(ch)) return name;
  return null; // neutral: space, punctuation, digits, symbols
}

export function scriptsIn(text) {
  const found = new Set();
  for (const ch of text) {
    const s = scriptOf(ch);
    if (s) found.add(s);
  }
  return [...found];
}

// Script -> suggested mixed system code (see mixed.mjs SYSTEMS).
const SCRIPT_SYSTEM = {
  Greek: 'el', Hebrew: 'he', Hangul: 'ko', Armenian: 'hy',
  Georgian: 'ka', Devanagari: 'hi', Thai: 'th',
  Hiragana: 'ja', Katakana: 'ja', Han: 'kan', Braille: 'comp8',
};

// Latin profiles: strong = letters (almost) unique to the language,
// weak = shared diacritics, words = stopwords, seq = letter patterns.
const LATIN = {
  cs: { strong: 'ěščřžďťňůľĺäô', weak: 'áéíóúý', seq: [],
    words: 'a v se na je to s z do i o po k jako ale za pro tak si u od nebo už jsou byl byla bylo být má jeho její tento tato dobrý den děkuji prosím ano ahoj jak máš máte lekce slovíčka dialog cvičení' },
  eo: { strong: 'ĉĝĥĵŝŭ', weak: '', seq: [],
    words: 'la kaj estas de en mi vi li ŝi ni ili ne ke por kun sur al el ankaŭ sed aŭ ĉar se pri post antaŭ' },
  de: { strong: 'ß', weak: 'äöü', seq: ['sch', 'ung', 'heit', 'keit', 'ei', 'ie'],
    words: 'der die das und ist ein eine den von zu mit sich des auf für im dem nicht als auch an werden aus er hat dass sie nach wird bei einer um am sind noch wie einem über einen so zum haben nur oder aber vor sehr bis mehr durch man sein war ich' },
  nl: { strong: 'ĳ', weak: 'ëïéè', seq: ['ij', 'sch', 'aa', 'ee', 'oo', 'uu', 'ng', 'oe', 'ui'],
    words: 'het een van ik dat die in op te aan met zijn er maar om hem door over ze uit ook als bij nog zal mij dit deze naar voor wel niet is geen meer kunnen worden hebben heeft wordt tot nu dan wat wie waar wanneer waarom hoe mijn haar hun ons uw af onder tussen zonder tegen tijdens dit' },
  en: { strong: '', weak: '', seq: ['th', 'wh', 'ing', 'tion', 'ough'],
    words: 'the and is are this that with for you have not but was were they from one all would there their what so up out if about who get which go me when make can like time no just him know take people into year your good some could them see other than then now look only come its over think also back after use two how our work first well way even new want because any these give day most lesson vocabulary dialogue exercise translate greetings chapter unit grammar pronunciation words word' },
  fr: { strong: 'œæ', weak: 'àâçéèêëîïôùûüÿ', seq: ['eau', 'ais', 'tion', 'ment'],
    words: 'le la les de des du un une est et à au aux en dans que qui pour pas sur plus par ce il ne se son je tu nous vous ils elles' },
  es: { strong: 'ñ¡¿', weak: 'áéíóúü', seq: ['ción', 'mente', 'll'],
    words: 'el la los las de un una es y en que del se por para con no su al lo como más pero sus le ya o este esta' },
  pt: { strong: 'ãõ', weak: 'çáéíóúâêôà', seq: ['ção', 'mente', 'nh', 'lh'],
    words: 'o a os as de um uma é e em que do da dos das por para com não seu sua ao aos como mais mas eu você ele ela nós' },
  it: { strong: '', weak: 'àèéìòù', seq: ['zione', 'mente', 'gli', 'che'],
    words: 'il lo la i gli le di un una è e in che del della per con non suo sua al alla come più ma io tu lui lei noi voi loro' },
  pl: { strong: 'ąćęłńśźż', weak: 'ó', seq: ['szcz', 'prz', 'rz'],
    words: 'i w z na nie to się że do tak jak ale po za od przez dla jest są był była ja ty on ona my wy oni' },
  tr: { strong: 'ğışİ', weak: 'çöü', seq: [],
    words: 'bir ve bu da de ne çok için gibi daha en hiç kadar sonra önce ben sen o biz siz onlar' },
  no: { strong: '', weak: 'æøåé', seq: [],
    words: 'og er det som på til av for med at har ikke jeg du han hun vi dere de en et den denne dette være vil kan skal fra om men så også etter før' },
  sv: { strong: '', weak: 'äöåé', seq: [],
    words: 'och är det som på till av för med att har inte jag du han hon vi ni de en ett den denna detta vara vill kan ska från om men så också efter före' },
  da: { strong: '', weak: 'æøåé', seq: [],
    words: 'og er det som på til af for med at har ikke jeg du han hun vi I de en et den denne dette være vil kan skal fra om men så også efter før' },
};
for (const p of Object.values(LATIN)) p.wordSet = new Set(p.words.split(' '));

// Score Latin text against the profiles. Returns ranked
// [{system, score, reasons}] — reasons are human-readable evidence.
export function detectLatin(text, hints = null) {
  const lower = text.toLowerCase();
  const words = lower.match(/[\p{L}]+/gu) || [];
  const ranked = [];
  for (const [system, p] of Object.entries(LATIN)) {
    let score = 0;
    const reasons = [];
    for (const ch of new Set(lower)) {
      if (p.strong.includes(ch)) { score += 4; reasons.push(`letter ${ch}`); }
      else if (p.weak.includes(ch)) { score += 1; reasons.push(`letter ${ch}`); }
    }
    const hits = words.filter((w) => p.wordSet.has(w));
    if (hits.length) {
      score += hits.length * 2;
      reasons.push(`words ${[...new Set(hits)].slice(0, 4).join('/')}`);
    }
    for (const seq of p.seq) {
      const n = lower.split(seq).length - 1;
      if (n) score += Math.min(n, 3);
    }
    ranked.push({ system, score, reasons });
  }
  // Raw score first; hint order only breaks exact ties here.
  ranked.sort((a, b) => b.score - a.score ||
    hintRank(hints, a.system) - hintRank(hints, b.system) ||
    a.system.localeCompare(b.system));
  return ranked;
}

function latinSegment(text, contextSystem, defaultSystem, hints = null) {
  const ranked = detectLatin(text, hints);
  const scores = Object.fromEntries(ranked.map((r) => [r.system, r.score]));
  const [best, second] = ranked;
  const confident = best.score >= 4 && best.score - (second?.score || 0) >= 3;
  if (confident) return { system: best.system, kind: 'print', text,
    uncertain: false, reason: `Latin, ${best.reasons.join(', ')}`, _scores: scores };
  // Ambiguous: a hinted language with close evidence (within 2 of
  // the best score) wins over unhinted/weakly-hinted rivals.
  const close = ranked.filter((r) => r.score > 0 && best.score - r.score <= 2)
    .map((r) => r.system);
  const hinted = bestHint(hints, close);
  if (hinted) return { system: hinted, kind: 'print', text, uncertain: true,
    reason: `Latin, evidence is close (${close.join('/')}); ` +
      `chose ${hinted} from your preferences — please check`,
    _scores: scores };
  const system = contextSystem || defaultSystem;
  return { system, kind: 'print', text, uncertain: true,
    reason: best.score > 0
      ? `Latin, weak evidence for ${best.system} (${best.reasons.join(', ') || 'letter patterns'}); kept ${system} — please check`
      : `Latin, no language evidence; kept ${system} — please check`,
    _scores: scores };
}

function cyrillicSegment(text, hints = null) {
  const checks = [
    ['uk', 'іїєґІЇЄҐ', 'Ukrainian letters'],
    ['sr', 'ђћџљњЂЋЏЉЊ', 'Serbian letters'],
    ['mk', 'ѓќѕЃЌЅ', 'Macedonian letters'],
    ['bg', 'ъЪ', 'Bulgarian ъ (also Russian hard sign)'],
    ['ru', 'ыэёщЫЭЁЩ', 'Russian letters'],
  ];
  for (const [system, letters, why] of checks) {
    if ([...text].some((c) => letters.includes(c)))
      return { system, kind: 'print', text,
        uncertain: system === 'bg', reason: `Cyrillic, ${why}` };
  }
  const hinted = bestHint(hints, ['ru', 'bg', 'uk', 'sr', 'mk']);
  if (hinted) return { system: hinted, kind: 'print', text, uncertain: true,
    reason: `Cyrillic, no distinctive letters; chose ${hinted} ` +
      'from your preferences — please check' };
  return { system: 'ru', kind: 'print', text, uncertain: true,
    reason: 'Cyrillic, no distinctive letters; Russian suggested — could be Bulgarian/Ukrainian/Serbian, please check' };
}

function scriptSegment(script, text, hints = null) {
  if (script === 'Cyrillic') return cyrillicSegment(text, hints);
  if (script === 'Arabic') {
    return /[پچگژ]/.test(text)
      ? { system: 'fa', kind: 'print', text, uncertain: false,
          reason: 'Arabic script, Persian letters' }
      : (() => { const hinted = bestHint(hints, ['ar', 'fa']);
          return hinted
            ? { system: hinted, kind: 'print', text, uncertain: true,
                reason: `Arabic script; chose ${hinted} from your preferences — please check` }
            : { system: 'ar', kind: 'print', text, uncertain: true,
                reason: 'Arabic script; Arabic suggested — could be Persian/Urdu, please check' };
        })();
  }
  if (script === 'Han') {
    const hinted = bestHint(hints, ['kan', 'zh', 'ja']);
    const system = hinted === 'ja' ? 'kan' : (hinted || 'kan');
    return { system, kind: 'print', text, uncertain: true,
      reason: hinted
        ? `Han characters; chose ${system} from your preferences — please check`
        : 'Han characters; kantenji suggested — could be Chinese (zh), please check' };
  }
  if (script === 'Braille') return { system: 'comp8', kind: 'braille', text,
    uncertain: true,
    reason: 'already Unicode braille cells; computer braille suggested — please check' };
  const system = SCRIPT_SYSTEM[script];
  return { system, kind: 'print', text, uncertain: false,
    reason: `${script} script` };
}

// Split one paragraph into script runs; neutral characters
// (spaces, punctuation, digits) attach to the preceding run, or to
// the following run at the start. Text is preserved exactly across
// runs (before per-segment trimming).
function scriptRuns(text) {
  const runs = [];
  let pendingNeutral = '';
  for (const ch of text) {
    const script = scriptOf(ch);
    if (!script) {
      if (runs.length) runs[runs.length - 1].text += ch;
      else pendingNeutral += ch;
      continue;
    }
    const last = runs[runs.length - 1];
    if (last && last.script === script) last.text += ch;
    else runs.push({ script, text: pendingNeutral + ch });
    pendingNeutral = '';
  }
  if (!runs.length && text.trim()) runs.push({ script: null, text });
  return runs;
}

const SENTENCE_RE = /[^.!?…]+(?:[.!?…]+["'”’)\]]*)?\s*/g;

function splitLatinRun(text, contextSystem, defaultSystem, hints = null) {
  const sentences = (text.match(SENTENCE_RE) || [text])
    .map((s) => s.trim()).filter(Boolean);
  const out = [];
  let context = contextSystem;
  for (const sentence of sentences) {
    const seg = latinSegment(sentence, context, defaultSystem, hints);
    if (!seg.uncertain) context = seg.system;
    out.push(seg);
  }
  return out;
}

// A short line with a separator — vocabulary lists ("kůň — horse"),
// glossaries, exercise prompts ("Translate: kůň, pes") — is two
// sections, not one. Both sides must be short; long prose with an
// em dash stays one section. Column tags let the document-level
// pass learn "left column is Czech, right column is English" from
// the confident lines and apply it to the ambiguous ones (pes,
// voda carry no diacritic evidence on their own).
const LIST_LINE_RE = /^(.{1,60}?)\s*([—–=:]\s+|\s[-–—]\s)(.{1,60})$/;
function listLineParts(line) {
  const m = line.match(LIST_LINE_RE);
  if (!m) return null;
  const [, left, sep, right] = m;
  const words = (t) => (t.match(/[\p{L}]+/gu) || []).length;
  if (!words(left) || !words(right) || words(left) > 6 ||
      words(right) > (sep.includes(':') ? 10 : 6))
    return null;
  if (scriptsIn(left).some((s) => s !== 'Latin') ||
      scriptsIn(right).some((s) => s !== 'Latin')) return null;
  // Dialogue speaker label ("Anna: Dobrý den, jak se máš?"): a
  // single capitalised name that is no language's textbook word,
  // followed by a sentence, stays with its speech.
  const leftWords = left.match(/[\p{L}]+/gu) || [];
  if (sep.includes(':') && leftWords.length === 1 &&
      /^\p{Lu}/u.test(leftWords[0]) && words(right) >= 3 &&
      !['exercise', 'lesson', 'vocabulary', 'dialogue', 'chapter',
        'unit', 'grammar', 'pronunciation', 'translate', 'example',
        'note', 'warning', 'cvičení', 'lekce', 'slovíčka', 'dialog']
        .includes(leftWords[0].toLowerCase()))
    return null;
  return [{ text: left.trim() + (sep.includes(':') ? ':' : ' —'),
            column: 'left' },
          { text: right.trim(), column: 'right' }];
}

// Second pass over raw segments: remember the document's language
// set (textbooks alternate a pair: explanation + target) so short
// ambiguous sections classify consistently instead of falling back
// to a global default.
function resolveDocumentLanguages(segments, hints = null) {
  const confidentLatin = segments.filter((s) => !s.uncertain && s._scores);
  const docSet = [...new Set(confidentLatin.map((s) => s.system))];
  // Hint seeding: the document pair may come from preferences when
  // the text itself only proves one side (or none).
  const hintLatin = hintCodes(hints).filter((c) => LATIN[c]);
  const pairSet = docSet.length >= 2 ? docSet.slice(0, 2)
    : [...docSet, ...hintLatin.filter((c) => !docSet.includes(c))]
        .slice(0, 2);
  // Vocabulary columns: majority confident system per column.
  const columnSystem = {};
  const listSizes = {};
  for (const s of segments)
    if (s._list !== undefined) listSizes[s._list] = (listSizes[s._list] || 0) + 1;
  for (const column of ['left', 'right']) {
    const counts = {};
    for (const s of confidentLatin)
      if (s._column === column && listSizes[s._list] >= 4)
        counts[`${s._list}:${column}`] =
          (counts[`${s._list}:${column}`] || 0) + 1;
    for (const [key, n] of Object.entries(counts)) {
      const system = confidentLatin.find((s) =>
        `${s._list}:${s._column}` === key && counts[key] === n)?.system;
      // majority system for this column of this list
      const bySystem = {};
      for (const s of confidentLatin)
        if (`${s._list}:${s._column}` === key)
          bySystem[s.system] = (bySystem[s.system] || 0) + 1;
      columnSystem[key] = Object.entries(bySystem)
        .sort((a, b) => b[1] - a[1])[0][0];
    }
  }
  // Textbook pair: if one vocabulary column is confidently the
  // target language and the document uses exactly two Latin
  // languages, the other column is the explanation language —
  // even when its words (horse, dog) carry no evidence alone.
  if (pairSet.length === 2) {
    for (const [key, system] of Object.entries(columnSystem)) {
      const [list, column] = key.split(':');
      const otherKey = `${list}:${column === 'left' ? 'right' : 'left'}`;
      if (!columnSystem[otherKey])
        columnSystem[otherKey] = pairSet.find((s) => s !== system);
    }
  }
  segments.forEach((seg, i) => {
    if (!seg._scores || !seg.uncertain) return;
    if (seg._column && columnSystem[`${seg._list}:${seg._column}`]) {
      seg.system = columnSystem[`${seg._list}:${seg._column}`];
      seg.reason = `vocabulary ${seg._column} column is ${seg.system} ` +
        'in this document';
      seg.uncertain = false;
      return;
    }
    const candidates = [...new Set([...docSet, ...hintLatin])];
    const inDoc = candidates
      .map((system) => [system, seg._scores[system] || 0])
      .sort((a, b) => b[1] - a[1] ||
        hintRank(hints, a[0]) - hintRank(hints, b[0]));
    if (inDoc.length && inDoc[0][1] >= 2 &&
        (inDoc[0][1] > (inDoc[1]?.[1] || 0) ||
         hintRank(hints, inDoc[0][0]) < Infinity)) {
      const tied = inDoc[0][1] === (inDoc[1]?.[1] || 0);
      seg.system = inDoc[0][0];
      seg.reason = tied && !docSet.includes(seg.system)
        ? `short section; chose ${seg.system} from your preferences — please check`
        : `short section; matches ${seg.system}, one of this ` +
          `document's languages (${docSet.join('/')})`;
      seg.uncertain = tied && !docSet.includes(seg.system);
      return;
    }
    // No evidence at all: inherit the nearest confident neighbour
    // in the document set rather than the global default.
    const neighbour = [...segments.slice(0, i)].reverse()
      .find((s) => !s.uncertain && s._scores) ||
      segments.slice(i + 1).find((s) => !s.uncertain && s._scores);
    if (neighbour && docSet.length) {
      seg.system = neighbour.system;
      seg.reason = `no language evidence; kept with the surrounding ` +
        `${seg.system} sections — please check`;
    }
  });
  for (const seg of segments) { delete seg._scores; delete seg._column; delete seg._list; }
  return segments;
}

// Split text into suggested segments. Paragraph breaks and script
// changes are hard boundaries; Latin language changes split at
// sentence boundaries. Adjacent segments with the same system/kind
// merge. Segment text is trimmed; joining with '\n' is the document.
export function splitIntoSegments(text, { defaultSystem = 'en', hints = null } = {}) {
  const segments = [];
  let latinContext = null;
  let listGroup = 0;
  let inList = false;
  for (const para of text.split(/\n{2,}/)) {
    if (!para.trim()) continue;
    for (const line of para.split('\n')) {
      if (!line.trim()) continue;
      const listParts = listLineParts(line.trim());
      if (listParts) {
        if (!inList) { listGroup++; inList = true; }
        for (const part of listParts) {
          const seg = latinSegment(part.text, latinContext, defaultSystem, hints);
          seg._column = part.column;
          seg._list = listGroup;
          if (!seg.uncertain) latinContext = seg.system;
          segments.push(seg);
        }
        continue;
      }
      inList = false;
      for (const run of scriptRuns(line)) {
        if (run.script === 'Latin' || run.script === null) {
          const parts = splitLatinRun(run.text.trim(), latinContext, defaultSystem, hints);
          for (const p of parts) {
            if (!p.uncertain) latinContext = p.system;
            segments.push(p);
          }
        } else {
          segments.push(scriptSegment(run.script, run.text.trim(), hints));
        }
      }
    }
  }
  resolveDocumentLanguages(segments, hints);
  const merged = [];
  for (const seg of segments) {
    if (!seg.text) continue;
    const last = merged[merged.length - 1];
    if (last && last.system === seg.system && last.kind === seg.kind &&
        !seg.approx && !last.approx) {
      last.text += ' ' + seg.text;
      last.uncertain = last.uncertain && seg.uncertain;
      if (!last.reason.includes(seg.reason)) last.reason += '; ' + seg.reason;
    } else merged.push({ ...seg });
  }
  return merged;
}

// Which scripts a chosen system can natively cover. Latin-language
// systems cover Latin; ja covers kana + romaji (kanji are flagged by
// the tenji converter, so Han is *not* clean); kan covers Han.
const SYSTEM_SCRIPTS = {
  ja: ['Hiragana', 'Katakana', 'Latin'],
  kan: ['Han'], zh: ['Han'], ko: ['Hangul'], el: ['Greek'],
  ar: ['Arabic'], fa: ['Arabic'], he: ['Hebrew'],
  ru: ['Cyrillic'], uk: ['Cyrillic'], bg: ['Cyrillic'],
  sr: ['Cyrillic'], mk: ['Cyrillic'], hy: ['Armenian'],
  ka: ['Georgian'], hi: ['Devanagari'], th: ['Thai'],
  mus: ['Braille'], comp8: ['Braille'],
};
const LATIN_SYSTEMS = new Set(Object.keys(LATIN));

// Does the chosen single system convert this text cleanly?
// chosenSystem is a mixed code (cs, en, ja, ...) or a language code
// from the main converter. braille/warnings from the actual
// conversion catch placeholders the script check cannot see.
// Returns {clean, reasons, scripts, segments} — segments is the
// auto-split suggestion (only meaningful when !clean).
export function assessMatch(text, { chosenSystem = 'en', braille = '',
  warnings = [], hints = null } = {}) {
  const reasons = [];
  const scripts = scriptsIn(text);
  const expected = SYSTEM_SCRIPTS[chosenSystem] ||
    (LATIN_SYSTEMS.has(chosenSystem) ? ['Latin'] : ['Latin']);
  const foreign = scripts.filter((s) => !expected.includes(s));
  if (foreign.length) reasons.push(
    `contains ${foreign.join(', ')} script, which the chosen ` +
    `${chosenSystem} system does not cover`);
  if (scripts.length > 1 && foreign.length === 0 &&
      !(chosenSystem === 'ja' && scripts.every((s) =>
        ['Hiragana', 'Katakana', 'Latin'].includes(s))))
    reasons.push(`mixes scripts (${scripts.join(', ')})`);
  if (warnings.length) reasons.push(
    `${warnings.length} character(s) could not be converted ` +
    `(${[...new Set(warnings.map((w) => w.char))].join(' ')})`);
  if (braille.includes('⠿') && chosenSystem === 'ja')
    reasons.push('kanji appear as placeholder cells in tenji');
  const segments = splitIntoSegments(text,
    { defaultSystem: LATIN_SYSTEMS.has(chosenSystem) ? chosenSystem : 'en',
      hints });
  // Latin language mismatch: confident segments in another Latin
  // language than the chosen one (e.g. Dutch text, Czech chosen, or
  // a Dutch paragraph quoting Czech).
  if (LATIN_SYSTEMS.has(chosenSystem)) {
    const others = segments.filter((s) => !s.uncertain &&
      LATIN_SYSTEMS.has(s.system) && s.system !== chosenSystem);
    if (others.length) reasons.push(
      `looks like ${[...new Set(others.map((s) => s.system))].join('/')} ` +
      `in places, not only ${chosenSystem}`);
  }
  return { clean: reasons.length === 0, reasons, scripts, segments };
}
