// HELIPAD main page logic. Our own code.
import { translateText } from './liblouis-wrapper.js';
import { convertTenji } from './tenji.js';
import { encodeLegacySjis } from './legacy-sjis.js';
import { formatBrf, formatUnicode, brfAscTable } from './braille-cells.js';
import { extractFile } from './extract.js';
import { ocrImage, diacriticsWarning } from './ocr.js';
import { openPdf } from './pdf.js';
import { assessMatch, splitIntoSegments } from './autosplit.mjs';
import { isEightDotSystem, visibleSystems, visibleCodes,
  visibleOutputModes } from './sixdot.mjs';
import { buildOutputsFromSegments, DEMO_DOCUMENT } from './mixed-convert.mjs';
import { parseSegments, parseDocument, serializeSegments, SYSTEMS }
  from './mixed.mjs';
import { defaultPreferences, normalizePreferences, parsePreferences,
  serializePreferences, documentSetupFromSegments,
  normalizeDocumentSetup, parseDocumentSetup, serializeDocumentSetup,
  applySetupToSegments, PREFERENCES_KEY, DOCUMENT_SETUP_KEY }
  from './hints.mjs';

const $ = (id) => document.getElementById(id);
const els = {
  system: $('system'), search: $('system-search'), input: $('input'),
  output: $('output'), file: $('file'), width: $('width'), lines: $('lines'),
  noContractions: $('no-contractions'), tenjiOptions: $('tenji-options'),
  sixDot: $('six-dot-display'),
  tenjiLong: $('tenji-long'), counts: $('counts'), warnings: $('warnings'),
  status: $('status'), learnLink: $('learn-link'),
  downloadSjis: $('download-sjis'), downloadAsc: $('download-asc'),
  ocrRow: $('ocr-row'), ocrLang: $('ocr-lang'), ocrRun: $('ocr-run'),
  mixedSuggestion: $('mixed-suggestion'),
  mixedSuggestionText: $('mixed-suggestion-text'),
  mixedSection: $('mixed'), mixedSegmentsBox: $('mixed-segments'),
  mixedStatus: $('mixed-status'), mixedErrors: $('mixed-errors'),
  mixedPreview: $('mixed-preview'), mixedDownloads: $('mixed-downloads'),
};

const STRINGS = {
tagline: "Let your braille take off straight up!",
learnLink: 'Learn a braille system',
privacy: '<strong>Privacy:</strong> everything happens in your browser. Your text is never sent anywhere.',
systemLabel: 'Language / braille system', searchPlaceholder: 'Search systems…',
systemHelp: 'Favorites first. Type to search all systems. Grade 0/1 is uncontracted, grade 2/3 is contracted.',
learnThis: 'Learn this system',
inputLabel: 'Text (type, paste, or open a file)',
inputPlaceholder: 'Type or paste your text here…',
fileLabel: 'Open file (.txt, .md, .html, .docx, .epub, .odt, .pdf, image for OCR)',
ocrLangLabel: 'OCR language', ocrRun: 'Run OCR',
optionsLegend: 'Settings', widthLabel: 'Cells per line',
linesLabel: 'Lines per page',
noContractions: 'No contractions (where the table supports it)',
tenjiLong: 'Long vowels with chōon (とう → とー), as in tenji',
outputLabel: 'Braille (Unicode)',
copyUnicode: 'Copy Unicode braille', copyBrf: 'Copy BRF text',
downloadBrf: 'Download .brf', downloadUnicode: 'Download Unicode braille .txt',
downloadSjis: 'Download legacy Shift_JIS .txt',
downloadAsc: 'Download device table (.asc)',
aboutH: 'How it works',
about1: 'HELIPAD uses liblouis tables for more than 250 braille systems and its own tenji converter for Japanese (kana or romaji, no kanji cells). BRF output uses real capital and number signs from the language table, so no dot-7/dot-8 device-table hacks.',
about2: 'Your draft and settings are stored only in your own browser (localStorage), so your work is not lost.',
footerNote: "made for braille readers and their helicopters",
converted: (c, l, p) => `${c} cells, ${l} lines, ${p} pages.`,
copied: 'Copied.', converting: 'Converting…',
kanjiWarn: (n, chars) => `Warning: ${n} character(s) not converted (kanji/unknown): ${chars}. They appear as ⠿ in the output. Paste kana or romaji for a full conversion.`,
dots78Warn: (n) => `Warning: ${n} cell(s) use dots 7/8; those are lost in BRF (6 dots). Unicode braille keeps them.`,
noDiacritics: 'Warning: this OCR text contains no diacritics at all. That is suspicious — the OCR probably stripped the háčky/accents. Please check the text.',
ocrBusy: 'Running OCR… (language data loads the first time)',
pdfBusy: 'Opening PDF… (the PDF engine loads the first time)',
pdfPage: (n, total) => `Reading PDF: page ${n} of ${total}…`,
pdfLoaded: (name, pages) => `Loaded PDF ${name} (${pages} pages).`,
pdfScanned: (pages) => `This PDF (${pages} pages) has no text layer — it looks like a scan. Choose the OCR language and run OCR.`,
pdfOcrPage: (n, total) => `OCR of PDF page ${n} of ${total}…`,
pdfPassword: 'This PDF is password-protected; HELIPAD cannot open it.',
pdfInvalid: 'This file is not a valid PDF (corrupt, or not a PDF).',
pdfError: 'This PDF could not be read.',
fileLoaded: (n) => `Loaded file ${n}.`,
favorites: 'Favorites', all: 'All systems',
learningPreset: 'Learning preset: grade 1, short lines',
learningNote: 'For learning a new language, grade 1 (uncontracted) is clearest; contractions come later.',
};

