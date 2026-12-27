// Mixed-braille page: one document, several braille systems.
//
// Input is the helipad-mixed interchange format (see mixed.mjs):
// segments {system, kind, text}, kind "print" (braille derived here
// via that system's table/converter) or "braille" (Unicode cells
// already). Optional approximation info (`approx type>target` header
// plus a `~ transliteration` line) is used only by mode C.
//
// Modes: A computer-style direct 8-dot cells (fake-BRF .ansi + .asc
// + manifest), B in-band language-switch markers (Unicode .txt plus
// fake-BRF pair), C pure 6-dot Braille ASCII .brf (markers +
// transliteration where native cells cannot go). Everything runs in
// the browser; the text never leaves the device.
//
// The derivation/output functions are exported and DOM-free so
// tools/mixed-check.mjs can test the exact code the page runs.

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
  const table = TABLES[system];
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

function manifestText(manifest) {
  const lines = [
    `mode: ${manifest.mode}`,
    `patterns used: ${manifest.patterns} of ${manifest.usableBytes} usable bytes`,
  ];
  if (manifest.spareBytes !== undefined)
    lines.push(`spare bytes: ${manifest.spareBytes}`);
  if (manifest.escaped?.length) {
    lines.push(`direct patterns: ${manifest.directPatterns}`,
      `escaped patterns (dots): ${manifest.escaped.join(' ')}`,
      `escape cell (dots): ${manifest.escapeCell}`,
      `cost: ${manifest.cost}`);
  } else lines.push('escaped patterns: none');
  lines.push('Keep this manifest with the .ansi + .asc pair.');
  return lines.join('\n') + '\n';
}

