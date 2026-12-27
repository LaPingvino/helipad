# PDF.js notice

HELIPAD loads PDF.js 4.2.67 (pdfjs-dist) from the jsDelivr CDN at
runtime, only when the user opens a PDF file. It is not vendored in
this repository.

- Project: PDF.js by Mozilla and contributors
  (https://mozilla.github.io/pdf.js/)
- Licence: Apache License 2.0
  (https://www.apache.org/licenses/LICENSE-2.0)
- Files loaded: `build/pdf.min.mjs` and `build/pdf.worker.min.mjs`
  (versions pinned and matched), plus `cmaps/` and
  `standard_fonts/` data on demand, all from
  `https://cdn.jsdelivr.net/npm/pdfjs-dist@4.2.67/`.

The PDF file itself is processed entirely in the user's browser and
is never sent anywhere.