let systems = [];
let byFile = new Map();
let currentBraille = '';
let currentWarnings = [];
let debounce = null;

function t(key, ...args) {
  const v = STRINGS[key] || key;
  return typeof v === 'function' ? v(...args) : v;
}

function systemLabel(s) {
  const bits = [s.displayName];
  if (s.grade) bits.push(`grade ${s.grade}`);
  if (s.dots === '8') bits.push('8-dot');
  return bits.join(' · ');
}

function buildSystemList(filter = '') {
  const q = filter.trim().toLowerCase();
  const match = (s) => !q ||
    (s.displayName + ' ' + s.indexName + ' ' + s.file + ' ' + s.language)
      .toLowerCase().includes(q);
  const current = els.system.value;
  els.system.innerHTML = '';
  const favGroup = document.createElement('optgroup');
  favGroup.label = t('favorites');
  const allGroup = document.createElement('optgroup');
  allGroup.label = t('all');
  const favSet = new Set([...(preferences?.languages || [])
    .map((l) => l.system), ...systems.favorites]);
  for (const s of visibleSystems([systems.tenji, ...systems.tables],
      preferences?.sixDotDisplay)) {
    if (!match(s)) continue;
    const opt = document.createElement('option');
    opt.value = s.file;
    opt.textContent = systemLabel(s);
    if (s.language) opt.lang = s.language;
    (favSet.has(s.file) ? favGroup : allGroup).appendChild(opt);
  }
  // Favorites in curated order.
  const favOpts = [...favGroup.children];
  const favOrder = [...(preferences?.languages || []).map((l) => l.system),
    ...systems.favorites];
  favOpts.sort((a, b) => favOrder.indexOf(a.value) - favOrder.indexOf(b.value));
  favOpts.forEach((o) => favGroup.appendChild(o));
  if (favGroup.children.length) els.system.appendChild(favGroup);
  if (allGroup.children.length) els.system.appendChild(allGroup);
  if (current && byFile.has(current)) els.system.value = current;
  if (!els.system.value && els.system.options.length) els.system.selectedIndex = 0;
}

function saveDraft() {
  localStorage.setItem('helipad.draft', JSON.stringify({
    text: els.input.value, system: els.system.value,
    width: els.width.value, lines: els.lines.value,
    noContractions: els.noContractions.checked,
    tenjiLong: els.tenjiLong.checked,
  }));
  const s = byFile.get(els.system.value);
  if (s?.language) {
    const byLang = JSON.parse(localStorage.getItem('helipad.gradeByLang') || '{}');
    byLang[s.language] = s.file;
    localStorage.setItem('helipad.gradeByLang', JSON.stringify(byLang));
  }
}

async function convert() {
  const system = els.system.value;
  const text = els.input.value;
  const isTenji = system === 'ja-tenji';
  els.tenjiOptions.hidden = !isTenji;
  els.downloadSjis.hidden = !isTenji;
  els.downloadAsc.hidden = !isTenji || !!preferences?.sixDotDisplay;
  const slug = system.replace(/\.(tbl|ctb|utb)$/, '');
  els.learnLink.href = `learn/${slug}.html`;
  saveDraft();
  if (!text.trim()) {
    els.output.value = ''; els.counts.textContent = '';
    els.warnings.textContent = ''; currentBraille = '';
    els.mixedSuggestion.hidden = true;
    return;
  }
  els.status.textContent = t('converting');
  try {
    if (isTenji) {
      const r = convertTenji(text, { longVowels: els.tenjiLong.checked });
      currentBraille = r.braille;
      currentWarnings = r.warnings;
    } else {
      currentBraille = await translateText(system, text, {
        mode: els.noContractions.checked ? 1 : 0,
      });
      currentWarnings = [];
    }
  } catch (e) {
    els.status.textContent = String(e.message || e);
    return;
  }
  const width = Number(els.width.value) || 40;
  const lines = Number(els.lines.value) || 25;
  const uni = formatUnicode(currentBraille, { width, linesPerPage: lines });
  const brf = formatBrf(currentBraille, { width, linesPerPage: lines });
  els.output.value = uni.text.replace(/\r\n/g, '\n').replace(/\f/g, '\n\f\n');
  const cells = [...currentBraille.replace(/\n/g, '')].length;
  els.counts.textContent = t('converted', cells, uni.lineCount, uni.pageCount);
  const warns = [];
  if (currentWarnings.length) {
    const chars = [...new Set(currentWarnings.map((w) => w.char))].join(' ');
    warns.push(t('kanjiWarn', currentWarnings.length, chars));
  }
  if (brf.lostDots78) warns.push(t('dots78Warn', brf.lostDots78));
  els.warnings.textContent = warns.join(' ');
  els.status.textContent = els.counts.textContent;
  checkMixedSuggestion(text);
}

function scheduleConvert() {
  clearTimeout(debounce);
  debounce = setTimeout(convert, 250);
}

