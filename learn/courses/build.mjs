// Generate course pages + BRF/Unicode downloads.
// Run from helipad root: node learn/courses/build.mjs (then check.mjs)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { COURSES, KANTENJI } from './data/courses.mjs';
import { brailleFor, cellFor, lessonChars, esc, dotsText, printDescription, enBraille, formatBrf, formatUnicode } from './lib.mjs';
import { buildCourseBook, composeKantenjiBook, paginateBook } from './book.mjs';

const bookDeps = { brailleFor, cellFor, lessonChars, enBraille, dotsText, printDescription };
const kb = (text) => Math.max(1, Math.round(Buffer.byteLength(text) / 1024)) + ' KB';
import { tableMasks, assignBytes, ascTable, encodeUnicode8 } from '../../assets/js/unicode8.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
fs.mkdirSync(path.join(here, 'downloads'), { recursive: true });

const page = (title, body) => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} — HELIPAD language courses in braille</title>
<link rel="stylesheet" href="../../assets/css/style.css">
</head>
<body>
<header><p><a href="../../index.html">HELIPAD</a> · <a href="../index.html">Learn</a> · <a href="index.html">🚁 Language courses in braille</a></p></header>
<main>
${body}
</main>
<footer><p>Braille generated from the helipad tables, never hand-typed.</p></footer>
<script src="../../assets/js/sixdot-page.js"></script>
</body>
</html>
`;

async function phraseHtml(course, p) {
  const braille = await brailleFor(course, p);
  const audio = p.audio ? `<p><audio controls preload="none" src="${esc(p.audio)}" aria-label="Listen: ${esc(p.print)}"></audio></p>` : '';
  const note = p.noteEn ? `<p>${esc(p.noteEn)}</p>` : '';
  return `<li>
<p lang="${course.lang}"><strong>${esc(p.print)}</strong>${p.translit ? ` (${esc(p.translit)})` : ''} — ${esc(p.en)}</p>
<p class="braille" data-braille="${esc(braille)}" data-print="${esc(p.brailleInput || p.print)}" aria-label="Braille: ${esc(p.translit || p.print)}">${esc(braille)}</p>
<details><summary>Cell descriptions (Unicode names and dot numbers)</summary><p>${esc(dotsText(braille))}</p></details>
${audio}${note}</li>`;
}

for (const course of COURSES) {
  const brfLines = []; const txtLines = [];
  // Complete course book for on-the-road learning (no JAWS out there:
  // headings, contents with page numbers, English explanations,
  // native examples, cell descriptions — all in the file).
  const book = await buildCourseBook(course, bookDeps);
  if (book.lostDots78) throw new Error(
    `${course.id} book: BRF would lose ${book.lostDots78} dot-7/8 cells`);
  const bookPlain = book.plain.join('\n') + '\n';
  fs.writeFileSync(path.join(here, 'downloads', `${course.id}-book.brf`), book.brfText);
  fs.writeFileSync(path.join(here, 'downloads', `${course.id}-book-unicode.txt`), book.text);
  fs.writeFileSync(path.join(here, 'downloads', `${course.id}-book.txt`), bookPlain);
  let body = `<h1>${esc(course.titleEn)}</h1>
<p>${esc(course.blurbEn)}</p>
<p>Take the whole course on the road as a book (all lessons, contents
with page numbers, English explanations, examples):
<a href="downloads/${course.id}-book.brf" download>BRF book (${kb(book.brfText)}, 40 cells, ${book.pages.length} pages)</a> ·
<a href="downloads/${course.id}-book-unicode.txt" download>Unicode braille book (${kb(book.text)})</a> ·
<a href="downloads/${course.id}-book.txt" download>plain-text book (${kb(bookPlain)})</a>.
Phrases only: <a href="downloads/${course.id}.brf" download>BRF (40 cells)</a> ·
<a href="downloads/${course.id}.txt" download>Unicode braille text</a></p>
<nav aria-label="Lessons"><ol>${course.lessons.map((l) =>
    `<li><a href="#${l.id}">${esc(l.titleEn)}</a></li>`).join('')}</ol></nav>`;

  for (const lesson of course.lessons) {
    body += `\n<section id="${lesson.id}"><h2>${esc(lesson.titleEn)}</h2>
