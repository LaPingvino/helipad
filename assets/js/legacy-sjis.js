// Legacy Japanese mode: halfwidth katakana in Shift_JIS
// (JIS X 0201 single-byte), compatible with Joop's original
// kakasi-based setup for a friend's braille reader ("the helicopter"):
//   kakasi -Jk -Hk -Kk -iutf8 -osjis
// Dakuten/handakuten and small kana are separate bytes after the
// base kana, exactly as kakasi emits them. A custom device table
// (see tenjiAscTable) maps each byte to tenji cells. Note the
// reading order in this legacy stream is base-then-marker, unlike
// standard tenji where dakuten/yoon prefixes come first; the BRF
// and Unicode outputs use standard tenji order.
//
// Our own code. Kanji are flagged, not guessed (kakasi/kuromoji
// would be needed for readings; see README).

import { KANA, romajiToKana } from './tenji.js';

// Hiragana -> halfwidth katakana (dakuten split into base + ﾞ/ﾟ).
const HALFWIDTH = {
  'あ': 'ｱ', 'い': 'ｲ', 'う': 'ｳ', 'え': 'ｴ', 'お': 'ｵ',
  'か': 'ｶ', 'き': 'ｷ', 'く': 'ｸ', 'け': 'ｹ', 'こ': 'ｺ',
  'さ': 'ｻ', 'し': 'ｼ', 'す': 'ｽ', 'せ': 'ｾ', 'そ': 'ｿ',
  'た': 'ﾀ', 'ち': 'ﾁ', 'つ': 'ﾂ', 'て': 'ﾃ', 'と': 'ﾄ',
  'な': 'ﾅ', 'に': 'ﾆ', 'ぬ': 'ﾇ', 'ね': 'ﾈ', 'の': 'ﾉ',
  'は': 'ﾊ', 'ひ': 'ﾋ', 'ふ': 'ﾌ', 'へ': 'ﾍ', 'ほ': 'ﾎ',
  'ま': 'ﾏ', 'み': 'ﾐ', 'む': 'ﾑ', 'め': 'ﾒ', 'も': 'ﾓ',
  'や': 'ﾔ', 'ゆ': 'ﾕ', 'よ': 'ﾖ',
  'ら': 'ﾗ', 'り': 'ﾘ', 'る': 'ﾙ', 'れ': 'ﾚ', 'ろ': 'ﾛ',
  'わ': 'ﾜ', 'を': 'ｦ', 'ん': 'ﾝ', 'っ': 'ｯ', 'ー': 'ｰ',
  'ぁ': 'ｧ', 'ぃ': 'ｨ', 'ぅ': 'ｩ', 'ぇ': 'ｪ', 'ぉ': 'ｫ',
  'ゃ': 'ｬ', 'ゅ': 'ｭ', 'ょ': 'ｮ', 'ゎ': 'ﾜ',
  'が': 'ｶﾞ', 'ぎ': 'ｷﾞ', 'ぐ': 'ｸﾞ', 'げ': 'ｹﾞ', 'ご': 'ｺﾞ',
  'ざ': 'ｻﾞ', 'じ': 'ｼﾞ', 'ず': 'ｽﾞ', 'ぜ': 'ｾﾞ', 'ぞ': 'ｿﾞ',
  'だ': 'ﾀﾞ', 'ぢ': 'ﾁﾞ', 'づ': 'ﾂﾞ', 'で': 'ﾃﾞ', 'ど': 'ﾄﾞ',
  'ば': 'ﾊﾞ', 'び': 'ﾋﾞ', 'ぶ': 'ﾌﾞ', 'べ': 'ﾍﾞ', 'ぼ': 'ﾎﾞ',
  'ぱ': 'ﾊﾟ', 'ぴ': 'ﾋﾟ', 'ぷ': 'ﾌﾟ', 'ぺ': 'ﾍﾟ', 'ぽ': 'ﾎﾟ',
  'ゔ': 'ｳﾞ',
};
// Halfwidth punctuation (single-byte) vs kakasi's double-byte SJIS.
const PUNCT_HW = { '。': '｡', '、': '､', '・': '･', '「': '｢', '」': '｣' };
const PUNCT_SJIS2 = { '。': [0x81, 0x42], '、': [0x81, 0x41], '・': [0x81, 0x45],
  '（': [0x81, 0x69], '）': [0x81, 0x6a], '「': [0x81, 0x75], '」': [0x81, 0x76] };

function foldKatakana(s) {
  return s.replace(/[ァ-ヶ]/g, (c) =>
    c === 'ヶ' ? 'け' : c === 'ヵ' ? 'か'
      : String.fromCodePoint(c.codePointAt(0) - 0x60));
}

// Halfwidth katakana U+FF61..U+FF9F -> JIS X 0201 byte 0xA1..0xDF.
export function halfwidthToSjisByte(ch) {
  const cp = ch.codePointAt(0);
  if (cp >= 0xff61 && cp <= 0xff9f) return cp - 0xff61 + 0xa1;
  return null;
}