function download(name, content, type = 'text/plain') {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

async function copyText(text) {
  await navigator.clipboard.writeText(text);
  els.status.textContent = t('copied');
}

let pendingImage = null;
let pendingPdf = null; // opened scanned PDF awaiting OCR

async function init() {
  systems = await (await fetch('assets/js/languages.json')).json();
  byFile = new Map([[systems.tenji.file, systems.tenji],
    ...systems.tables.map((s) => [s.file, s])]);
  const params = new URLSearchParams(location.search);
  const draft = JSON.parse(localStorage.getItem('helipad.draft') || '{}');
  buildSystemList();
  els.system.value = params.get('table') || draft.system || 'cs.tbl';
  if (!els.system.value ||
      (preferences.sixDotDisplay &&
       isEightDotSystem(byFile.get(els.system.value))))
    els.system.value = 'cs.tbl';
  els.input.value = draft.text || '';
  els.width.value = draft.width || 40;
  els.lines.value = draft.lines || 25;
  els.noContractions.checked = !!draft.noContractions;
  els.tenjiLong.checked = draft.tenjiLong !== false;
  localStorage.removeItem('helipad.lang'); // English-only UI; drop the old toggle setting
  initPreferences();
  buildSystemList(els.search.value);
  els.system.value = params.get('table') || draft.system || 'cs.tbl';
  await convert();
  initMixed();

  els.search.addEventListener('input', () => buildSystemList(els.search.value));
  els.system.addEventListener('change', convert);
  els.input.addEventListener('input', scheduleConvert);
  [els.width, els.lines, els.noContractions, els.tenjiLong]
    .forEach((el) => el.addEventListener('change', convert));

  els.file.addEventListener('change', async () => {
    const file = els.file.files[0];
    if (!file) return;
    if (pendingPdf) { await pendingPdf.destroy().catch(() => {}); pendingPdf = null; }
    pendingImage = null;
    if (file.type.startsWith('image/')) {
      pendingImage = file;
      els.ocrRow.hidden = false;
      els.ocrLang.focus();
      return;
    }
    if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') {
      els.status.textContent = t('pdfBusy');
      try {
        const pdf = await openPdf(file);
        const { text, scanned } = await pdf.extractText(
          (n, total) => { els.status.textContent = t('pdfPage', n, total); });
        if (scanned) {
          pendingPdf = pdf;
          els.ocrRow.hidden = false;
          els.status.textContent = t('pdfScanned', pdf.numPages);
          els.warnings.textContent = t('pdfScanned', pdf.numPages);
          els.ocrLang.focus();
          return;
        }
        await pdf.destroy();
        els.input.value = text;
        els.status.textContent = t('pdfLoaded', file.name, pdf.numPages);
        await convert();
        els.input.focus();
      } catch (e) {
        const key = { 'pdf-password': 'pdfPassword', 'pdf-invalid': 'pdfInvalid' }[e.code];
        els.status.textContent = key ? t(key) : t('pdfError');
        els.warnings.textContent = els.status.textContent;
      }
      return;
    }
    try {
      const extracted = await extractFile(file);
      if (extracted.startsWith('# helipad-mixed 1')) {
        const doc = parseDocument(extracted);
        els.input.value = doc.segments.map((s) => s.text).join('\n\n');
        els.status.textContent =
          `Loaded mixed document ${file.name}` +
          (doc.setup ? ' with its saved setup.' : '.');
        await convert();
        openMixed(doc.segments, { setup: doc.setup });
        return;
      }
      els.input.value = extracted;
      els.status.textContent = t('fileLoaded', file.name);
      await convert();
    } catch (e) {
      els.status.textContent = String(e.message || e);
    }
  });

  els.ocrRun.addEventListener('click', async () => {
    if (!pendingImage && !pendingPdf) return;
    els.status.textContent = t('ocrBusy');
    try {
      let text;
      if (pendingPdf) {
        const pages = [];
        for (let n = 1; n <= pendingPdf.numPages; n++) {
          els.status.textContent = t('pdfOcrPage', n, pendingPdf.numPages);
          const blob = await pendingPdf.renderPageBlob(n);
          pages.push(await ocrImage(blob, els.ocrLang.value,
            (status, progress) => {
              els.status.textContent =
                `${t('pdfOcrPage', n, pendingPdf.numPages)} ${status} ${Math.round(progress * 100)}%`;
            }));
        }
        await pendingPdf.destroy().catch(() => {});
        pendingPdf = null;
        text = pages.map((p) => p.trim()).filter(Boolean).join('\n\n');
      } else {
        text = await ocrImage(pendingImage, els.ocrLang.value,
          (status, progress) => {
            els.status.textContent = `${t('ocrBusy')} ${status} ${Math.round(progress * 100)}%`;
          });
      }
      els.input.value = text;
      await convert();
      if (diacriticsWarning(text, els.ocrLang.value)) {
        els.warnings.textContent = t('noDiacritics') + ' ' + els.warnings.textContent;
      }
      els.input.focus();
    } catch (e) {
      els.status.textContent = String(e.message || e);
    }
  });

  $('learning-preset').addEventListener('click', async () => {
    const cur = byFile.get(els.system.value);
    if (cur?.language) {
      const g1 = [systems.tenji, ...systems.tables].find(
        (x) => x.language === cur.language && (x.grade === '1' || x.grade === '0'));
      if (g1) els.system.value = g1.file;
    }
    els.width.value = 32;
    els.noContractions.checked = true;
    await convert();
  });
  $('copy-unicode').addEventListener('click', () => copyText(els.output.value));
  $('copy-brf').addEventListener('click', () => {
    const brf = formatBrf(currentBraille, {
      width: Number(els.width.value) || 40,
      linesPerPage: Number(els.lines.value) || 25,
    });
    copyText(brf.text);
  });
  $('download-brf').addEventListener('click', () => {
    const brf = formatBrf(currentBraille, {
      width: Number(els.width.value) || 40,
      linesPerPage: Number(els.lines.value) || 25,
    });
    download('helipad.brf', brf.text);
  });
  $('download-brf-asc').addEventListener('click', () => {
    download('BRF.asc', brfAscTable());
  });
  $('download-unicode').addEventListener('click', () => {
    const uni = formatUnicode(currentBraille, {
      width: Number(els.width.value) || 40,
      linesPerPage: Number(els.lines.value) || 25,
    });
    download('helipad-braille.txt', uni.text);
  });
  els.downloadSjis.addEventListener('click', () => {
    const r = encodeLegacySjis(els.input.value);
    download('helipad-tenji-sjis.txt',
      new Blob([r.bytes], { type: 'text/plain;charset=shift_jis' }));
  });
}


