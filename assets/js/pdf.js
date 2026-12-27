// PDF input via PDF.js (Mozilla), Apache-2.0, lazy-loaded from CDN
// only when the user opens a .pdf — same pattern as tesseract.js in
// ocr.js. The file itself never leaves the device; only the engine
// (and, for CJK documents, character maps) are fetched.
// Pinned version: library and worker must match exactly.
// Our own glue code.

export const PDFJS_VERSION = '4.2.67';
const PDFJS_BASE =
  `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VERSION}`;
export const PDFJS_URLS = {
  lib: `${PDFJS_BASE}/build/pdf.min.mjs`,
  worker: `${PDFJS_BASE}/build/pdf.worker.min.mjs`,
  cmaps: `${PDFJS_BASE}/cmaps/`,
  standardFonts: `${PDFJS_BASE}/standard_fonts/`,
};

let pdfjsPromise = null;
export function loadPdfJs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import(/* @vite-ignore */ PDFJS_URLS.lib).then((pdfjs) => {
      pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_URLS.worker;
      return pdfjs;
    });
  }
  return pdfjsPromise;
}

// --- pure logic (unit-tested in Node) ---

// Rebuild lines/paragraphs from PDF.js text items. Items carry
// str, transform [a,b,c,d,x,y], width, height, hasEOL.
export function pageTextFromItems(items) {
  const lines = [];
  let line = '';
  let prev = null;
  const flush = (blankAfter = false) => {
    const trimmed = line.replace(/[ \t]+$/g, '');
    if (trimmed.trim()) lines.push(trimmed);
    if (blankAfter && lines.length && lines[lines.length - 1] !== '') {
      lines.push('');
    }
    line = '';
  };
  for (const item of items) {
    if (!item || typeof item.str !== 'string') continue; // marked content
    const x = item.transform ? item.transform[4] : 0;
    const y = item.transform ? item.transform[5] : 0;
    const size = item.height || Math.abs(item.transform?.[3] || 12) || 12;
    if (prev) {
      const dy = Math.abs(y - prev.y);
      if (dy > size * 0.5) {
        // New line; a big vertical gap means a paragraph break.
        flush(dy > size * 1.9);
      } else if (line && !line.endsWith(' ') && !item.str.startsWith(' ')) {
        const gap = x - prev.xEnd;
        if (gap > size * 0.25) line += ' ';
      }
    }
    line += item.str;
    prev = { x, y, xEnd: x + (item.width || 0), size };
    if (item.hasEOL) flush(false);
  }
  flush(false);
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  return lines.join('\n');
}

export function joinPdfPages(pageTexts) {
  return pageTexts.map((p) => p.trim()).filter(Boolean).join('\n\n');
}

// A scanned PDF has (almost) no text layer: few letters per page.
export function isScannedPdf(pageTexts) {
  if (!pageTexts.length) return false;
  const letters = pageTexts.join('').match(/\p{L}/gu)?.length || 0;
  return letters < 20 * pageTexts.length;
}

export function classifyPdfError(err) {
  const name = err?.name || '';
  const msg = String(err?.message || err || '');
  if (name === 'PasswordException' || /password/i.test(msg)) {
    return 'pdf-password';
  }
  if (name === 'InvalidPDFException' || name === 'MissingPDFException' ||
      /invalid pdf|no pdf header|corrupt/i.test(msg)) {
    return 'pdf-invalid';
  }
  return 'pdf-error';
}

// --- browser side ---

export async function openPdf(file) {
  const pdfjs = await loadPdfJs();
  const data = new Uint8Array(await file.arrayBuffer());
  let doc;
  try {
    doc = await pdfjs.getDocument({
      data,
      cMapUrl: PDFJS_URLS.cmaps,
      cMapPacked: true,
      standardFontDataUrl: PDFJS_URLS.standardFonts,
    }).promise;
  } catch (err) {
    const e = new Error(classifyPdfError(err));
    e.code = classifyPdfError(err);
    e.cause = err;
    throw e;
  }
  return {
    numPages: doc.numPages,
    async extractText(onProgress = () => {}) {
      const pageTexts = [];
      for (let n = 1; n <= doc.numPages; n++) {
        onProgress(n, doc.numPages);
        const page = await doc.getPage(n);
        const content = await page.getTextContent();
        pageTexts.push(pageTextFromItems(content.items));
        page.cleanup();
      }
      return {
        pageTexts,
        text: joinPdfPages(pageTexts),
        scanned: isScannedPdf(pageTexts),
      };
    },
    // Render one page to a PNG blob for OCR (~300 dpi, capped).
    async renderPageBlob(n, scale = 3) {
      const page = await doc.getPage(n);
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport }).promise;
      page.cleanup();
      return await new Promise((resolve, reject) =>
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('pdf-render'))),
          'image/png'));
    },
    async destroy() {
      await doc.destroy();
    },
  };
}