<p>${esc(lesson.introEn)}</p>` + (lesson.audioIntro ? `<p lang="eo">${esc(lesson.audioIntro.textEo)}</p><p>${esc(lesson.audioIntro.textEn)}</p><p><audio controls preload="none" src="${esc(lesson.audioIntro.file)}" aria-label="Listen: introduction to Esperanto braille"></audio></p><p>Voice: eo-gosia from <a href="https://lapingvino.github.io/esperanto-voice/">esperanto-voice</a> (Piper voice based on pl_PL-gosia, CC0 1.0). More voices and a generator there.</p>` : '');
    // New cells chart
    const chars = lessonChars(lesson);
    const rows = [];
    for (const ch of chars) {
      const cell = await cellFor(course, ch);
      rows.push(`<tr><th scope="row" lang="${course.lang}">${esc(printDescription(ch))}</th><td class="braille"><span role="img" aria-label="Braille for ${esc(printDescription(ch))}: ${esc(dotsText(cell))}">${esc(cell)}</span></td><td>${esc(dotsText(cell))}</td></tr>`);
    }
    body += `<h3>New cells</h3>
<table><caption>${esc(lesson.titleEn)}: character with Unicode name, braille, cell descriptions</caption>
<thead><tr><th scope="col">Character</th><th scope="col">Braille</th><th scope="col">Cell descriptions</th></tr></thead>
<tbody>${rows.join('\n')}</tbody></table>
<h3>Phrases</h3><ol>`;
    for (const p of lesson.phrases) {
      body += await phraseHtml(course, p);
      brfLines.push(await brailleFor(course, p));
      txtLines.push(`${p.print}${p.translit ? ` (${p.translit})` : ''} — ${p.en}`);
      txtLines.push(await brailleFor(course, p));
    }
    body += '</ol>';
    if (lesson.dialogue) {
      body += '<h3>Dialogue</h3><ol>';
      for (const p of lesson.dialogue) {
        body += await phraseHtml(course, { ...p, print: `${p.speaker}: ${p.print}`,
          brailleInput: p.brailleInput || p.print });
        brfLines.push(await brailleFor(course, p));
        txtLines.push(`${p.speaker}: ${p.print} — ${p.en}`, await brailleFor(course, p));
      }
      body += '</ol>';
    }
    if (lesson.exercise) {
      const ex = lesson.exercise;
      const answer = { print: ex.answerPrint, brailleInput: ex.answerBrailleInput };
      const braille = await brailleFor(course, answer);
      body += `<h3>Exercise: read this</h3>
<p>${esc(ex.promptEn)}</p>
<p class="braille" data-braille="${esc(braille)}" data-print="${esc(ex.answerBrailleInput || ex.answerPrint)}" aria-label="Exercise braille, answer below">${esc(braille)}</p>
<details><summary>Answer</summary>
<p lang="${course.lang}">${esc(ex.answerPrint)}</p><p>${esc(ex.answerEn)}</p>
<p>Cell descriptions: ${esc(dotsText(braille))}</p></details>`;
    }
    body += '</section>';
    brfLines.push(''); txtLines.push('');
  }

  if (course.id === 'ja') {
    const n2 = (f) => { try { return kb(fs.readFileSync(path.join(here, 'downloads', f), 'utf8')); } catch { return ''; } };
    body += `<section><h2>JLPT N2 book in tenji</h2>