// ---------- hints: my usual preferences + this file ----------
// Preferences are hints for the heuristics (tie-breaks, seeding),
// never overrides. This-file setup is separate and travels with
// the document. See hints.mjs.
let preferences = defaultPreferences();
let documentSetup = null;

function setMixedMode(mode) {
  const radio = document.querySelector(
    `input[name="mixed-mode"][value="${mode}"]`);
  if (radio) radio.checked = true;
}
function currentMixedMode() {
  return document.querySelector('input[name="mixed-mode"]:checked')?.value
    || preferences.outputMode;
}
function savePreferences(status) {
  preferences = normalizePreferences(preferences);
  localStorage.setItem(PREFERENCES_KEY, serializePreferences(preferences));
  if (status) $('pref-status').textContent = status;
}
function systemChoicesFor(code, current) {
  const all = visibleSystems([systems.tenji, ...systems.tables],
    preferences?.sixDotDisplay);
  const matches = all.filter((x) =>
    (x.language || '').split('-')[0] === code ||
    (code === 'kan' && x.file === 'ja-kantenji.utb'));
  if (current && !matches.some((x) => x.file === current)) {
    const cur = byFile.get(current);
    if (cur) matches.unshift(cur);
    else matches.unshift({ file: current, displayName: current, grade: '' });
  }
  return matches;
}
function fillSystemSelect(select, code, current, labelPrefix) {
  select.textContent = '';
  for (const choice of systemChoicesFor(code, current)) {
    const opt = document.createElement('option');
    opt.value = choice.file;
    opt.textContent = systemLabel(choice);
    select.append(opt);
  }
  if (current) select.value = current;
  select.setAttribute('aria-label', labelPrefix);
}
const TRANSLIT_LABELS = {
  native: 'native cells (no approximation)',
  romaji: 'romaji approximation in pure BRF',
  pinyin: 'pinyin approximation in pure BRF',
  transliteration: 'transliteration approximation in pure BRF',
};
function fillTranslitSelect(select, current, label) {
  select.textContent = '';
  for (const [value, text] of Object.entries(TRANSLIT_LABELS)) {
    const opt = document.createElement('option');
    opt.value = value;
    opt.textContent = text;
    select.append(opt);
  }
  select.value = current || 'native';
  select.setAttribute('aria-label', label);
}

function renderPreferences() {
  const box = $('pref-languages');
  box.textContent = '';
  preferences.languages.forEach((entry, i) => {
    const fs = document.createElement('fieldset');
    const legend = document.createElement('legend');
    legend.textContent = `${i + 1}. ${SYSTEMS[entry.code] || entry.code} (${entry.code})`;
    fs.append(legend);
    const sysLabel = document.createElement('label');
    sysLabel.textContent = 'Preferred system / grade ';
    const sysSelect = document.createElement('select');
    fillSystemSelect(sysSelect, entry.code, entry.system,
      `Preferred system for ${entry.code}`);
    sysSelect.addEventListener('change', () => {
      entry.system = sysSelect.value;
      entry.grade = byFile.get(sysSelect.value)?.grade || '';
      savePreferences(`Preferred system for ${entry.code}: ` +
        `${sysSelect.selectedOptions[0]?.textContent || entry.system}.`);
      buildSystemList(els.search.value);
    });
    sysLabel.append(sysSelect);
    fs.append(sysLabel);
    const transLabel = document.createElement('label');
    transLabel.textContent = ' Approximation ';
    const transSelect = document.createElement('select');
    fillTranslitSelect(transSelect, entry.transliteration,
      `Approximation preference for ${entry.code}`);
    transSelect.addEventListener('change', () => {
      entry.transliteration = transSelect.value;
      savePreferences(`Approximation for ${entry.code}: ${transSelect.value}.`);
    });
    transLabel.append(transSelect);
    fs.append(transLabel);
    const row = document.createElement('p');
    const btn = (label, fn, disabled = false) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.disabled = disabled;
      b.setAttribute('aria-label', `${entry.code}: ${label}`);
      b.addEventListener('click', fn);
      row.append(b);
    };
    btn('Move up', () => {
      [preferences.languages[i - 1], preferences.languages[i]] =
        [preferences.languages[i], preferences.languages[i - 1]];
      savePreferences(`${entry.code} moved up; order is now ` +
        preferences.languages.map((l) => l.code).join(', ') + '.');
      renderPreferences();
    }, i === 0);
    btn('Move down', () => {
      [preferences.languages[i + 1], preferences.languages[i]] =
        [preferences.languages[i], preferences.languages[i + 1]];
      savePreferences(`${entry.code} moved down; order is now ` +
        preferences.languages.map((l) => l.code).join(', ') + '.');
      renderPreferences();
    }, i === preferences.languages.length - 1);
    btn('Remove', () => {
      preferences.languages.splice(i, 1);
      savePreferences(`${entry.code} removed from preferences.`);
      renderPreferences();
    }, preferences.languages.length === 1);
    fs.append(row);
    box.append(fs);
  });
  const addSelect = $('pref-add-language');
  addSelect.textContent = '';
  for (const [code, label] of Object.entries(SYSTEMS)) {
    if (preferences.sixDotDisplay &&
        !visibleCodes([code], true).length) continue;
    if (preferences.languages.some((l) => l.code === code)) continue;
    const opt = document.createElement('option');
    opt.value = code;
    opt.textContent = `${label} (${code})`;
    addSelect.append(opt);
  }
  $('pref-output-mode').value = preferences.outputMode;
}

