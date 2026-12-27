// OCR via tesseract.js, lazy-loaded only when the user picks an
// image. Apache-2.0. Language data: tessdata "best" variant
// (ces.traineddata.gz is ~8.6 MB) fetched on demand per language
// and cached by the browser. The image itself never leaves the
// device. Diacritics are preserved end to end: no ASCII folding
// anywhere in HELIPAD. Our own glue code.

const TESSERACT_CDN = 'https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.min.js';
const LANG_PATH = 'https://tessdata.projectnaptha.com/4.0.0_best';

let scriptPromise = null;
function loadScript() {
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = TESSERACT_CDN;
      s.onload = resolve;
      s.onerror = () => reject(new Error('could not load tesseract.js'));
      document.head.appendChild(s);
    });
  }
  return scriptPromise;
}

// image: File/Blob. lang: tesseract code (ces, nld, epo, jpn...).
// onProgress(status, progress 0..1)
export async function ocrImage(image, lang = 'ces', onProgress = () => {}) {
  await loadScript();
  const worker = await window.Tesseract.createWorker(lang, 1, {
    langPath: LANG_PATH,
    gzip: true,
    logger: (m) => onProgress(m.status, m.progress),
  });
  try {
    // PSM 6: assume a uniform block of text (book page). Preserve
    // interword spaces; do not strip diacritics (tesseract does not).
    await worker.setParameters({
      tessedit_pageseg_mode: '6',
      preserve_interword_spaces: '1',
    });
    const { data } = await worker.recognize(image);
    return data.text;
  } finally {
    await worker.terminate();
  }
}

// Sanity check that would have caught a stripped-háčky OCR result:
// Czech text of any length with zero diacritics is almost certainly
// an OCR failure, not Czech.
const DIACRITICS = {
  ces: 'áčďéěíňóřšťúůýžÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ',
  nld: 'ëïéèêáàäöüËÏÉÈÊÁÀÄÖÜ',
  epo: 'ĉĝĥĵŝŭĈĜĤĴŜŬ',
  deu: 'äöüßÄÖÜ', fra: 'àâçéèêëîïôûùüÿÀÂÇÉÈÊËÎÏÔÛÙÜŸ',
  spa: 'áéíóúñüÁÉÍÓÚÑÜ', por: 'áàâãçéêíóôõúÁÀÂÃÇÉÊÍÓÔÕÚ',
};
export function diacriticsWarning(text, lang) {
  const set = DIACRITICS[lang];
  if (!set) return null;
  const letters = (text.match(/\p{L}/gu) || []).length;
  if (letters < 40) return null;
  const found = [...text].filter((c) => set.includes(c)).length;
  if (found === 0) return 'no-diacritics';
  return null;
}
