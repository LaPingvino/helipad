// Legacy mixed-page wiring. The mixed converter now lives in the
// main converter (index.html); mixed.html redirects there with the
// demo document. This module re-exports the shared conversion core
// (assets/js/mixed-convert.mjs) so existing imports keep working,
// and retains the old page wiring for any page that still loads it.

import { buildOutputs } from './mixed-convert.mjs';
export { buildOutputs, buildOutputsFromSegments, deriveBraille,
  deriveForMode, TABLES, BRAILLE_ONLY, DEMO_DOCUMENT }
  from './mixed-convert.mjs';

// ---------- page wiring (browser only) ----------

const STRINGS = {
title: 'HELIPAD — mixed braille',
tagline: 'One document, several braille systems. Let your braille take off straight up!',
backLink: 'Back to the regular converter',
privacy: 'Privacy: everything happens in your browser. Your text is sent nowhere.',
sourceH: 'Document (interchange format)',
sourceLabel: 'Segments in the helipad-mixed format',
formatH: 'Format help',
formatIntro: 'First line: # helipad-mixed 1. Then per segment a header line :: system kind, followed by the text. Kind is print (braille is derived here) or braille (Unicode cells, already converted).',
formatSystems: 'Systems: nl Dutch (nl-NL-g0), cs Czech, ja Japanese tenji, kan Japanese kantenji (8-dot), mus music braille (braille kind only; cells are not generated or verified), en English UEB grade 1, eo Esperanto, de German grade 1, comp8 computer braille (braille kind only).',
formatApprox: 'Approximation (mode C only): header :: ja print approx romaji>en with a line ~ ohayou gozaimasu below it. Types: romaji, pinyin, spelled, transliteration; after > comes the target system whose braille the transliteration is converted in. Modes A and B always use the original and ignore the approximation.',
formatExample: 'Example: :: cs print / Příliš žluťoučký kůň … — or :: mus braille with Unicode cells below it.',
modeH: 'Choose a mode',
modeLegend: 'Output mode',
modeA: 'A — computer-style: exact 8-dot cells, systems mixed freely, no labels.',
modeADesc: 'Loss: no cells, but the reader cannot see where the system switches (feel/guess). For your device you get two files: an ANSI book (.txt file, as your device calls it) and its table (.asc) — load the table on the device, then open the book. Over 250 patterns: some rare cells are written as two characters, which show as two cells on a reader that does not know the trick — the readme file explains this.',
modeB: 'B — switch markers: exact 8-dot cells, each segment labelled in a way you can feel.',
modeBDesc: 'Loss: no cells. Cost: 6–8 cells per switch (blank, full cell, system code, full cell, blank), visible to the reader — that is the point. A literal full cell in the text is doubled. Output: Unicode text with markers, plus the same as two device files: ANSI book (.txt file) and its table (.asc).',
modeC: 'C — pure BRF: one .brf file, 6-dot Braille ASCII only, readable on any BRF device with a US table.',
modeCDesc: 'Approximation: segments with approx become transliteration in the target system, labelled in the marker (e.g. =JA-R@EN=); the original (kanji identity, kana spelling) is then not in the BRF, but stays in your source text above. Native 8-dot cells without an approximation produce a text error — they are never silently folded to 6-dot. Markers look like =EN= (native) and =KAN-R@EN= (approximation).',
convert: 'Convert',
previewH: 'Output preview',
previewLabel: 'Output (Unicode braille, markers or BRF text, depending on the mode)',
downloadsH: 'Downloads',
downloadsNone: 'Convert first; the download buttons for the chosen mode will appear here.',
download: 'Download',
ready: 'Done',
converting: 'Converting…',
errorPrefix: 'Error: ',
warningsH: 'Warnings (text)',
warningTenji: 'tenji: character not converted (placeholder in the output)',
footerNote: 'made for braille readers and their helicopters',
};

if (typeof document !== 'undefined') {
  const $ = (id) => document.getElementById(id);
  let lastDownloads = [];
  const t = (key) => STRINGS[key] || key;

  function applyStrings() {
    document.title = t('title');
    renderDownloads();
  }

  function renderDownloads() {
    const box = $('downloads');
    box.textContent = '';
    if (!lastDownloads.length) {
      const p = document.createElement('p');
      p.textContent = t('downloadsNone');
      box.append(p);
      return;
    }
    for (const d of lastDownloads) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = `${t('download')} ${d.name}`;
      btn.addEventListener('click', () => {
        const blob = new Blob([d.data], { type: d.type });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = d.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      });
      box.append(btn);
    }
  }

  async function convert() {
    const mode = document.querySelector('input[name="mode"]:checked')?.value || 'B';
    $('status').textContent = t('converting');
    $('errors').textContent = '';
    $('warnings').textContent = '';
    $('convert').disabled = true;
    try {
      const r = await buildOutputs($('source').value, mode);
      $('preview').value = r.preview;
      lastDownloads = r.downloads;
      renderDownloads();
      if (r.warnings.length) {
        const h = document.createElement('h3');
        h.textContent = t('warningsH');
        const ul = document.createElement('ul');
        for (const w of r.warnings) {
          const li = document.createElement('li');
          li.textContent = `${w.system}: ${t('warningTenji')}: ` +
            `${JSON.stringify(w.char)} (${w.kind}, index ${w.index})`;
          ul.append(li);
        }
        $('warnings').append(h, ul);
      }
      $('status').textContent =
        `${t('ready')} — modus/mode ${mode}: ${r.info}. ` +
        r.downloads.map((d) => d.name).join(', ');
    } catch (e) {
      lastDownloads = [];
      renderDownloads();
      $('preview').value = '';
      $('errors').textContent = t('errorPrefix') + (e?.message || String(e));
      $('status').textContent = t('errorPrefix') + (e?.message || String(e));
    } finally {
      $('convert').disabled = false;
    }
  }

  $('convert').addEventListener('click', convert);
  document.querySelectorAll('input[name="mode"]').forEach((r) =>
    r.addEventListener('change', convert));
  applyStrings();
  convert();
}