// 6-dot display mode: hide 8-dot systems/outputs, keep BRF,
// Unicode and plain text. Remembered in preferences.
function applySixDotDisplay(announce = false) {
  const on = !!preferences.sixDotDisplay;
  els.sixDot.checked = on;
  for (const el of document.querySelectorAll('[data-eight-dot]'))
    el.hidden = on;
  for (const opt of $('pref-output-mode').options)
    opt.disabled = on && !visibleOutputModes(on).includes(opt.value);
  if (on) {
    $('pref-output-mode').value = 'C';
    setMixedMode('C');
    // A selected 8-dot system falls back to a 6-dot one.
    if (isEightDotSystem(byFile.get(els.system.value))) {
      const lang = byFile.get(els.system.value)?.language;
      const fallback = visibleSystems(systems.tables, true)
        .find((x) => x.language === lang) || byFile.get('cs.tbl');
      if (fallback) els.system.value = fallback.file;
    }
    mixedSegments = mixedSegments.map((seg) =>
      seg.system === 'kan' ? { ...seg, system: 'ja' }
        : seg.system === 'comp8' ? { ...seg, system: 'en' } : seg);
  }
  buildSystemList(els.search.value);
  if (on && isEightDotSystem(byFile.get(els.system.value)))
    els.system.value = 'cs.tbl';
  renderPreferences();
  if (!els.mixedSection.hidden) { renderSegments(); convertMixed(); }
  convert();
  if (announce) els.status.textContent = on
    ? '6-dot display on: 8-dot options hidden, BRF and Unicode stay.'
    : '6-dot display off: all options shown.';
}

function initPreferences() {
  try {
    const stored = localStorage.getItem(PREFERENCES_KEY);
    preferences = stored ? parsePreferences(stored) : defaultPreferences();
  } catch { preferences = defaultPreferences(); }
  renderPreferences();
  els.sixDot.addEventListener('change', () => {
    preferences.sixDotDisplay = els.sixDot.checked;
    savePreferences(els.sixDot.checked
      ? '6-dot display on.' : '6-dot display off.');
    applySixDotDisplay(true);
  });
  applySixDotDisplay();
  $('pref-add').addEventListener('click', () => {
    const code = $('pref-add-language').value;
    if (!code) return;
    preferences.languages.push({ code, system: '', grade: '',
      transliteration: code === 'ja' || code === 'kan' ? 'romaji'
        : code === 'zh' ? 'pinyin' : 'native' });
    preferences = normalizePreferences(preferences);
    savePreferences(`${code} added to preferences.`);
    renderPreferences();
  });
  $('pref-output-mode').addEventListener('change', (e) => {
    preferences.outputMode = e.target.value;
    savePreferences(`Preferred mixed output mode: ${e.target.value}.`);
    if (!documentSetup) setMixedMode(e.target.value);
  });
  $('pref-export').addEventListener('click', () =>
    download('helipad-preferences.json', serializePreferences(preferences),
      'application/json'));
  $('pref-import').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      preferences = parsePreferences(await file.text());
      savePreferences('Preferences imported: ' +
        preferences.languages.map((l) => l.code).join(', ') + '.');
      renderPreferences();
      applySixDotDisplay();
    } catch (err) {
      $('pref-status').textContent = 'Import failed: ' + err.message;
    }
    e.target.value = '';
  });
  $('pref-reset').addEventListener('click', () => {
    preferences = defaultPreferences();
    savePreferences('Preferences reset to defaults: ' +
      preferences.languages.map((l) => l.code).join(', ') + '.');
    renderPreferences();
    applySixDotDisplay();
  });
  initFileSetup();
}

