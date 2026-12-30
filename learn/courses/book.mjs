// Course books for on-the-road learning: complete downloadable books
// generated from the same course data as the web pages (single
// source). English explanations in en UEB grade 1 braille, examples
// native where 6-dot (tenji included); kantenji examples stay 8-dot
// and ship as Unicode text + the codepage .txt/.asc pair.
//
// At the computer, JAWS/speech does the work and the web pages carry
// aria-labels + table descriptions. On the road there is no JAWS:
// the book itself must carry everything — headings, contents with
// page numbers, explanations, examples, cell descriptions.
import { wrapBraille, cellToBrf } from '../../assets/js/braille-cells.js';

export const BOOK_WIDTH = 40;
export const BOOK_LINES = 25; // incl. page-number line

// English braille cannot carry kana/kanji print characters (liblouis
// emits an 8-dot unknown indicator, which BRF would lose). In the
// braille book they become their Unicode name in brackets; braille
// glyphs in description text are dropped (the pattern name follows).
// Plain-text book keeps the original characters.
// Typographic punctuation has a plain braille equivalent in every
// system; without this, sanitize brackets it by Unicode name and
// the book literally reads ".<EM DASH.>" instead of a dash.
export function normalizePunctuation(text) {
  return text
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\u2192/g, '->')
    .replace(/\u00a0/g, ' ');
}

export function sanitizeForEn(text, printDescription) {
  return [...normalizePunctuation(text)].map((ch) => {
    const cp = ch.codePointAt(0);
    if (cp >= 0x2800 && cp <= 0x28ff) return '';
    if (cp > 0x24f) {
      const d = printDescription(ch);
      const name = d.replace(/^\S+ U\+[0-9A-F]+ /, '');
      return '[' + name.toLowerCase() + ']';
    }
    return ch;
  }).join('').replace(/\s+/g, ' ').trim();
}

const DIGIT_CELLS = '⠚⠁⠃⠉⠙⠑⠋⠛⠓⠊'; // 0-9 after number sign
export function pageNumberLine(page) {
  const num = '⠼' + [...String(page)].map((d) => DIGIT_CELLS[Number(d)]).join('');
  return '⠀'.repeat(Math.max(0, BOOK_WIDTH - [...num].length)) + num;
}

// Logical braille lines -> paginated lines (wrapped, page numbers,
// form feeds between pages). Returns { pages, text, brfText } where
// text is Unicode braille and brfText strict Braille ASCII; brfText
// throws via lostDots78 count if any 8-dot cell sneaks in.
export function paginateBook(brailleLines) {
  const wrapped = [];
  for (const line of brailleLines) {
    if (line === '') { wrapped.push(''); continue; }
    wrapped.push(...wrapBraille(line, BOOK_WIDTH));
  }
  while (wrapped.length && wrapped[wrapped.length - 1] === '') wrapped.pop();
  const perPage = BOOK_LINES - 1;
  const pages = [];
  for (let i = 0; i < wrapped.length; i += perPage) {
    const page = wrapped.slice(i, i + perPage);
    while (page.length < perPage) page.push('');
    page.push(pageNumberLine(pages.length + 1));
    pages.push(page);
  }
  if (!pages.length) pages.push([...Array(perPage).fill(''), pageNumberLine(1)]);
  const text = pages.map((p) => p.join('\r\n')).join('\r\n\f') + '\r\n';
  let lostDots78 = 0;
  const brfText = pages.map((p) => p.map((line) =>
    [...line].map((cell) => {
      const r = cellToBrf(cell);
      if (r.lostDots78) lostDots78++;
      return r.ch;
    }).join('').replace(/ +$/, '')).join('\r\n')).join('\r\n\f') + '\r\n';
  return { pages, text, brfText, lostDots78 };
}

// Page (1-based) on which a wrapped heading line first appears.
export function findHeadingPage(pages, headingBraille) {
  // Match the full wrapped heading sequence, so the contents entry
  // (same first line, then "... page N") is not mistaken for it.
  const seq = wrapBraille(headingBraille, BOOK_WIDTH);
  const flat = [];
  pages.forEach((page, i) => page.forEach((line) => flat.push({ line, page: i + 1 })));
  for (let i = 0; i + seq.length <= flat.length; i++)
    if (seq.every((l, j) => flat[i + j].line === l)) return flat[i].page;
  return null;
}