<p>Studying for N2, or reading at that level? The whole OpenJLPT N2 set as a braille book for the road: 123 grammar points, 1,776 words and a 398-kanji appendix, Japanese in tenji from the kana readings, English meanings in UEB grade 1, switch markers between systems, contents with page numbers. Kanji appendix carries Unicode names and readings; kantenji cells are in the Unicode edition (eight dots cannot go in BRF).</p>
<p><a href="downloads/ja-n2-book.brf" download>BRF book (${n2('ja-n2-book.brf')}, 40 cells, 809 pages)</a> ·
<a href="downloads/ja-n2-book-unicode.txt" download>Unicode braille book (${n2('ja-n2-book-unicode.txt')}, with kantenji appendix)</a> ·
<a href="downloads/ja-n2-book.txt" download>plain-text book (${n2('ja-n2-book.txt')})</a>.</p>
<p>Data from <a href="https://github.com/evanclan/OpenJLPT">OpenJLPT</a> (CC BY-SA 4.0; upstream JMdict/KANJIDIC2, Jonathan Waller's JLPT lists, Tatoeba). This braille edition is likewise CC BY-SA 4.0. <a href="device-test.html">Stress test your device</a> to see which formats your reader likes.</p></section>`;
  }
  if (course.id === 'cs') {
    const rc = (f) => { try { return kb(fs.readFileSync(path.join(here, 'downloads', f), 'utf8')); } catch { return ''; } };
    body += `<section><h2>Reality Czech book</h2>
<p>The whole Reality Czech textbook (Christian Hilchey, COERLL, University of Texas at Austin) as a braille book for the road: ten units, vocabulary lists and activity books, Czech in Czech braille grade 1 with every háček, English explanations in UEB grade 1, switch markers between systems, contents with page numbers. Homework, videos and quizzes stay online at <a href="https://realityczech.org/">realityczech.org</a>.</p>
<p><a href="downloads/cs-reality-book.brf" download>BRF book (${rc('cs-reality-book.brf')}, 40 cells)</a> ·
<a href="downloads/cs-reality-book-unicode.txt" download>Unicode braille book (${rc('cs-reality-book-unicode.txt')})</a> ·
<a href="downloads/cs-reality-book.txt" download>plain-text book (${rc('cs-reality-book.txt')})</a>.</p>
<p>Reality Czech is openly licensed (site: CC BY 4.0; COERLL listing: CC BY-SA). This braille edition is CC BY-SA 4.0. <a href="device-test.html">Stress test your device</a> to see which formats your reader likes.</p></section>`;
  }
  if (course.id === 'ja') body += `<section><h2>Dare to try? Kantenji</h2>
<p>Entirely optional, at the far end of this course: <a href="ja-kantenji.html">an introduction to kantenji</a>, the 8-dot kanji braille. Tenji stays fully supported; this is an invitation, not homework.</p></section>`;
  body += `<section><h2>Going further</h2><ul>${course.references.map((r) =>
    `<li><a href="${esc(r.url)}">${esc(r.name)}</a> — ${esc(r.noteEn)}</li>`).join('')}</ul></section>`;

  fs.writeFileSync(path.join(here, `${course.id}.html`), page(course.titleEn, body));
  const brf = formatBrf(brfLines.join('\n'), { width: 40, linesPerPage: 25 });
  if (brf.lostDots78) throw new Error(`${course.id}: BRF lost ${brf.lostDots78} dot-7/8 cells`);
  fs.writeFileSync(path.join(here, 'downloads', `${course.id}.brf`), brf.text);
  fs.writeFileSync(path.join(here, 'downloads', `${course.id}.txt`),
    txtLines.join('\n') + '\n\n' + formatUnicode(brfLines.join('\n')).text);
  console.log(`${course.id}.html + downloads/${course.id}.{brf,txt} + book (${book.pages.length} pages)`);
}