// This file: languages present (most common first), editable
// system per language, output mode — distinct from preferences.
function renderFileSetup() {
  const box = $('file-setup');
  if (!box || box.contains(document.activeElement)) return;
  syncSegmentsFromDom();
  const setup = documentSetupFromSegments(
    mixedSegments.filter((s) => s.text.trim()), currentMixedMode(),
    preferences);
  // Keep explicit this-file choices over freshly computed defaults.
  if (documentSetup) {
    for (const entry of setup.languages) {
      const saved = documentSetup.languages.find((l) => l.code === entry.code);
      if (saved?.system) entry.system = saved.system;
      if (saved?.transliteration) entry.transliteration = saved.transliteration;
    }
    setup.outputMode = documentSetup.outputMode || setup.outputMode;
  }
  documentSetup = setup;
  box.textContent = '';
  if (!setup.languages.length) {
    box.textContent = 'No sections yet.';
    return;
  }
  const list = document.createElement('ol');
  for (const entry of setup.languages) {
    const li = document.createElement('li');
    li.textContent = `${SYSTEMS[entry.code] || entry.code} (${entry.code}) — ` +
      `${entry.sections} section(s), ${entry.characters} characters. `;
    const sysSelect = document.createElement('select');
    fillSystemSelect(sysSelect, entry.code, entry.system,
      `System for ${entry.code} in this file`);
    sysSelect.addEventListener('change', () => {
      syncSegmentsFromDom();
      entry.system = sysSelect.value;
      entry.grade = byFile.get(sysSelect.value)?.grade || '';
      mixedSegments = mixedSegments.map((seg) => seg.system === entry.code
        ? { ...seg, table: sysSelect.value === 'ja-tenji'
            ? undefined : sysSelect.value }
        : seg);
      documentSetup = setup;
      localStorage.setItem(DOCUMENT_SETUP_KEY,
        serializeDocumentSetup(documentSetup));
      $('file-setup-status').textContent =
        `This file: ${entry.code} uses ${sysSelect.value}. ` +
        'Your usual preferences are unchanged.';
      renderSegments();
      convertMixed();
    });
    li.append(sysSelect);
    const transSelect = document.createElement('select');
    fillTranslitSelect(transSelect, entry.transliteration,
      `Approximation for ${entry.code} in this file`);
    transSelect.addEventListener('change', () => {
      syncSegmentsFromDom();
      entry.transliteration = transSelect.value;
      mixedSegments = applySetupToSegments(mixedSegments, setup);
      documentSetup = setup;
      $('file-setup-status').textContent =
        `This file: ${entry.code} approximation ${transSelect.value}.`;
      renderSegments();
    });
    li.append(transSelect);
    list.append(li);
  }
  box.append(list);
  const modeP = document.createElement('p');
  modeP.textContent = `Output mode for this file: ${setup.outputMode} ` +
    '(change it with the output mode choices below).';
  box.append(modeP);
}

function initFileSetup() {
  $('file-download-document').addEventListener('click', () => {
    syncSegmentsFromDom();
    const setup = documentSetupFromSegments(
      mixedSegments.filter((s) => s.text.trim()), currentMixedMode(),
      preferences);
    download('helipad-mixed-document.txt',
      serializeSegments(mixedSegments, setup));
    $('file-setup-status').textContent =
      'Downloaded the document with its setup in the header; ' +
      'reopening it here restores languages, systems and mode.';
  });
  $('file-download-setup').addEventListener('click', () => {
    syncSegmentsFromDom();
    const setup = documentSetupFromSegments(
      mixedSegments.filter((s) => s.text.trim()), currentMixedMode(),
      preferences);
    download('helipad-document-setup.json',
      serializeDocumentSetup(setup), 'application/json');
  });
  $('file-open-setup').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      if (text.startsWith('# helipad-mixed 1')) {
        const doc = parseDocument(text);
        openMixed(doc.segments, { setup: doc.setup });
        $('file-setup-status').textContent =
          'Document opened' + (doc.setup
            ? ' with its saved setup restored.' : '.');
      } else {
        const setup = parseDocumentSetup(text);
        syncSegmentsFromDom();
        openMixed(applySetupToSegments(mixedSegments, setup),
          { setup });
        $('file-setup-status').textContent =
          'Setup applied to this file: ' +
          setup.languages.map((l) => l.code).join(', ') +
          `, mode ${setup.outputMode}. Preferences unchanged.`;
      }
    } catch (err) {
      $('file-setup-status').textContent = 'Open failed: ' + err.message;
    }
    e.target.value = '';
  });
}

// ---------- mixed document (integrated) ----------
// Segment list UI over the shared mixed core. Auto-match only ever
// *suggests*; accepting is one click, dismissing keeps the single
// system, and every suggested section stays editable.
let mixedSegments = [];
let pendingSuggestion = null; // {key, segments}
let dismissedSuggestionKey = null;
let mixedDownloads = [];

function chosenMixedCode() {
  const file = els.system.value;
  if (file === 'ja-tenji') return 'ja';
  if (file === 'ja-kantenji.utb') return 'kan';
  const lang = byFile.get(file)?.language || 'en';
  return lang.split('-')[0];
}

