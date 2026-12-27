// Document text extraction, all client-side, no dependencies.
// .txt/.md: plain text. .html: DOMParser. .docx/.epub/.odt: zip
// containers read with a small zip reader (stored + deflate via
// DecompressionStream) and DOMParser XML. Headings, paragraphs and
// list items become lines; that structure feeds braille formatting.
// Our own code.

export async function unzip(arrayBuffer) {
  const view = new DataView(arrayBuffer);
  const bytes = new Uint8Array(arrayBuffer);
  // Find End Of Central Directory record.
  let eocd = -1;
  for (let i = bytes.length - 22; i >= 0 && i >= bytes.length - 65557; i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('not a zip file');
  const count = view.getUint16(eocd + 10, true);
  let off = view.getUint32(eocd + 16, true);
  const files = new Map();
  for (let n = 0; n < count; n++) {
    if (view.getUint32(off, true) !== 0x02014b50) break;
    const method = view.getUint16(off + 10, true);
    const compSize = view.getUint32(off + 20, true);
    const nameLen = view.getUint16(off + 28, true);
    const extraLen = view.getUint16(off + 30, true);
    const commentLen = view.getUint16(off + 32, true);
    const localOff = view.getUint32(off + 42, true);
    const name = new TextDecoder().decode(bytes.slice(off + 46, off + 46 + nameLen));
    const lNameLen = view.getUint16(localOff + 26, true);
    const lExtraLen = view.getUint16(localOff + 28, true);
    const dataStart = localOff + 30 + lNameLen + lExtraLen;
    const comp = bytes.slice(dataStart, dataStart + compSize);
    files.set(name, { method, comp });
    off += 46 + nameLen + extraLen + commentLen;
  }
  return {
    names: () => [...files.keys()],
    async text(name) {
      const entry = files.get(name);
      if (!entry) return null;
      if (entry.method === 0) return new TextDecoder().decode(entry.comp);
      if (entry.method === 8) {
        const stream = new Blob([entry.comp]).stream()
          .pipeThrough(new DecompressionStream('deflate-raw'));
        return await new Response(stream).text();
      }
      throw new Error(`unsupported zip compression method ${entry.method}`);
    },
  };
}

function xmlText(xml, { paragraphTags, headingTags = [] }) {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const lines = [];
  const walk = (node) => {
    for (const child of node.children || []) {
      const tag = child.localName;
      if (paragraphTags.includes(tag) || headingTags.includes(tag)) {
        const text = child.textContent.replace(/\s+/g, ' ').trim();
        if (text) lines.push(text);
      } else walk(child);
    }
  };
  walk(doc.documentElement);
  return lines.join('\n');
}

export async function extractDocx(buffer) {
  const zip = await unzip(buffer);
  const xml = await zip.text('word/document.xml');
  if (!xml) throw new Error('docx: word/document.xml not found');
  // w:p paragraphs; heading styles keep their text as own lines.
  return xmlText(xml, { paragraphTags: ['p'] });
}

export async function extractOdt(buffer) {
  const zip = await unzip(buffer);
  const xml = await zip.text('content.xml');
  if (!xml) throw new Error('odt: content.xml not found');
  return xmlText(xml, { paragraphTags: ['p'], headingTags: ['h'] });
}

export async function extractEpub(buffer) {
  const zip = await unzip(buffer);
  const container = await zip.text('META-INF/container.xml');
  let opfPath = null;
  if (container) {
    const doc = new DOMParser().parseFromString(container, 'application/xml');
    opfPath = doc.querySelector('rootfile')?.getAttribute('full-path');
  }
  const names = zip.names().filter((n) => /\.x?html?$/i.test(n)).sort();
  const lines = [];
  for (const name of names) {
    const html = await zip.text(name);
    if (html) lines.push(extractHtml(html));
  }
  return lines.filter(Boolean).join('\n\n');
}

export function extractHtml(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('script,style,nav,header,footer').forEach((e) => e.remove());
  const blocks = doc.querySelectorAll('h1,h2,h3,h4,h5,h6,p,li,blockquote,pre');
  if (!blocks.length) return (doc.body?.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
  return [...blocks].map((b) => b.textContent.replace(/\s+/g, ' ').trim())
    .filter(Boolean).join('\n');
}

export function extractMarkdown(md) {
  return md
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1').replace(/\*([^*]+)\*/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^[-*+]\s+/gm, '')
    .trim();
}

export async function extractFile(file) {
  const name = file.name.toLowerCase();
  if (/\.(txt|text)$/.test(name)) return await file.text();
  if (/\.md$/.test(name)) return extractMarkdown(await file.text());
  if (/\.html?$/.test(name)) return extractHtml(await file.text());
  if (/\.docx$/.test(name)) return extractDocx(await file.arrayBuffer());
  if (/\.odt$/.test(name)) return extractOdt(await file.arrayBuffer());
  if (/\.epub$/.test(name)) return extractEpub(await file.arrayBuffer());
  throw new Error(`unsupported file type: ${file.name}`);
}