// --- Kantenji invitation page (optional far end of the Japanese course)
{
  const kc = { id: 'ja-kantenji', lang: 'ja', engine: 'liblouis', table: KANTENJI.table };
  // Fake-BRF pair: .asc device table + single-byte ANSI file, so the
  // 8-dot cells survive in a BRF-shaped file on her 8-dot display.
  const assignment = assignBytes(await tableMasks(KANTENJI.table));
  fs.writeFileSync(path.join(here, 'downloads', 'helipad-kantenji8.asc'),
    ascTable(assignment.byteForMask));
  const exampleBraille = [];
  let rows = '';
  for (const ex of KANTENJI.examples) {
    const braille = await brailleFor(kc, ex);
    exampleBraille.push(braille);
    rows += `<tr><th scope="row" lang="ja">${[...ex.print].map((c) => esc(printDescription(c))).join('; ')}</th><td>${esc(ex.reading)}</td><td>${esc(ex.en)}</td><td class="braille" data-braille="${esc(braille)}" data-print="${esc(ex.print)}"><span role="img" aria-label="Kantenji for ${esc(ex.reading)} (${esc(ex.en)}): ${esc(dotsText(braille))}">${esc(braille)}</span><br>${esc(dotsText(braille))}</td><td>${ex.noteEn ? esc(ex.noteEn) : ''}</td></tr>\n`;
  }
  const kBook = await composeKantenjiBook(KANTENJI, bookDeps);
  const kPaginated = paginateBook(kBook.braille);
  const kPlain = kBook.plain.join('\n') + '\n';
  fs.writeFileSync(path.join(here, 'downloads', 'ja-kantenji-book.txt'), kPlain);
  fs.writeFileSync(path.join(here, 'downloads', 'ja-kantenji-book-unicode.txt'), kPaginated.text);
  // Fake-BRF book: same paginated cells, one byte per cell. The
  // kantenji table alone cannot carry the English explanation cells,
  // so the book gets a per-document .asc table from the patterns it
  // actually uses (the mixed-document trick).
  const kMasks = new Set();
  for (const line of kPaginated.pages.flat())
    for (const cell of line) kMasks.add(cell.codePointAt(0) - 0x2800);
  const kBookAssignment = assignBytes(kMasks);
  fs.writeFileSync(path.join(here, 'downloads', 'ja-kantenji-book.asc'),
    ascTable(kBookAssignment.byteForMask));
  const kAnsi = encodeUnicode8(kPaginated.pages.flat().join('\n'),
    kBookAssignment.byteForMask, { width: 40, linesPerPage: 25 });
  fs.writeFileSync(path.join(here, 'downloads', 'ja-kantenji-book-codepage.txt'), kAnsi);
  const body = `<h1>Dare to try? Kantenji — kanji in braille</h1>
<p>This is an invitation, not a curriculum. Tenji — the kana braille
from the Japanese course — stays fully supported and is enough to read and
write Japanese as it sounds. Kantenji is the far end: a system from 1969
(Taiichi Kawakami) for reading the kanji themselves in braille, with their
components and the meaning differences that kana merges.</p>
<h2>How it works</h2>
<p>A kantenji cell has eight dots: four rows of two. The lower six
are exactly the tenji cell you already know. The two extra dots on top say
what kind of kanji piece this is:</p>
<ul>
<li>both upper dots: a whole character on its own;</li>
<li>left upper dot only: the first part (left, top or outside);</li>
<li>right upper dot only: the final part (right, bottom or inside).</li>
</ul>
<p>So a kanji is built from one to three cells, from elements often named
after their kana reading. Honestly: it is a big system — thousands of
characters, abbreviations, selectors — and it never became the official
standard. Think of it as a mountain top that is there if you ever feel
like it, not stairs you must climb.</p>
<h2>Examples</h2>
<p>Every cell below is generated with the liblouis table
ja-kantenji.utb, the same one helipad uses — nothing hand-typed.</p>
<table><caption>Kantenji examples: kanji with Unicode name, reading, meaning, kantenji with cell descriptions, explanation</caption>
<thead><tr><th scope="col">Kanji</th><th scope="col">Reading</th><th scope="col">Meaning</th><th scope="col">Kantenji</th><th scope="col">Explanation</th></tr></thead>
<tbody>${rows}</tbody></table>
<h2>Good news: your helicopter can already do this</h2>
<p>Your braille display has eight dots per cell, so kantenji is not theory
for you: this page in Unicode braille goes straight onto your display.
Only a plain BRF file cannot carry it — BRF holds six dots per cell and
dots 7 and 8 are lost there.</p>
<p>We have a trick for that: two plain files — an ANSI book (.txt file, as your device calls it), and its table. Load the table on the device, then open the book:</p>
<ol>
<li><a href="downloads/helipad-kantenji8.asc" download>helipad-kantenji8.asc</a>
— a device table, like your Czech table, that hangs the right 8-dot cell
on every character in the file below. Load this table on your display the
way you load your other tables.</li>
<li><a href="downloads/ja-kantenji-8dot.txt" download>ja-kantenji-8dot.txt</a>
— the examples from this page as a text file with exactly one character
per cell, 40 cells per line, just like BRF. With the table above active,
your helicopter reads this as kantenji, all eight dots.</li>
</ol>
<p>Take it on the road as a book (explanations, examples and cell
descriptions, ${kPaginated.pages.length} pages):
<a href="downloads/ja-kantenji-book-codepage.txt" download>ANSI book for your device, .txt file (${kb(kAnsi)})</a>
with its own <a href="downloads/ja-kantenji-book.asc" download>.asc table</a> (load the table, then open the book) ·
<a href="downloads/ja-kantenji-book-unicode.txt" download>Unicode braille book (${kb(kPaginated.text)})</a> ·
<a href="downloads/ja-kantenji-book.txt" download>plain-text book (${kb(kPlain)})</a>.
Plain BRF cannot carry kantenji, so there is no .brf book.</p>
<h2>Test your device</h2>
<p>All formats in one place: <a href="device-test.html">Stress test your device</a>.</p>
<p>Curious whether your reader accepts a table for <em>every</em> byte value, all 256 dot patterns? That would let HELIPAD prepare any 8-dot book as a plain .txt plus table. This little kit settles it: load the table, open the book, and report by row number which cells are missing, blank or different. Rows cover printable bytes, high bytes, control bytes, and finally the structural ones (NUL, TAB, line feed, form feed, carriage return, Ctrl-Z) that may break lines instead of showing a cell.</p>
<p><a href="downloads/device-test.asc" download>device-test.asc</a> (the full 256-byte table) ·
<a href="downloads/device-test.txt" download>device-test.txt</a> (the ANSI test book) ·
<a href="downloads/device-test-checklist.txt" download>device-test-checklist.txt</a> (plain-English instructions and checklist).</p>
<p>Also in the kit: 8-dot BRF-equivalent candidates to try. No standard 8-dot BRF exists (BANA: eight-dot braille ASCII has never had a standard), so these are candidates to test, not promises — each has labelled rows with dots 7/8 patterns; report which open and what cells show:
<a href="downloads/device-test-eurobraille.brf" download>Eurobraille .brf</a> ·
<a href="downloads/device-test-eurobraille.txt" download>Eurobraille .txt</a> ·
<a href="downloads/device-test-nabcc.brf" download>NABCC .brf</a> ·
<a href="downloads/device-test-nabcc.brl" download>NABCC .brl</a> ·
<a href="downloads/device-test.pef" download>PEF</a> ·
<a href="downloads/device-test-unicode.txt" download>Unicode braille .txt</a>.</p>
<p>Honestly: this pair has not yet been tested on a real display. If cells
go missing or look odd, tell us — then we know which characters your
device eats along the way and we adjust the table. The Unicode braille on
this page keeps working either way.</p>
<h2>Going further</h2>
<ul>${KANTENJI.references.map((r) => `<li><a href="${esc(r.url)}">${esc(r.name)}</a> — ${esc(r.noteEn)}</li>`).join('')}</ul>
<p><a href="ja.html">Back to Japanese in tenji</a></p>`;
  fs.writeFileSync(path.join(here, 'downloads', 'ja-kantenji-8dot.txt'),
    encodeUnicode8(exampleBraille.join('\n'), assignment.byteForMask,
      { width: 40, linesPerPage: 25 }));
  fs.writeFileSync(path.join(here, 'ja-kantenji.html'), page('Kantenji', body));
  console.log('ja-kantenji.html + downloads/{helipad-kantenji8.asc,ja-kantenji-8dot.txt}');
}

const index = `<h1>🚁 Language courses in braille</h1>
<p>Learn a language through braille, from lesson 1: every phrase in print,
pronunciation, Unicode braille and as a BRF download, with plain-text
Unicode descriptions (codepoint, pattern name, dot numbers) for every
cell — because an unfamiliar cell alone renders through your current
table as a familiar wrong letter. Grade 1, so you read exactly how it is written.</p>
<ul>${COURSES.map((c) => `<li><a href="${c.id}.html">${esc(c.titleEn)}</a> — ${esc(c.blurbEn)}</li>`).join('')}</ul>
<p>Whole books for the road: <a href="books.html">course books in braille</a> — Japanese N2, Reality Czech, and Greek, Hungarian, Finnish, Icelandic and Hebrew starters from open sources.</p>
<p data-eight-dot>And at the far end of the Japanese course, entirely optional:
<a href="ja-kantenji.html">dare to try kantenji</a>, the 8-dot kanji braille.</p>`;
fs.writeFileSync(path.join(here, 'index.html'), page('Language courses in braille', index));
console.log('index.html');