function checkMixedSuggestion(text) {
  if (!els.mixedSection.hidden) return; // already in mixed mode
  const code = chosenMixedCode();
  const result = assessMatch(text, { chosenSystem: code,
    braille: currentBraille, warnings: currentWarnings,
    hints: preferences });
  const key = code + '\n' + text;
  if (result.clean || key === dismissedSuggestionKey) {
    els.mixedSuggestion.hidden = true;
    pendingSuggestion = null;
    return;
  }
  pendingSuggestion = { key, segments: result.segments };
  const systemsList = result.segments
    .map((s) => s.system + (s.uncertain ? '?' : '')).join(', ');
  els.mixedSuggestionText.textContent =
    'This text mixes scripts/languages — split into sections? ' +
    `Why: ${result.reasons.join('; ')}. ` +
    `Suggested ${result.segments.length} section(s): ${systemsList} ` +
    '(? = please check).' +
    (result.segments.some((s) => s.reason?.includes('from your preferences'))
      ? ' Some choices came from your preferences (hints), as noted per section.'
      : '') +
    ' Your single-system conversion above stays as it is until you accept.';
  els.mixedSuggestion.hidden = false;
}

function syncSegmentsFromDom() {
  const boxes = els.mixedSegmentsBox.querySelectorAll('fieldset[data-index]');
  if (!boxes.length) return;
  mixedSegments = [...boxes].map((box) => {
    const get = (cls) => box.querySelector('.' + cls);
    const seg = {
      ...(box.dataset.table ? { table: box.dataset.table } : {}),
      system: get('seg-system').value,
      kind: get('seg-kind').value,
      text: get('seg-text').value,
      reason: box.dataset.reason || '',
      uncertain: box.dataset.uncertain === '1',
    };
    const approxType = get('seg-approx-type').value;
    if (approxType) seg.approx = { type: approxType,
      target: get('seg-approx-target').value,
      transliteration: get('seg-approx-text').value };
    return seg;
  });
}

function systemOptions(selected) {
  const codes = visibleCodes(Object.keys(SYSTEMS),
    preferences?.sixDotDisplay);
  return Object.entries(SYSTEMS)
    .filter(([code]) => codes.includes(code)).map(([code, label]) =>
    `<option value="${code}"${code === selected ? ' selected' : ''}>` +
    `${label} (${code})</option>`).join('');
}

function renderSegments() {
  els.mixedSegmentsBox.textContent = '';
  mixedSegments.forEach((seg, i) => {
    const fs = document.createElement('fieldset');
    fs.dataset.index = i;
    fs.dataset.reason = seg.reason || '';
    fs.dataset.table = seg.table || '';
    fs.dataset.uncertain = seg.uncertain ? '1' : '';
    const legend = document.createElement('legend');
    legend.textContent = `Section ${i + 1}: ${SYSTEMS[seg.system] || seg.system}` +
      (seg.uncertain ? ' (please check)' : '');
    fs.append(legend);
    if (seg.reason) {
      const p = document.createElement('p');
      p.textContent = 'Suggested because: ' + seg.reason;
      fs.append(p);
    }
    const mk = (html) => {
      const div = document.createElement('div');
      div.innerHTML = html;
      fs.append(div);
      return div;
    };
    mk(`<label>System <select class="seg-system" aria-label="Section ${i + 1} system">${systemOptions(seg.system)}</select></label>
        <label>Kind <select class="seg-kind" aria-label="Section ${i + 1} kind">
          <option value="print"${seg.kind === 'print' ? ' selected' : ''}>print text</option>
          <option value="braille"${seg.kind === 'braille' ? ' selected' : ''}>Unicode braille cells</option>
        </select></label>`);
    const textDiv = mk(`<label>Section ${i + 1} text ` +
      `<textarea class="seg-text" rows="4" cols="60"></textarea></label>`);
    textDiv.querySelector('textarea').value = seg.text;
    const approx = seg.approx || {};
    const approxDiv = mk(
      `<label>Mode C approximation <select class="seg-approx-type" aria-label="Section ${i + 1} approximation type">
         <option value="">none (native cells)</option>
         ${['romaji', 'pinyin', 'spelled', 'transliteration'].map((t) =>
           `<option value="${t}"${approx.type === t ? ' selected' : ''}>${t}</option>`).join('')}
       </select></label>
       <label>in system <select class="seg-approx-target" aria-label="Section ${i + 1} approximation target">${systemOptions(approx.target || 'en')}</select></label>
       <label>transliteration <input class="seg-approx-text" type="text" aria-label="Section ${i + 1} transliteration"></label>`);
    approxDiv.querySelector('.seg-approx-text').value =
      approx.transliteration || '';
    const btnRow = document.createElement('p');
    const btn = (label, fn, disabled = false) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.disabled = disabled;
      b.setAttribute('aria-label', `Section ${i + 1}: ${label}`);
      b.addEventListener('click', () => { syncSegmentsFromDom(); fn(); });
      btnRow.append(b);
    };
    btn('Merge with previous', () => {
      mixedSegments[i - 1].text += '\n' + mixedSegments[i].text;
      mixedSegments.splice(i, 1);
      renderSegments();
    }, i === 0);
    btn('Split at cursor', () => {
      const ta = fs.querySelector('.seg-text');
      const at = ta.selectionStart;
      const text = mixedSegments[i].text;
      if (!at || at >= text.length) {
        els.mixedStatus.textContent =
          'Put the cursor inside the section text first, then split.';
        return;
      }
      mixedSegments.splice(i, 1,
        { ...mixedSegments[i], text: text.slice(0, at).trim() },
        { ...mixedSegments[i], text: text.slice(at).trim(),
          reason: 'split manually — please check', uncertain: true });
      renderSegments();
    });
    btn('Move up', () => {
      [mixedSegments[i - 1], mixedSegments[i]] =
        [mixedSegments[i], mixedSegments[i - 1]];
      renderSegments();
    }, i === 0);
    btn('Move down', () => {
      [mixedSegments[i + 1], mixedSegments[i]] =
        [mixedSegments[i], mixedSegments[i + 1]];
      renderSegments();
    }, i === mixedSegments.length - 1);
    btn('Remove section', () => {
      mixedSegments.splice(i, 1);
      renderSegments();
    }, mixedSegments.length === 1);
    fs.append(btnRow);
    els.mixedSegmentsBox.append(fs);
  });
  renderFileSetup();
}

