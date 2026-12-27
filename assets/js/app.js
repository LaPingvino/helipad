// HELIPAD main page logic. Our own code.
import { translateText } from './liblouis-wrapper.js';
import { convertTenji } from './tenji.js';
import { encodeLegacySjis } from './legacy-sjis.js';
import { formatBrf, formatUnicode } from './braille-cells.js';
import { extractFile } from './extract.js';
import { ocrImage, diacriticsWarning } from './ocr.js';
import { openPdf } from './pdf.js';

const $ = (id) => document.getElementById(id);
const els = {
  system: $('system'), search: $('system-search'), input: $('input'),
  output: $('output'), file: $('file'), width: $('width'), lines: $('lines'),
  noContractions: $('no-contractions'), tenjiOptions: $('tenji-options'),
  tenjiLong: $('tenji-long'), counts: $('counts'), warnings: $('warnings'),
  status: $('status'), learnLink: $('learn-link'),
  downloadSjis: $('download-sjis'), downloadAsc: $('download-asc'),
  ocrRow: $('ocr-row'), ocrLang: $('ocr-lang'), ocrRun: $('ocr-run'),
};

const I18N = {
  nl: {
    tagline: "Laat je braille recht omhoog opstijgen!",
    learnLink: 'Leer een braillesysteem',
    privacy: '<strong>Privacy:</strong> alles gebeurt in je browser. Je tekst wordt nergens heen gestuurd.',
    systemLabel: 'Taal / braillesysteem', searchPlaceholder: 'Zoek een systeem…',
    systemHelp: 'Favorieten staan bovenaan. Typ om te zoeken in alle systemen. Graad 0/1 is onverkort, graad 2/3 is verkort.',
    learnThis: 'Leer dit systeem',
    inputLabel: 'Tekst (typ, plak of open een bestand)',
    inputPlaceholder: 'Typ of plak hier je tekst…',
    fileLabel: 'Open bestand (.txt, .md, .html, .docx, .epub, .odt, .pdf, afbeelding voor OCR)',
    ocrLangLabel: 'OCR-taal', ocrRun: 'OCR uitvoeren',
    optionsLegend: 'Instellingen', widthLabel: 'Cellen per regel',
    linesLabel: 'Regels per pagina',
    noContractions: 'Zonder verkortingen (waar de tabel dat ondersteunt)',
    tenjiLong: 'Lange klinkers met chōon (とう → とー), zoals in tenji',
    outputLabel: 'Braille (Unicode)',
    copyUnicode: 'Kopieer Unicode-braille', copyBrf: 'Kopieer BRF-tekst',
    downloadBrf: 'Download .brf', downloadUnicode: 'Download Unicode-braille .txt',
    downloadSjis: 'Download legacy Shift_JIS .txt',
    downloadAsc: 'Download apparaat-tabel (.asc)',
    aboutH: 'Hoe het werkt',
    about1: 'HELIPAD gebruikt liblouis-tabellen voor meer dan 250 braillesystemen en een eigen tenji-omzetter voor Japans (kana of romaji, geen kanji-cellen). BRF-uitvoer gebruikt echte hoofdletter- en cijfertekens uit de taaltabel, dus geen dot-7/dot-8-trucs uit apparaat-tabellen.',
    about2: 'Je concept en instellingen worden alleen in je eigen browser bewaard (localStorage), zodat je werk niet verloren gaat.',
    footerNote: 'gemaakt voor braillelezers en hun helikopters',
    converted: (c, l, p) => `${c} cellen, ${l} regels, ${p} pagina's.`,
    copied: 'Gekopieerd.', converting: 'Bezig met omzetten…',
    kanjiWarn: (n, chars) => `Let op: ${n} teken(s) niet omgezet (kanji/onbekend): ${chars}. Ze staan als ⠿ in de uitvoer. Plak kana of romaji voor een volledige omzetting.`,
    dots78Warn: (n) => `Let op: ${n} cel(len) met punt 7/8; die gaan verloren in BRF (6 punten). Unicode-braille bewaart ze.`,
    noDiacritics: 'Waarschuwing: deze OCR-tekst bevat geen enkel diakritisch teken. Dat is verdacht — waarschijnlijk heeft de OCR de háčky/accents gestript. Controleer de tekst.',
    ocrBusy: 'OCR bezig… (eerste keer wordt de taaldata geladen)',
    pdfBusy: 'PDF openen… (eerste keer wordt de PDF-engine geladen)',
    pdfPage: (n, total) => `PDF lezen: pagina ${n} van ${total}…`,
    pdfLoaded: (name, pages) => `PDF ${name} geladen (${pages} pagina's).`,
    pdfScanned: (pages) => `Deze PDF (${pages} pagina's) heeft geen tekstlaag — het lijkt een scan. Kies de OCR-taal en voer OCR uit.`,
    pdfOcrPage: (n, total) => `OCR van PDF-pagina ${n} van ${total}…`,
    pdfPassword: 'Deze PDF is met een wachtwoord beveiligd; HELIPAD kan hem niet openen.',
    pdfInvalid: 'Dit bestand is geen geldige PDF (beschadigd of geen PDF).',
    pdfError: 'Deze PDF kon niet worden gelezen.',
    fileLoaded: (n) => `Bestand ${n} geladen.`,
    favorites: 'Favorieten', all: 'Alle systemen',
    learningPreset: 'Leerstand: graad 1, korte regels',
    learningNote: 'Voor een nieuwe taal leren is graad 1 (onverkort) het duidelijkst; verkortingen komen later.',
  },
  en: {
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
  },
};

