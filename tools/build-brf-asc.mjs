// Generate/check BRF.asc (static download at repo root).
// Run: node tools/build-brf-asc.mjs [--check]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { brfAscTable, NABCC } from '../assets/js/braille-cells.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const file = path.join(root, 'BRF.asc');
const expected = brfAscTable();
if (process.argv.includes('--check')) {
  const actual = fs.readFileSync(file, 'utf8');
  if (actual !== expected) throw new Error('BRF.asc differs from regenerated table');
  const rows = actual.trim().split('\r\n').slice(1);
  if (rows.length !== 64) throw new Error(`BRF.asc has ${rows.length} rows, want 64`);
  const bytes = new Set(rows.map((r) => {
    const letter = r.split(' ').at(-1);
    return /^[A-Za-z]$/.test(letter) ? letter.charCodeAt(0) : Number(letter);
  }));
  for (const ch of NABCC)
    if (!bytes.has(ch.charCodeAt(0))) throw new Error(`BRF.asc missing byte ${ch}`);
  console.log('BRF.asc check: OK (64 cells)');
} else {
  fs.writeFileSync(file, expected);
  console.log('BRF.asc written');
}