// Full conversion for one mode. Returns {preview, downloads, info,
// warnings}; downloads are {name, data (string|Uint8Array), type}.
// Throws with a user-readable message on any problem — errors are
// flagged, never folded or guessed.
export async function buildOutputs(sourceText, mode) {
  const segments = parseSegments(sourceText);
  if (!segments.length) throw new Error('no segments found — add at least one ":: system kind" block');
  const warnings = [];
  const derived = await deriveForMode(segments, mode, warnings);
  if (mode === 'A') {
    const preview = derived.map((s) => s.braille).join('\n');
    const { ansi, asc, manifest } = encodeComputer(preview);
    return { preview, warnings, manifest,
      info: `${manifest.patterns}/${manifest.usableBytes} patterns` +
        (manifest.escaped.length
          ? `, ${manifest.escaped.length} escaped (see manifest)` : ''),
      downloads: [
        { name: 'mixed.ansi', data: ansi, type: 'application/octet-stream' },
        { name: 'mixed.asc', data: asc, type: 'text/plain' },
        { name: 'mixed-manifest.json',
          data: JSON.stringify(manifest, null, 2) + '\n', type: 'application/json' },
        { name: 'mixed-manifest.txt', data: manifestText(manifest), type: 'text/plain' },
      ] };
  }
  if (mode === 'B') {
    const preview = encodeMarkers(derived);
    const { ansi, asc, manifest } = encodeComputer(preview);
    return { preview, warnings, manifest,
      info: `${manifest.patterns}/${manifest.usableBytes} patterns` +
        (manifest.escaped.length
          ? `, ${manifest.escaped.length} escaped (see manifest)` : ''),
      downloads: [
        { name: 'mixed-markers.txt', data: preview + '\n', type: 'text/plain;charset=utf-8' },
        { name: 'mixed-markers.ansi', data: ansi, type: 'application/octet-stream' },
        { name: 'mixed-markers.asc', data: asc, type: 'text/plain' },
        { name: 'mixed-markers-manifest.json',
          data: JSON.stringify(manifest, null, 2) + '\n', type: 'application/json' },
        { name: 'mixed-markers-manifest.txt', data: manifestText(manifest), type: 'text/plain' },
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

// ---------- page wiring (browser only) ----------

const STRINGS = {
  nl: {
    title: 'HELIPAD — gemengd braille / mixed braille',
    tagline: 'Eén document, meerdere braillesystemen. Laat je braille recht omhoog opstijgen!',
    backLink: 'Terug naar de gewone omzetter',
    privacy: 'Privacy: alles gebeurt in je browser. Je tekst wordt nergens heen gestuurd.',
    sourceH: 'Document (uitwisselformaat)',
    sourceLabel: 'Segmenten in het helipad-mixed formaat',
    formatH: 'Formaat-hulp',
    formatIntro: 'Eerste regel: # helipad-mixed 1. Daarna per segment een kopregel :: systeem soort, gevolgd door de tekst. Soort is print (braille wordt hier afgeleid) of braille (Unicode-cellen, al omgezet).',
    formatSystems: 'Systemen: nl Nederlands (nl-NL-g0), cs Tsjechisch, ja Japans tenji, kan Japans kantenji (8-punts), mus muziekbraille (alleen braille-soort; cellen worden niet gegenereerd of gecontroleerd), en Engels UEB graad 1, eo Esperanto, de Duits graad 1, comp8 computerbraille (alleen braille-soort).',
    formatApprox: 'Benadering (alleen modus C): kopregel :: ja print approx romaji>en met daaronder een regel ~ ohayou gozaimasu. Typen: romaji, pinyin, spelled, transliteration; na > staat het doelsysteem waarin de transliteratie in braille wordt gezet. In modus A en B wordt altijd het origineel gebruikt en wordt de benadering genegeerd.',
    formatExample: 'Voorbeeld: :: cs print / Příliš žluťoučký kůň … — of :: mus braille met Unicode-cellen eronder.',
    modeH: 'Modus kiezen',
    modeLegend: 'Uitvoermodus',
    modeA: 'A — computerstijl: exacte 8-punts cellen, systemen vrij gemengd, geen labels.',
    modeADesc: 'Verlies: niets aan cellen, maar de lezer ziet niet waar het systeem wisselt (voelen/raden). Apparaatuitvoer is een .ansi + .asc paar met een per-document tabel, plus een manifest; houd die bij elkaar. Meer dan 250 patronen: ontsnappingscellen, die zonder ondersteuning als twee cellen (vol + verkeerd) verschijnen — het manifest legt dat uit.',
    modeB: 'B — wisselmarkeringen: exacte 8-punts cellen, elk segment voelbaar gelabeld.',
    modeBDesc: 'Verlies: niets aan cellen. Kosten: 6–8 cellen per wissel (leeg, volle cel, systeemcode, volle cel, leeg), zichtbaar voor de lezer — dat is juist de bedoeling. Een letterlijke volle cel in de tekst wordt verdubbeld. Uitvoer: Unicode-tekst met markeringen, plus hetzelfde als .ansi + .asc paar (met manifest).',
    modeC: 'C — zuivere BRF: één .brf-bestand, alleen 6-punts Braille ASCII, leesbaar op elk BRF-apparaat met US-tabel.',
    modeCDesc: 'Benadering: segmenten met approx worden transliteratie in het doelsysteem, gelabeld in de markering (bijv. =JA-R@EN=); het origineel (kanji-identiteit, kana-spelling) zit dan niet in de BRF, wel nog in je brontekst hierboven. Native 8-punts cellen zonder benadering geven een foutmelding in tekst — ze worden nooit stil naar 6-punts gevouwen. Markeringen zijn bijv. =EN= (native) en =KAN-R@EN= (benadering).',
    convert: 'Omzetten',
    previewH: 'Voorbeeld van de uitvoer',
    previewLabel: 'Uitvoer (Unicode-braille, markeringen of BRF-tekst, afhankelijk van de modus)',
    downloadsH: 'Downloads',
    downloadsNone: 'Zet eerst om; daarna verschijnen hier de downloadknoppen voor de gekozen modus.',
    download: 'Download',
    ready: 'Klaar',
    converting: 'Bezig met omzetten…',
    errorPrefix: 'Fout: ',
    warningsH: 'Waarschuwingen (tekst)',
    warningTenji: 'tenji: teken niet omgezet (plaatsvervanger in de uitvoer)',
    footerNote: 'gemaakt voor braillelezers en hun helikopters',
  },
  en: {
    title: 'HELIPAD — mixed braille / gemengd braille',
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
    modeADesc: 'Loss: no cells, but the reader cannot see where the system switches (feel/guess). Device output is an .ansi + .asc pair with a per-document table, plus a manifest; keep them together. Over 250 patterns: escape cells, which show as two cells (full + wrong) without escape support — the manifest explains this.',
    modeB: 'B — switch markers: exact 8-dot cells, each segment labelled in a way you can feel.',
    modeBDesc: 'Loss: no cells. Cost: 6–8 cells per switch (blank, full cell, system code, full cell, blank), visible to the reader — that is the point. A literal full cell in the text is doubled. Output: Unicode text with markers, plus the same as an .ansi + .asc pair (with manifest).',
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
  },
};

if (typeof document !== 'undefined') {
  const $ = (id) => document.getElementById(id);
  let lang = 'en';
  let lastDownloads = [];
  const t = (key) => STRINGS[lang][key] || key;

  function applyLang() {
    document.documentElement.lang = lang;
    document.title = t('title');
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      el.textContent = t(el.dataset.i18n);
    });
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

  $('lang-nl').addEventListener('click', () => { lang = 'nl'; applyLang(); });
  $('lang-en').addEventListener('click', () => { lang = 'en'; applyLang(); });
  $('convert').addEventListener('click', convert);
  document.querySelectorAll('input[name="mode"]').forEach((r) =>
    r.addEventListener('change', convert));
  applyLang();
  convert();
}
