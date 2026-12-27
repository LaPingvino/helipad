# HELIPAD

Let your braille take off straight up! A static web page that converts
text to braille in your browser — made for a friend who calls her
braille reader her helicopter, and for anyone else who reads braille
in more than one language.

**Privacy:** everything runs client-side. Your text is never sent
anywhere. Drafts and settings are kept only in your browser's
localStorage. The only network fetches are the site's own static
files (liblouis tables on demand), plus — only if you open a PDF
or use OCR — the PDF.js / tesseract.js engines and their data from
a CDN. The file itself stays on your device.

## What it does

- Type, paste, or open a file; conversion is live.
- 257 liblouis braille systems (grades 0, 1, 1.5, 2 and 3 where
  tables exist: UEB grade 1/2, English grade 3, German Kurzschrift,
  French, Spanish, Arabic, Welsh, Afrikaans grade 2, Norwegian
  grade 3, …) plus Japanese tenji.
- Output: Unicode braille preview (readable on a braille display),
  one-click copy (Unicode or BRF text), `.brf` download
  (Braille ASCII/NABCC, CRLF, form feeds, configurable cells per
  line and lines per page), Unicode braille `.txt` download.
- BRF output uses the real capital and number signs from each
  language table — no dot-7/dot-8 device-table hacks.
- Learn pages for every system (`learn/`), generated from the same
  tables the converter uses: character chart where every print
  character carries its Unicode name and every braille cell a
  plain-text Unicode description (codepoint, pattern name, dot
  numbers — e.g. `⠩ U+2829 BRAILLE PATTERN DOTS-146`), contraction
  examples, sample sentence. The descriptions break an impossible
  loop: an unfamiliar system's cell renders through the reader's
  current table as a familiar wrong letter, but the description is
  ordinary text and reads correctly in the reader's own system.
  Static HTML, readable without JavaScript, with a screen reader
  or braille display (JAWS does the work at the computer: table text
  and aria-labels, no visual-only tooltips). Every chart also
  downloads as plain text (`.txt`) with the same descriptions, to
  take on the road or convert to BRF in a familiar system.
  Learning a new language? Start with grade 1 (uncontracted);
  contractions are a later step. The converter has a learning
  preset button (grade 1, short lines).