// Compose one course book. deps: { brailleFor, cellFor, lessonChars,
// enBraille, dotsText, printDescription } — all derivation stays in
// lib.mjs / helipad tables, nothing hand-typed here.
// tocPages: array of page numbers per lesson (filled by iteration in
// buildBook). Returns { plain, braille } logical lines in parallel.
export async function composeCourseBook(course, deps, tocPages = []) {
  const { brailleFor, cellFor, lessonChars, enBraille, dotsText,
    printDescription } = deps;
  const plain = [], braille = [];
  const enText = (text) => enBraille(sanitizeForEn(text, printDescription));
  const en = async (text) => { plain.push(text); braille.push(await enText(text)); };
  const blank = () => { plain.push(''); braille.push(''); };
  const native = async (phrase, gloss) => {
    const cells = await brailleFor(course, phrase);
    plain.push(`${phrase.print}${phrase.translit ? ` (${phrase.translit})` : ''} — ${gloss}`);
    plain.push(cells);
    braille.push(cells);
    braille.push(await enText(
      `${phrase.translit ? phrase.translit + '. ' : ''}${gloss}`));
  };

  await en(course.titleEn);
  await en('A braille-first course book from HELIPAD, for learning on the road.');
  blank();
  await en(course.blurbEn);
  blank();
  await en('How to use this book: explanations are in English braille (UEB grade 1). Examples are in the braille system you are learning. New cells are described in words, with dot numbers, so nothing depends on seeing the cell.');
  blank();
  await en('Contents');
  for (let i = 0; i < course.lessons.length; i++)
    await en(`${course.lessons[i].titleEn} ... page ${tocPages[i] ?? 1}`);
  blank();

  for (const lesson of course.lessons) {
    await en(lesson.titleEn);
    blank();
    await en(lesson.introEn);
    blank();
    await en('New cells:');
    for (const ch of lessonChars(lesson)) {
      const cell = await cellFor(course, ch);
      plain.push(`${printDescription(ch)} | ${cell} | ${dotsText(cell)}`);
      braille.push(cell + '⠀' + await enText(
        `${printDescription(ch)}: ${dotsText(cell)}`));
    }
    blank();
    await en('Phrases:');
    for (const p of lesson.phrases) {
      await native(p, p.en);
      if (p.noteEn) await en('Note: ' + p.noteEn);
    }
    if (lesson.dialogue) {
      blank();
      await en('Dialogue:');
      for (const p of lesson.dialogue)
        await native({ ...p, print: `${p.speaker}: ${p.print}` }, p.en);
    }
    if (lesson.exercise) {
      blank();
      await en('Exercise: ' + lesson.exercise.promptEn);
      const cells = await brailleFor(course,
        { print: lesson.exercise.answerPrint,
          brailleInput: lesson.exercise.answerBrailleInput });
      plain.push(cells); braille.push(cells);
      await en('Answer: ' + lesson.exercise.answerEn);
    }
    blank();
  }
  await en('Going further:');
  for (const r of course.references) await en(`${r.name} — ${r.url}`);
  blank();
  await en('Generated by HELIPAD from the same tables as the web course. Let your braille take off straight up!');
  return { plain, braille };
}

// Compose + paginate, iterating so contents page numbers are true.
export async function buildCourseBook(course, deps) {
  let tocPages = course.lessons.map(() => 1);
  for (let iter = 0; iter < 4; iter++) {
    const { plain, braille } = await composeCourseBook(course, deps, tocPages);
    const paginated = paginateBook(braille);
    const found = [];
    for (const lesson of course.lessons)
      found.push(findHeadingPage(paginated.pages,
        await deps.enBraille(sanitizeForEn(lesson.titleEn,
          deps.printDescription))) ?? 1);
    if (JSON.stringify(found) === JSON.stringify(tocPages))
      return { plain, braille, ...paginated, tocPages };
    tocPages = found;
  }
  const { plain, braille } = await composeCourseBook(course, deps, tocPages);
  return { plain, braille, ...paginateBook(braille), tocPages };
}

// Kantenji invitation as a book: English explanations in en braille,
// examples native 8-dot (Unicode text + codepage pair, never BRF).
export async function composeKantenjiBook(kantenji, deps) {
  const { brailleFor, enBraille, dotsText, printDescription } = deps;
  const kc = { id: 'ja-kantenji', lang: 'ja', engine: 'liblouis',
    table: kantenji.table };
  const plain = [], braille = [];
  const enText = (text) => enBraille(sanitizeForEn(text, printDescription));
  const en = async (text) => { plain.push(text); braille.push(await enText(text)); };
  const blank = () => { plain.push(''); braille.push(''); };
  await en('Dare to try? Kantenji — kanji in braille');
  await en('An optional invitation from HELIPAD, for learning on the road. Tenji stays fully supported; this is the far end, not homework.');
  blank();
  await en('How it works: a kantenji cell has eight dots. The lower six are the tenji cell you already know. The two extra dots on top say what kind of kanji piece this is: both upper dots, a whole character; left upper dot only, the first part; right upper dot only, the final part. A kanji is built from one to three cells.');
  blank();
  await en('Examples. Each example: kanji with its Unicode name, reading and meaning in English braille, then the kantenji cells, then their plain-text descriptions.');
  blank();
  for (const ex of kantenji.examples) {
    const cells = await brailleFor(kc, ex);
    plain.push(`${[...ex.print].map((c) => printDescription(c)).join('; ')} (${ex.reading}) — ${ex.en}`);
    plain.push(cells);
    plain.push(dotsText(cells));
    braille.push(await enText(`${ex.reading}, ${ex.en}:`));
    braille.push(cells);
    braille.push(await enText(dotsText(cells)));
    if (ex.noteEn) await en('Note: ' + ex.noteEn);
    blank();
  }
  await en('Going further:');
  for (const r of kantenji.references) await en(`${r.name} — ${r.url}`);
  blank();
  await en('Generated by HELIPAD with the liblouis ja-kantenji table. Plain BRF cannot carry dots 7 and 8; use the Unicode text, or the two device files: the ANSI book (.txt file) and its .asc table — load the table on the device, then open the book.');
  return { plain, braille };
}