function renderMixedDownloads() {
  els.mixedDownloads.textContent = '';
  if (!mixedDownloads.length) {
    els.mixedDownloads.textContent =
      'Convert first; download buttons will appear here.';
    return;
  }
  for (const d of mixedDownloads) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = 'Download ' + d.name;
    b.addEventListener('click', () =>
      download(d.name, new Blob([d.data], { type: d.type })));
    els.mixedDownloads.append(b);
  }
}

async function convertMixed() {
  syncSegmentsFromDom();
  const mode = preferences.sixDotDisplay ? 'C'
    : document.querySelector(
      'input[name="mixed-mode"]:checked')?.value || 'B';
  documentSetup = documentSetupFromSegments(
    mixedSegments.filter((s) => s.text.trim()), mode, preferences);
  localStorage.setItem(DOCUMENT_SETUP_KEY,
    serializeDocumentSetup(documentSetup));
  els.mixedStatus.textContent = 'Converting mixed document…';
  els.mixedErrors.textContent = '';
  try {
    const r = await buildOutputsFromSegments(
      mixedSegments.filter((s) => s.text.trim()), mode);
    els.mixedPreview.value = r.preview;
    mixedDownloads = r.downloads;
    renderMixedDownloads();
    const warn = r.warnings.length
      ? ` Warnings: ${r.warnings.map((w) =>
          `${w.system}: ${JSON.stringify(w.char)} not converted`).join('; ')}.`
      : '';
    els.mixedStatus.textContent =
      `Done — mode ${mode}: ${r.info}. Downloads: ` +
      r.downloads.map((d) => d.name).join(', ') + '.' + warn;
  } catch (e) {
    mixedDownloads = [];
    renderMixedDownloads();
    els.mixedPreview.value = '';
    els.mixedErrors.textContent = 'Error: ' + (e?.message || String(e));
    els.mixedStatus.textContent = els.mixedErrors.textContent;
  }
}

function openMixed(segments, { focus = true, setup = null } = {}) {
  documentSetup = setup ? normalizeDocumentSetup(setup) : null;
  const base = segments.length ? segments
    : [{ system: chosenMixedCode(), kind: 'print', text: els.input.value }];
  mixedSegments = applySetupToSegments(base, documentSetup || preferences);
  if (preferences.sixDotDisplay)
    mixedSegments = mixedSegments.map((seg) =>
      seg.system === 'kan' ? { ...seg, system: 'ja' }
        : seg.system === 'comp8' ? { ...seg, system: 'en' } : seg);
  setMixedMode(preferences.sixDotDisplay ? 'C'
    : documentSetup?.outputMode || preferences.outputMode);
  els.mixedSection.hidden = false;
  els.mixedSuggestion.hidden = true;
  renderSegments();
  renderMixedDownloads();
  if (focus) {
    const h = $('mixed-h');
    h.tabIndex = -1;
    h.focus();
  }
  convertMixed();
}

function initMixed() {
  $('mixed-accept').addEventListener('click', () => {
    if (pendingSuggestion) openMixed(pendingSuggestion.segments);
  });
  $('mixed-dismiss').addEventListener('click', () => {
    dismissedSuggestionKey = pendingSuggestion?.key || null;
    pendingSuggestion = null;
    els.mixedSuggestion.hidden = true;
    els.status.textContent =
      'Kept the single system. Mixed sections are still available below.';
  });
  const openFromText = () => openMixed(splitIntoSegments(els.input.value,
    { defaultSystem: chosenMixedCode(), hints: preferences }));
  const openDemo = () => openMixed(parseSegments(DEMO_DOCUMENT));
  $('mixed-open').addEventListener('click', openFromText);
  $('mixed-open-demo').addEventListener('click', openDemo);
  $('mixed-demo').addEventListener('click', openDemo);
  $('mixed-add').addEventListener('click', () => {
    syncSegmentsFromDom();
    mixedSegments.push({ system: 'en', kind: 'print', text: '',
      reason: 'added manually', uncertain: true });
    renderSegments();
  });
  $('mixed-close').addEventListener('click', () => {
    els.mixedSection.hidden = true;
    els.input.focus();
    checkMixedSuggestion(els.input.value);
  });
  $('mixed-convert').addEventListener('click', convertMixed);
  document.querySelectorAll('input[name="mixed-mode"]').forEach((r) =>
    r.addEventListener('change', convertMixed));
  const params = new URLSearchParams(location.search);
  if (params.get('demo') === 'mixed') openDemo();
  else if (location.hash === '#mixed') openFromText();
}

init().catch((e) => { els.status.textContent = String(e.message || e); });