// text (kana or romaji) -> { bytes: Uint8Array, halfwidth, warnings }
// opts.punctuation: 'halfwidth' (default, pure single-byte) or
// 'kakasi' (double-byte SJIS punctuation, as in Joop's samples).
export function encodeLegacySjis(text, { punctuation = 'halfwidth' } = {}) {
  const hasKana = /[ぁ-んァ-ヶｦ-ﾟ\u4e00-\u9fff]/.test(text);
  const kana = foldKatakana((hasKana ? text : romajiToKana(text)).normalize('NFC'));
  const warnings = [];
  const bytes = [];
  let halfwidth = '';
  const pushHw = (hw) => {
    halfwidth += hw;
    for (const ch of hw) bytes.push(halfwidthToSjisByte(ch));
  };
  [...kana].forEach((c, index) => {
    if (halfwidthToSjisByte(c) !== null) { pushHw(c); return; }
    if (HALFWIDTH[c]) { pushHw(HALFWIDTH[c]); return; }
    if (c === '\n') { bytes.push(0x0d, 0x0a); halfwidth += '\n'; return; }
    if (c === ' ' || c === '　' || c === '\t') { bytes.push(0x20); halfwidth += ' '; return; }
    if (PUNCT_HW[c] || PUNCT_SJIS2[c]) {
      if (punctuation === 'kakasi' && PUNCT_SJIS2[c]) {
        bytes.push(...PUNCT_SJIS2[c]); halfwidth += c;
      } else if (PUNCT_HW[c]) pushHw(PUNCT_HW[c]);
      else { bytes.push(c === '（' ? 0x28 : 0x29); halfwidth += c; }
      return;
    }
    if (/[\x21-\x7e]/.test(c)) { bytes.push(c.charCodeAt(0)); halfwidth += c; return; }
    warnings.push({ char: c, index, kind: /[\u4e00-\u9fff]/.test(c) ? 'kanji' : 'unknown' });
    bytes.push(0x3f); halfwidth += '?'; // '?' placeholder, flagged above
  });
  return { bytes: new Uint8Array(bytes), halfwidth, warnings };
}

// Device custom table in the .asc format of Czech-corrected-v2.asc:
// header "Code Letter", then "<dots> <byte>" lines. Dots are the
// 8-dot cell the reader shows for that byte: tenji cells for
// halfwidth katakana bytes, international letters for ASCII with
// dot 7 added for capitals and dot 8 for digits (the device-table
// convention Joop used for Czech; BRF mode needs neither hack).
export function tenjiAscTable() {
  const lines = ['Code Letter'];
  const seen = new Map();
  const add = (dots, code) => { if (!seen.has(code)) seen.set(code, dots); };
  // ASCII letters/digits/punctuation: NABCC cells.
  const nabccDots = {};
  // filled from a small literal table of dot patterns per ASCII char
  const ASCII_DOTS = {
    a: '1', b: '12', c: '14', d: '145', e: '15', f: '124', g: '1245',
    h: '125', i: '24', j: '245', k: '13', l: '123', m: '134', n: '1345',
    o: '135', p: '1234', q: '12345', r: '1235', s: '234', t: '2345',
    u: '136', v: '1236', w: '2456', x: '1346', y: '13456', z: '1356',
    '.': '256', ',': '2', '?': '236', '!': '235', "'": '3', '-': '36',
    '(': '12356', ')': '23456', ':': '25', ';': '23', '/': '34',
  };
  for (const [ch, dots] of Object.entries(ASCII_DOTS)) {
    add(dots, ch);
    if (/[a-z]/.test(ch)) add(dots + '7', ch.toUpperCase());
  }
  const DIGIT_DOTS = { 1: '1', 2: '12', 3: '14', 4: '124', 5: '24',
    6: '15', 7: '125', 8: '145', 9: '1245', 0: '245' };
  for (const [d, dots] of Object.entries(DIGIT_DOTS)) add(dots + '8', d);
  add('', '32'); // space byte, blank cell (as in the Czech table)
  // Halfwidth katakana bytes -> tenji cells.
  const hwToKana = {};
  for (const [kana, hw] of Object.entries(HALFWIDTH)) {
    if ([...hw].length === 1) hwToKana[hw] = kana;
  }
  const MARKER_DOTS = { 'ﾞ': '5', 'ﾟ': '6', 'ｬ': '4', 'ｭ': '4', 'ｮ': '4',
    'ｧ': '26', 'ｨ': '26', 'ｩ': '26', 'ｪ': '26', 'ｫ': '26',
    '｡': '256', '､': '56', '･': '36', '｢': '36', '｣': '36' };
  for (let cp = 0xff61; cp <= 0xff9f; cp++) {
    const hw = String.fromCodePoint(cp);
    const byte = halfwidthToSjisByte(hw);
    const kana = hwToKana[hw];
    const dots = MARKER_DOTS[hw] || (kana && KANA[kana]) || '';
    add(dots, String(byte));
  }
  for (const [code, dots] of seen) lines.push(`${dots} ${code}`);
  return lines.join('\r\n') + '\r\n';
}