let lang = localStorage.getItem('helipad.lang') || 'nl';
let systems = [];
let byFile = new Map();
let currentBraille = '';
let currentWarnings = [];
let debounce = null;

function t(key, ...args) {
  const v = I18N[lang][key] || I18N.en[key] || key;
  return typeof v === 'function' ? v(...args) : v;
}

function applyLang() {
  document.documentElement.lang = lang;
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    el.innerHTML = t(el.dataset.i18n);
  });
  document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    el.placeholder = t(el.dataset.i18nPlaceholder);
  });
  localStorage.setItem('helipad.lang', lang);
  buildSystemList(els.search.value);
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
  const favSet = new Set(systems.favorites);
  for (const s of [systems.tenji, ...systems.tables]) {
    if (!match(s)) continue;
    const opt = document.createElement('option');
    opt.value = s.file;
    opt.textContent = systemLabel(s);
    if (s.language) opt.lang = s.language;
    (favSet.has(s.file) ? favGroup : allGroup).appendChild(opt);
  }
  // Favorites in curated order.
  const favOpts = [...favGroup.children];
  favOpts.sort((a, b) =>
    systems.favorites.indexOf(a.value) - systems.favorites.indexOf(b.value));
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
  els.downloadAsc.hidden = !isTenji;
  const slug = system.replace(/\.(tbl|ctb|utb)$/, '');
  els.learnLink.href = `learn/${slug}.html`;
  saveDraft();
  if (!text.trim()) {
    els.output.value = ''; els.counts.textContent = '';
    els.warnings.textContent = ''; currentBraille = '';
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
  if (!els.system.value) els.system.value = 'cs.tbl';
  els.input.value = draft.text || '';
  els.width.value = draft.width || 40;
  els.lines.value = draft.lines || 25;
  els.noContractions.checked = !!draft.noContractions;
  els.tenjiLong.checked = draft.tenjiLong !== false;
  applyLang();
  els.system.value = params.get('table') || draft.system || 'cs.tbl';
  await convert();

  $('lang-nl').addEventListener('click', () => { lang = 'nl'; applyLang(); convert(); });
  $('lang-en').addEventListener('click', () => { lang = 'en'; applyLang(); convert(); });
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
      els.input.value = await extractFile(file);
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

init().catch((e) => { els.status.textContent = String(e.message || e); });