- English-only UI; the braille systems themselves cover 250+ languages.
- Braille-first language courses (`learn/courses/`, the 🚁 link at
  the end of the learn index): learn Japanese through tenji, Czech
  through Czech braille (háčky first) or Esperanto, from lesson 1 in
  grade 1 — phrases in print, transliteration and braille with
  Unicode cell descriptions, BRF/Unicode downloads, references to free online
  materials. Plus an optional introduction to kantenji (8-dot kanji
  braille) for readers whose display has 8 dots, as two plain
  files — an ANSI book (`.txt` file, one byte per cell, in the
  device's own terminology) and its `.asc` table: load the table
  on the device, then open the book.
  Plain BRF cannot carry dots 7/8. Each course also downloads as a
  complete book for on-the-road learning (BRF, Unicode braille and
  plain text; kantenji as ANSI book `.txt` + `.asc` table, plus Unicode + plain text):
  contents with page numbers, English explanations in UEB grade 1,
  native examples, cell descriptions. Course braille is generated
  from the same tables and checked (`learn/courses/check.mjs`).
- Mixed documents (in the main converter; `mixed.html` redirects
  there with the demo): several languages/systems in one document.
  Paste mixed text and, if the chosen system does not fit, HELIPAD
  suggests splitting it into sections — auto-split by script runs
  and, inside Latin text, diacritic/stopword language clues per
  sentence, uncertain sections flagged "please check", never
  switched silently. Sections stay editable (system, kind,
  merge/split/move/remove, mode-C transliteration approximation),
  and the plain-text interchange format still round-trips them.
  Multilingual textbooks are the natural shape for this: a
  language-learning book alternating explanation and target
  language paragraph by paragraph, vocabulary lists (word —
  translation lines, split per line, columns classified from the
  document's language pair), dialogues and exercises converts as
  one document; mode C (pure BRF with switch markers) round-trips
  it for the road. A Czech-lesson fixture in the tests pins this.
  Three outputs: A computer-style direct 8-dot cells as two files
  (ANSI book `.txt` file + generated `.asc` table — load the
  table on the device, then open the book); B exact cells with
  in-band language-switch markers a reader can feel; C pure 6-dot
  BRF for plain BRF readers, with switch markers and labelled
  transliteration approximations (romaji/pinyin) where a system
  cannot go in 6 dots. Losses are stated per mode, never folded
  silently.
- Hints, two kinds kept apart: **my usual preferences** (ordered
  language list, preferred system/grade per language, preferred
  output mode, transliteration preference; stored in localStorage,
  export/import as JSON) and **this file** setup (languages present
  most-common-first, system chosen per language for this document,
  output mode; saved in the interchange header and as a sidecar
  JSON, restored on reopen). Preferences break ties in the
  auto-split heuristics and seed document language-pair inference;
  confident evidence in the text always beats a hint, and a section
  reason says "chose X from your preferences" when a hint decided.

### Input formats

| Format | Support |
|---|---|
| .txt, .md | yes |
| .html | yes (headings/paragraphs/lists become lines) |
| .docx, .odt, .epub | yes (own zip+XML reader, no dependencies) |
| image (png/jpg/webp/tiff) | OCR via tesseract.js, lazy-loaded |
| .pdf | yes (text layer via PDF.js, lazy-loaded; scanned PDFs are detected and OCR'd page by page) |
| .rtf, .pptx, .fb2 | not yet |

InQuire (Joop's Go document tool) compiled to WASM was evaluated
for extraction; the dependency-free zip reader plus lazy-loaded
PDF.js cover the common cases without a multi-MB WASM payload.
InQuire-WASM remains the upgrade path for RTF/PPTX/FB2.

PDF details: text is extracted page by page into the editable
field (lines and paragraph breaks reconstructed, diacritics intact;
password-protected and corrupt files get a clear error, never a
silent empty result). A PDF with no text layer is recognised as a
scan: pages are rendered in the browser and OCR'd with the chosen
OCR language, with progress announced. PDF.js 4.2.67 (Apache-2.0)
loads from jsDelivr only when a PDF is opened; see
`licenses/pdfjs-NOTICE.md`.

### OCR

Tesseract.js (Apache-2.0) with the tessdata **best** variant,
lazy-loaded per language (Czech `ces` ≈ 8.6 MB gzipped, cached by
the browser), page segmentation mode 6 (uniform block of text, i.e.
a book page). Diacritics are preserved end to end — there is no
ASCII folding anywhere in HELIPAD — and the result lands in the
editable text field. A sanity check warns when Czech (or Dutch,
Esperanto, …) OCR output contains zero diacritics, which is how
A previous Czech OCR setup silently stripped every háček.
Verified locally: a rendered sample ("Příliš žluťoučký kůň úpěl
ďábelské ódy…") OCRs back with all háčky intact.

### Japanese tenji

Kana or romaji input → standard 6-dot tenji: gojūon, dakuten /
handakuten / yōon / gōyōon prefix cells, sokuon, chōon (long ō/ū
written with chōon, toggleable), numbers with number sign, Latin
with gaiji sign. **No kanji cells** (that is 8-dot kantenji, which
the intended reader does not want). Kanji in the input are flagged and shown as
⠿, never guessed.

Kanji→kana readings need a morphological analyser. Options
evaluated: kuromoji.js (Apache-2.0, ~41 MB unpacked with IPADIC
dictionary — too heavy to vendor for v1; lazy-loading it is the
documented next step, IPADIC licence notice required) and a kakasi
WASM port (kakasi is what Joop's original scripts used; no
maintained browser port found). Until then, paste kana or romaji.

**Legacy mode** recreates Joop's original helicopter setup:
halfwidth katakana in Shift_JIS (JIS X 0201 single-byte, as
`kakasi -Jk -Hk -Kk -iutf8 -osjis` emits, dakuten as separate
bytes) plus a downloadable custom device table
(`downloads/helipad-tenji.asc`) in the same `.asc` format as the
Czech device table, mapping those bytes to tenji cells. Note the
legacy stream is base-then-marker (ｶﾞ), unlike standard tenji
prefix order; that is how the original setup read. Assumptions to
verify on a real 8-dot device: small kana bytes (ｬｭｮ) map to the yōon
prefix cell (dot 4) and small vowels to gōyōon (dots 2-6);
punctuation defaults to halfwidth single-byte (｡､･) instead of
kakasi's double-byte 、。・ so the stream stays single-byte;
ASCII capitals/digits in the device table use the dot-7/dot-8
convention from the Czech table. BRF/Unicode output needs none of
these compromises.

## Known limits

- Contraction quality varies by liblouis table; some tables are
  grade 0 computer braille (e.g. Dutch: capitals/digits pass
  through as ASCII, which BRF readers show as the matching cells).
  There is no contracted Dutch table in liblouis.
- 8-dot systems lose dots 7/8 in BRF (warned in the UI); Unicode
  braille keeps them.
- The vendored liblouis JS build has a fixed 16 MB heap; switching
  between many large tables in one session can exhaust it — reload
  the page if conversion starts failing. One table
  (`zh-tw.ctb`) is too large for this build and fails to load.
- Japanese particles は/へ are written as written, not respelled
  わ/え; word spacing follows your input.

## Roadmap

- Kuromoji lazy-load for kanji→kana (with IPADIC notice).
- InQuire-WASM for more formats (RTF/PPTX/FB2).
- Polyglot transliteration approximations as a general layer:
  Japanese → romaji, Chinese → pinyin, Cyrillic/Greek/Arabic/
  Hebrew/Korean → romanisation, into a familiar Latin braille
  system, intermediate transliteration editable, clearly labelled
  approximation. (Mode C of mixed documents already does this per
  segment; the general converter layer is next.)
- Music braille: paste ABC or upload MusicXML/.mxl → braille music
  (Music Braille Code) BRF/Unicode + learn page. Candidates:
  OpenSheetMusicDisplay braille module, music21 (BSD, ABC+MusicXML
  in, braille out), mlang/bmc + FreeDots (GPL), crisp_notation
  (MIT). ABC→MusicXML is solved (abc2xml/music21), so ABC→braille
  is a chain. Sheet-music OCR now has its own browser-native
  project: [milfolhas](https://github.com/LaPingvino/milfolhas)
  (Go→WASM, AGPL-3.0, separate repo; demo at
  https://lapingvino.github.io/milfolhas/) — helipad will link/load
  it as a distinct component, not absorb its code.

## Development

Static site, no build step for the page itself. Generated files
(language list, learn pages, device table) come from the vendored
tables:

```sh
node tools/generate.mjs        # regenerate languages.json + learn/
node tools/make-unicode-names.mjs  # refresh print-char Unicode names (python3)
node learn/courses/build.mjs   # regenerate courses (learn/courses/)
node learn/courses/check.mjs   # verify course braille vs tables
node tools/mixed-check.mjs     # verify mixed-document modes A/B/C
node --test tests/helipad.test.mjs
python3 -m http.server         # serve locally
```

Adding a language = adding a liblouis table with metadata
(`#-index-name` etc.) to `vendor/liblouis/tables/` and re-running
the generator. Favorites are curated in `tools/generate.mjs`.

## Licences and credits

- HELIPAD's own code: MIT (see `LICENSE`).
- liblouis 3.40.0 engine + tables: LGPL-2.1
  (`licenses/liblouis-LGPL-2.1.txt`, notices in
  `vendor/liblouis/NOTICE.md`). The JS build is the official
  `liblouis/js-build` build (commit 45b746b, 2026-12-01), vendored
  unmodified; tables are fetched on demand, not embedded.
  We wrote our own thin wrapper instead of using the GPL-3
  liblouis-js easy API.
- OCR: tesseract.js (Apache-2.0) + tessdata (Apache-2.0), loaded
  from CDN only when OCR is used.
- PDF: PDF.js 4.2.67 (Apache-2.0, Mozilla), loaded from CDN only
  when a PDF is opened; not vendored. See
  `licenses/pdfjs-NOTICE.md`.
- Unicode character names on learning pages: generated from the
  Unicode Character Database (see `licenses/unicode-NOTICE.md`);
  braille pattern names are algorithmic and derived in code.
- Tenji implementation: our own, following the standard kana→tenji
  system (Braille Authority of Japan). The ra-row uses the standard
  cells (dots 1-5, 1-2-5, 1-4-5, 1-2-4-5, 2-4-5).

- Japanese JLPT N2 braille book (`ja-n2-book.*` downloads): data
  from OpenJLPT (CC BY-SA 4.0; upstream JMdict/KANJIDIC2, Jonathan
  Waller's JLPT lists, Tatoeba), pinned commit in
  `licenses/openjlpt-NOTICE.md`. The book files are CC BY-SA 4.0
  (ShareAlike); HELIPAD code remains MIT.

- Reality Czech braille book (`cs-reality-book.*` downloads):
  Reality Czech by Christian Hilchey / COERLL, UT Austin
  (realityczech.org; site CC BY 4.0, COERLL listing CC BY-SA),
  see `licenses/reality-czech-NOTICE.md`. The book files are
  CC BY-SA 4.0 (ShareAlike); HELIPAD code remains MIT.
- Wishlist course books (`el/hu/fi/is/he-book.*` downloads):
  Greek/Hungarian/Finnish/Hebrew from Wikibooks (CC BY-SA; de 3.0,
  en 4.0), Icelandic from Ylhýra (CC0, pinned commit). Named
  commercial courses (Klik sta Ellinika, MagyarOK, Suomen mestari,
  Íslenska fyrir alla, ulpan books) are not openly licensed and are
  not included. See `licenses/wishlist-books-NOTICE.md`; shelf page
  `learn/courses/books.html`.
- Device test kit (`device-test.*` downloads): HELIPAD's own
  256-byte identity-table test pair + checklist, MIT like the code.

Esperanto course audio: voice eo-gosia from
[esperanto-voice](https://lapingvino.github.io/esperanto-voice/)
(Piper voice based on pl_PL-gosia, CC0 1.0), pre-rendered to MP3.
