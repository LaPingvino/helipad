// Thin wrapper around the vendored liblouis JS build
// (vendor/liblouis/build-no-tables-utf32.js, liblouis 3.40.0,
// LGPL-2.1). Our own code; we deliberately do not use the GPL-3
// liblouis-js "easy API". Tables are fetched on demand (only the
// chosen table plus its `include` dependencies) and written into
// the Emscripten filesystem. Nothing is sent anywhere: fetches are
// same-origin static files, the user's text never leaves the page.

let modulePromise = null;
const loadedTables = new Set();

function getModule() {
  if (!modulePromise) {
    modulePromise = (async () => {
      if (typeof window !== 'undefined') {
        if (!window.liblouisBuild) throw new Error('liblouis build not loaded');
        return window.liblouisBuild;
      }
      // Node (tests / build script): evaluate the vendored build.
      const fs = await import('node:fs');
      const url = new URL('../../vendor/liblouis/build-no-tables-utf32.js', import.meta.url);
      const code = fs.readFileSync(url, 'utf8');
      globalThis.print = globalThis.print || (() => {});
      globalThis.printErr = globalThis.printErr || ((m) => console.error(m));
      // The build assigns a top-level `var liblouisBuild`.
      return eval(code + '\n;liblouisBuild;');
    })();
  }
  return modulePromise;
}

export async function liblouisVersion() {
  const M = await getModule();
  return M.ccall('lou_version', 'string', [], []);
}

function ensureTablesDir(M) {
  try { M.FS.mkdir('/tables'); } catch { /* already exists */ }
}

function writeTable(M, name, bytes) {
  ensureTablesDir(M);
  try { M.FS.unlink('/tables/' + name); } catch { /* not present */ }
  M.FS_createDataFile('/tables', name, bytes, true, true);
  loadedTables.add(name);
}

export function parseIncludes(tableText) {
  const deps = [];
  for (const line of tableText.split('\n')) {
    const m = line.match(/^\s*include\s+([A-Za-z0-9_.-]+)/);
    if (m) deps.push(m[1]);
  }
  return deps;
}

// Browser: fetch table + dependencies from vendor/liblouis/tables/.
// Node: read from disk. `base` is the URL prefix in the browser.
export async function ensureTable(name, base = 'vendor/liblouis/tables/') {
  const M = await getModule();
  const queue = [name, 'unicode.dis'];
  while (queue.length) {
    const file = queue.shift();
    if (loadedTables.has(file)) continue;
    let bytes;
    if (typeof window !== 'undefined') {
      const res = await fetch(base + file);
      if (!res.ok) throw new Error(`table ${file}: HTTP ${res.status}`);
      bytes = new Uint8Array(await res.arrayBuffer());
    } else {
      const fs = await import('node:fs');
      const url = new URL('../../vendor/liblouis/tables/' + file, import.meta.url);
      bytes = new Uint8Array(fs.readFileSync(url));
    }
    writeTable(M, file, bytes);
    const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    for (const dep of parseIncludes(text)) {
      if (!loadedTables.has(dep)) queue.push(dep);
    }
  }
  return M;
}

// Translate one string (no newlines; caller splits paragraphs).
// Returns Unicode braille. mode: liblouis translation mode bitmask
// (1 = noContractions).
export async function translate(table, text, { mode = 0, base } = {}) {
  const M = await ensureTable(table, base);
  const cps = [...text];
  const inPtr = M._malloc((cps.length + 1) * 4);
  const inLenPtr = M._malloc(4);
  const outCap = cps.length * 4 + 64;
  const outPtr = M._malloc(outCap * 4);
  const outLenPtr = M._malloc(4);
  try {
    cps.forEach((c, i) => { M.HEAP32[(inPtr / 4) + i] = c.codePointAt(0); });
    M.HEAP32[inLenPtr / 4] = cps.length;
    M.HEAP32[outLenPtr / 4] = outCap;
    const ok = M.ccall('lou_translateString', 'number',
      ['string', 'number', 'number', 'number', 'number',
       'number', 'number', 'number', 'number', 'number', 'number'],
      [`/tables/unicode.dis,/tables/${table}`, inPtr, inLenPtr,
       outPtr, outLenPtr, 0, 0, 0, 0, 0, mode]);
    if (!ok) throw new Error(`liblouis could not translate with table ${table}`);
    const outLen = M.HEAP32[outLenPtr / 4];
    let out = '';
    for (let i = 0; i < outLen; i++) {
      out += String.fromCodePoint(M.HEAP32[(outPtr / 4) + i]);
    }
    return out;
  } finally {
    M._free(inPtr); M._free(inLenPtr); M._free(outPtr); M._free(outLenPtr);
  }
}

export async function translateText(table, text, opts = {}) {
  const lines = [];
  for (const para of text.split('\n')) {
    lines.push(para === '' ? '' : await translate(table, para, opts));
  }
  return lines.join('\n');
}
