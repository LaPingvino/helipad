// Minimal PDF fixture generator for tests: text-layer PDFs with a
// ToUnicode CMap (so Czech háčky extract exactly), an image-only
// (scanned) PDF, and corrupt bytes. No dependencies; the PDFs are
// built in memory, nothing binary is committed.

function buildPdf(objects) {
  const enc = new TextEncoder();
  const chunks = [];
  const offsets = [];
  let length = 0;
  const push = (data) => {
    const bytes = typeof data === 'string' ? enc.encode(data) : data;
    chunks.push(bytes);
    length += bytes.length;
  };
  push('%PDF-1.4\n');
  objects.forEach((body, i) => {
    offsets[i + 1] = length;
    push(`${i + 1} 0 obj\n`);
    push(body);
    push('\nendobj\n');
  });
  const xrefAt = length;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  push(xref);
  push(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\n` +
    `startxref\n${xrefAt}\n%%EOF\n`);
  const out = new Uint8Array(length);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}

function stream(dict, data) {
  const bytes = typeof data === 'string'
    ? new TextEncoder().encode(data) : data;
  const head = new TextEncoder().encode(
    `<< ${dict} /Length ${bytes.length} >>\nstream\n`);
  const tail = new TextEncoder().encode('\nendstream');
  const out = new Uint8Array(head.length + bytes.length + tail.length);
  out.set(head); out.set(bytes, head.length);
  out.set(tail, head.length + bytes.length);
  return out;
}

// pages: array of pages, each an array of text lines (Unicode).
export function makeTextPdf(pages) {
  // Assign single-byte codes >= 128 to non-ASCII characters.
  const codes = new Map();
  let next = 128;
  for (const page of pages) for (const line of page) {
    for (const ch of line) {
      if (ch.codePointAt(0) > 127 && !codes.has(ch)) {
        codes.set(ch, next++);
      }
    }
  }
  const encodeLine = (line) => [...line].map((ch) => {
    if (ch === '(' || ch === ')' || ch === '\\') return '\\' + ch;
    const cp = ch.codePointAt(0);
    if (cp <= 127) return ch;
    return '\\' + codes.get(ch).toString(8).padStart(3, '0');
  }).join('');
  let cmap = '/CIDInit /ProcSet findresource begin\n' +
    '12 dict begin\nbegincmap\n' +
    '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n' +
    '/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n' +
    '1 begincodespacerange\n<00> <FF>\nendcodespacerange\n' +
    `${codes.size} beginbfchar\n`;
  for (const [ch, code] of codes) {
    cmap += `<${code.toString(16).padStart(2, '0')}> ` +
      `<${ch.codePointAt(0).toString(16).padStart(4, '0')}>\n`;
  }
  cmap += 'endbfchar\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend';

  // Objects: 1 catalog, 2 pages, 3 font, 4 ToUnicode, then per page
  // page object + content stream.
  const objects = [];
  const pageIds = pages.map((_, i) => 5 + i * 2);
  objects[0] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`;
  objects[2] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica ' +
    '/Encoding /WinAnsiEncoding /ToUnicode 4 0 R >>';
  objects[3] = stream('', cmap);
  pages.forEach((lines, i) => {
    const content = 'BT /F1 14 Tf 56 780 Td 20 TL\n' +
      lines.map((line) => `(${encodeLine(line)}) Tj T*\n`).join('') + 'ET';
    objects[4 + i * 2] = '<< /Type /Page /Parent 2 0 R ' +
      '/MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> ' +
      `/Contents ${6 + i * 2} 0 R >>`;
    objects[5 + i * 2] = stream('', content);
  });
  return buildPdf(objects);
}

// Image-only page (a filled rectangle image), no text operators:
// the shape of a scanned PDF as far as text extraction cares.
export function makeImageOnlyPdf() {
  const img = new Uint8Array(100 * 100).fill(128);
  const content = 'q 400 0 0 400 100 300 cm /Im1 Do Q';
  return buildPdf([
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] ' +
      '/Resources << /XObject << /Im1 4 0 R >> >> /Contents 5 0 R >>',
    stream('/Type /XObject /Subtype /Image /Width 100 /Height 100 ' +
      '/ColorSpace /DeviceGray /BitsPerComponent 8', img),
    stream('', content),
  ]);
}

export function makeCorruptPdf() {
  return new TextEncoder().encode('%PDF-1.4\nthis is not a real pdf at all');
}
