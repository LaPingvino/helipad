// Japanese tenji (6-dot braille) from kana or romaji. Our own code,
// implementing the standard kana->tenji system (Braille Authority of
// Japan): vowels on dots 1-2-4, consonant series add dots 3/5/6,
// dakuten/handakuten/yoon/goyoon are prefix cells. No kanji cells
// (no kantenji): kanji in the input are flagged, never guessed.
//
// convertTenji(text, opts) -> { braille, warnings: [{char, index, kind}] }
// opts: { longVowels: true }  // ou/oo -> choon, uu -> choon (tenji
//                              // orthography); false = literal kana

const B = (dots) => String.fromCodePoint(0x2800 +
  [...dots].reduce((a, d) => a | (1 << (Number(d) - 1)), 0));

// Base kana (hiragana). Katakana are folded to hiragana first.
export const KANA = {
  'あ': '1', 'い': '12', 'う': '14', 'え': '124', 'お': '24',
  'か': '16', 'き': '126', 'く': '146', 'け': '1246', 'こ': '246',
  'さ': '156', 'し': '1256', 'す': '1456', 'せ': '12456', 'そ': '2456',
  'た': '135', 'ち': '1235', 'つ': '1345', 'て': '12345', 'と': '2345',
  'な': '13', 'に': '123', 'ぬ': '134', 'ね': '1234', 'の': '234',
  'は': '136', 'ひ': '1236', 'ふ': '1346', 'へ': '12346', 'ほ': '2346',
  'ま': '1356', 'み': '12356', 'む': '13456', 'め': '123456', 'も': '23456',
  'や': '34', 'ゆ': '346', 'よ': '345',
  'ら': '15', 'り': '125', 'る': '145', 'れ': '1245', 'ろ': '245',
  'わ': '3', 'ゐ': '23', 'ゑ': '235', 'を': '35', 'ん': '356',
  'っ': '2', 'ー': '25',
};
export const KANA_ROMAJI = {
  'あ': 'a', 'い': 'i', 'う': 'u', 'え': 'e', 'お': 'o',
  'か': 'ka', 'き': 'ki', 'く': 'ku', 'け': 'ke', 'こ': 'ko',
  'さ': 'sa', 'し': 'shi', 'す': 'su', 'せ': 'se', 'そ': 'so',
  'た': 'ta', 'ち': 'chi', 'つ': 'tsu', 'て': 'te', 'と': 'to',
  'な': 'na', 'に': 'ni', 'ぬ': 'nu', 'ね': 'ne', 'の': 'no',
  'は': 'ha', 'ひ': 'hi', 'ふ': 'fu', 'へ': 'he', 'ほ': 'ho',
  'ま': 'ma', 'み': 'mi', 'む': 'mu', 'め': 'me', 'も': 'mo',
  'や': 'ya', 'ゆ': 'yu', 'よ': 'yo',
  'ら': 'ra', 'り': 'ri', 'る': 'ru', 'れ': 're', 'ろ': 'ro',
  'わ': 'wa', 'ゐ': 'wi', 'ゑ': 'we', 'を': 'wo', 'ん': 'n',
  'っ': 'sokuon', 'ー': 'choon',
};

// Prefix cells
export const PREFIX = {
  dakuten: B('5'),            // ⠐
  handakuten: B('6'),         // ⠠
  yoon: B('4'),               // ⠈
  yoonDakuten: B('45'),       // ⠘
  yoonHandakuten: B('46'),    // ⠨
  yoonDakutenHandakuten: B('456'), // ⠸
  goyoon: B('26'),            // ⠢
  goyoonDakuten: B('256'),    // ⠲
};

// Voiced / p kana -> [prefix, base kana]
const DERIVED = {};
for (const [from, to] of [['が', 'か'], ['ぎ', 'き'], ['ぐ', 'く'], ['げ', 'け'], ['ご', 'こ'],
  ['ざ', 'さ'], ['じ', 'し'], ['ず', 'す'], ['ぜ', 'せ'], ['ぞ', 'そ'],
  ['だ', 'た'], ['ぢ', 'ち'], ['づ', 'つ'], ['で', 'て'], ['ど', 'と'],
  ['ば', 'は'], ['び', 'ひ'], ['ぶ', 'ふ'], ['べ', 'へ'], ['ぼ', 'ほ'],
  ['ゔ', 'う']]) DERIVED[from] = [PREFIX.dakuten, to];
for (const [from, to] of [['ぱ', 'は'], ['ぴ', 'ひ'], ['ぷ', 'ふ'], ['ぺ', 'へ'], ['ぽ', 'ほ']])
  DERIVED[from] = [PREFIX.handakuten, to];

// Yoon: i-row kana + small ya/yu/yo/ye -> prefix + a/u/o/e-row of same series
const SERIES = {
  'き': ['か', 'く', 'こ', 'け'], 'し': ['さ', 'す', 'そ', 'せ'],
  'ち': ['た', 'つ', 'と', 'て'], 'に': ['な', 'ぬ', 'の', 'ね'],
  'ひ': ['は', 'ふ', 'ほ', 'へ'], 'み': ['ま', 'む', 'も', 'め'],
  'り': ['ら', 'る', 'ろ', 'れ'],
  'ぎ': ['か', 'く', 'こ', 'け'], 'じ': ['さ', 'す', 'そ', 'せ'],
  'ぢ': ['た', 'つ', 'と', 'て'], 'び': ['は', 'ふ', 'ほ', 'へ'],
  'ぴ': ['は', 'ふ', 'ほ', 'へ'],
};
const SMALL_Y = { 'ゃ': 0, 'ゅ': 1, 'ょ': 2, 'ぇ': 3 };
const YOON_PREFIX = (kana) =>
  'ぎじぢび'.includes(kana) ? PREFIX.yoonDakuten
    : kana === 'ぴ' ? PREFIX.yoonHandakuten : PREFIX.yoon;

// Foreign-sound combinations with small vowels, as written in kana.
// [prefix, base kana]
const FOREIGN = {
  'ふぁ': [PREFIX.goyoon, 'は'], 'ふぃ': [PREFIX.goyoon, 'ひ'],
  'ふぇ': [PREFIX.goyoon, 'へ'], 'ふぉ': [PREFIX.goyoon, 'ほ'],
  'ゔぁ': [PREFIX.goyoonDakuten, 'は'], 'ゔぃ': [PREFIX.goyoonDakuten, 'ひ'],
  'ゔぇ': [PREFIX.goyoonDakuten, 'へ'], 'ゔぉ': [PREFIX.goyoonDakuten, 'ほ'],
  'うぃ': [PREFIX.goyoon, 'い'], 'うぇ': [PREFIX.goyoon, 'え'],
  'うぉ': [PREFIX.goyoon, 'お'],
  'くぁ': [PREFIX.goyoon, 'か'], 'くぃ': [PREFIX.goyoon, 'き'],
  'くぇ': [PREFIX.goyoon, 'け'], 'くぉ': [PREFIX.goyoon, 'こ'],
  'ぐぁ': [PREFIX.goyoonDakuten, 'か'], 'ぐぃ': [PREFIX.goyoonDakuten, 'き'],
  'ぐぇ': [PREFIX.goyoonDakuten, 'け'], 'ぐぉ': [PREFIX.goyoonDakuten, 'こ'],
  'つぁ': [PREFIX.goyoon, 'た'], 'つぃ': [PREFIX.goyoon, 'ち'],
  'つぇ': [PREFIX.goyoon, 'て'], 'つぉ': [PREFIX.goyoon, 'と'],
  'てぃ': [PREFIX.yoon, 'ち'], 'でぃ': [PREFIX.yoonDakuten, 'ち'],
  'とぅ': [PREFIX.goyoon, 'つ'], 'どぅ': [PREFIX.goyoonDakuten, 'つ'],
  'てゅ': [PREFIX.yoonHandakuten, 'つ'], 'でゅ': [PREFIX.yoonDakutenHandakuten, 'つ'],
  'ふゅ': [PREFIX.yoonHandakuten, 'ゆ'], 'ゔゅ': [PREFIX.yoonDakutenHandakuten, 'ゆ'],
  'しぇ': [PREFIX.yoon, 'せ'], 'ちぇ': [PREFIX.yoon, 'て'],
  'じぇ': [PREFIX.yoonDakuten, 'せ'],
};

const PUNCT = {
  '。': B('256'), '、': B('56'), '？': B('26'), '?': B('26'),
  '！': B('235'), '!': B('235'), '「': B('36'), '」': B('36'),
  '『': B('36'), '』': B('36'), '（': B('12356'), '）': B('12356'),
  '(': B('12356'), ')': B('12356'), '・': '⠀', '…': B('2') + B('2') + B('2'),
  '—': B('25') + B('25'), '〜': B('36'), '：': B('25'), ':': B('25'),
  '；': B('23'), ';': B('23'), '．': B('256'), '，': B('56'),
};
const DIGITS = { '1': '1', '2': '12', '3': '14', '4': '124', '5': '24',
  '6': '15', '7': '125', '8': '145', '9': '1245', '0': '245' };
const LATIN = { a: '1', b: '12', c: '14', d: '145', e: '15', f: '124',
  g: '1245', h: '125', i: '24', j: '245', k: '13', l: '123', m: '134',
  n: '1345', o: '135', p: '1234', q: '12345', r: '1235', s: '234',
  t: '2345', u: '136', v: '1236', w: '2456', x: '1346', y: '13456', z: '1356' };

function foldKatakana(s) {
  return s.replace(/[ァ-ヶ]/g, (c) =>
    c === 'ヶ' ? 'け' : c === 'ヵ' ? 'か'
      : String.fromCodePoint(c.codePointAt(0) - 0x60));
}

const isKanji = (c) => /[\u4e00-\u9fff\u3400-\u4dbf々]/.test(c);

export function convertKana(input, { longVowels = true } = {}) {
  const warnings = [];
  const s = foldKatakana(input.normalize('NFC'));
  const chars = [...s];
  let out = '';
  let prevKana = ''; // last base kana emitted, for long-vowel rule
  let i = 0;
  while (i < chars.length) {
    const c = chars[i];
    const pair = c + (chars[i + 1] || '');
    if (FOREIGN[pair]) {
      const [pre, base] = FOREIGN[pair];
      out += pre + B(KANA[base]); prevKana = base; i += 2; continue;
    }
    if (SERIES[c] && SMALL_Y[chars[i + 1]] !== undefined) {
      const base = SERIES[c][SMALL_Y[chars[i + 1]]];
      out += YOON_PREFIX(c) + B(KANA[base]); prevKana = base; i += 2; continue;
    }
    // Long-vowel orthography: ou/oo -> choon, uu -> choon.
    if (longVowels && ((c === 'う' && 'おこそとのほもよろを'.includes(prevKana)) ||
        (c === 'お' && prevKana === 'お') ||
        (c === 'う' && 'うくすつぬふむる'.includes(prevKana)))) {
      out += B(KANA['ー']); prevKana = 'ー'; i++; continue;
    }
    if (KANA[c]) { out += B(KANA[c]); prevKana = c; i++; continue; }
    if (DERIVED[c]) {
      const [pre, base] = DERIVED[c];
      out += pre + B(KANA[base]); prevKana = base; i++; continue;
    }
    if (c === '\n') { out += '\n'; prevKana = ''; i++; continue; }
    if (c === ' ' || c === '　' || c === '\t') { out += '⠀'; prevKana = ''; i++; continue; }
    if (PUNCT[c]) { out += PUNCT[c]; prevKana = ''; i++; continue; }
    if (/[0-9０-９]/.test(c)) {
      // consume a number run
      let num = '';
      while (i < chars.length && /[0-9０-９.,]/.test(chars[i])) {
        const d = chars[i].normalize('NFKC');
        if (DIGITS[d]) num += B(DIGITS[d]);
        else if (d === '.') num += B('256');
        else if (d === ',') num += B('56');
        i++;
      }
      out += B('3456') + num; prevKana = ''; continue;
    }
    if (/[A-Za-z]/.test(c)) {
      let word = '';
      while (i < chars.length && /[A-Za-z]/.test(chars[i])) {
        const ch = chars[i];
        if (ch >= 'A' && ch <= 'Z') word += B('6');
        word += B(LATIN[ch.toLowerCase()]); i++;
      }
      out += B('56') + word; prevKana = ''; continue;
    }
    if (isKanji(c)) {
      warnings.push({ char: c, index: i, kind: 'kanji' });
      out += '⠿'; prevKana = ''; i++; continue;
    }
    warnings.push({ char: c, index: i, kind: 'unknown' });
    out += '⠿'; prevKana = ''; i++;
  }
  return { braille: out, warnings };
}

// --- Romaji (Hepburn) -> kana, then the same tenji conversion. ---
const ROMAJI = [
  ['kya', 'きゃ'], ['kyu', 'きゅ'], ['kyo', 'きょ'], ['gya', 'ぎゃ'], ['gyu', 'ぎゅ'], ['gyo', 'ぎょ'],
  ['sha', 'しゃ'], ['shu', 'しゅ'], ['sho', 'しょ'], ['she', 'しぇ'],
  ['cha', 'ちゃ'], ['chu', 'ちゅ'], ['cho', 'ちょ'], ['che', 'ちぇ'],
  ['ja', 'じゃ'], ['ju', 'じゅ'], ['jo', 'じょ'], ['je', 'じぇ'],
  ['nya', 'にゃ'], ['nyu', 'にゅ'], ['nyo', 'にょ'],
  ['hya', 'ひゃ'], ['hyu', 'ひゅ'], ['hyo', 'ひょ'],
  ['mya', 'みゃ'], ['myu', 'みゅ'], ['myo', 'みょ'],
  ['rya', 'りゃ'], ['ryu', 'りゅ'], ['ryo', 'りょ'],
  ['bya', 'びゃ'], ['byu', 'びゅ'], ['byo', 'びょ'],
  ['pya', 'ぴゃ'], ['pyu', 'ぴゅ'], ['pyo', 'ぴょ'],
  ['fa', 'ふぁ'], ['fi', 'ふぃ'], ['fe', 'ふぇ'], ['fo', 'ふぉ'],
  ['va', 'ゔぁ'], ['vi', 'ゔぃ'], ['vu', 'ゔ'], ['ve', 'ゔぇ'], ['vo', 'ゔぉ'],
  ['wi', 'うぃ'], ['we', 'うぇ'], ['wo', 'を'],
  ['tsu', 'つ'], ['chi', 'ち'], ['shi', 'し'],
  ['ka', 'か'], ['ki', 'き'], ['ku', 'く'], ['ke', 'け'], ['ko', 'こ'],
  ['sa', 'さ'], ['su', 'す'], ['se', 'せ'], ['so', 'そ'], ['si', 'し'],
  ['ta', 'た'], ['te', 'て'], ['to', 'と'], ['ti', 'てぃ'], ['tu', 'とぅ'],
  ['na', 'な'], ['ni', 'に'], ['nu', 'ぬ'], ['ne', 'ね'], ['no', 'の'],
  ['ha', 'は'], ['hi', 'ひ'], ['fu', 'ふ'], ['he', 'へ'], ['ho', 'ほ'], ['hu', 'ふ'],
  ['ma', 'ま'], ['mi', 'み'], ['mu', 'む'], ['me', 'め'], ['mo', 'も'],
  ['ya', 'や'], ['yu', 'ゆ'], ['yo', 'よ'],
  ['ra', 'ら'], ['ri', 'り'], ['ru', 'る'], ['re', 'れ'], ['ro', 'ろ'],
  ['wa', 'わ'],
  ['ga', 'が'], ['gi', 'ぎ'], ['gu', 'ぐ'], ['ge', 'げ'], ['go', 'ご'],
  ['za', 'ざ'], ['ji', 'じ'], ['zu', 'ず'], ['ze', 'ぜ'], ['zo', 'ぞ'], ['zi', 'じ'],
  ['da', 'だ'], ['de', 'で'], ['do', 'ど'], ['di', 'でぃ'], ['du', 'どぅ'],
  ['ba', 'ば'], ['bi', 'び'], ['bu', 'ぶ'], ['be', 'べ'], ['bo', 'ぼ'],
  ['pa', 'ぱ'], ['pi', 'ぴ'], ['pu', 'ぷ'], ['pe', 'ぺ'], ['po', 'ぽ'],
  ['a', 'あ'], ['i', 'い'], ['u', 'う'], ['e', 'え'], ['o', 'お'],
];
export function romajiToKana(input) {
  let s = input.toLowerCase()
    .replace(/ā/g, 'aa').replace(/ī/g, 'ii').replace(/ū/g, 'uu')
    .replace(/ē/g, 'ee').replace(/ō/g, 'ou').replace(/ô/g, 'ou')
    .replace(/â/g, 'aa').replace(/î/g, 'ii').replace(/û/g, 'uu').replace(/ê/g, 'ee');
  let out = '';
  let i = 0;
  while (i < s.length) {
    const rest = s.slice(i);
    // sokuon: doubled consonant (not n) or tch
    if (/^([bcdfghjklmpqrstvwxz])\1/.test(rest) || rest.startsWith('tch')) {
      out += 'っ'; i += rest.startsWith('tch') ? 1 : 1; continue;
    }
    if (rest.startsWith("n'") || rest.startsWith('n’')) { out += 'ん'; i += 2; continue; }
    if (rest[0] === 'n' && !/[aiueoy]/.test(rest[1] || ' ')) { out += 'ん'; i++; continue; }
    if (rest[0] === 'm' && /[bmp]/.test(rest[1] || '')) { out += 'ん'; i++; continue; }
    const hit = ROMAJI.find(([r]) => rest.startsWith(r));
    if (hit) { out += hit[1]; i += hit[0].length; continue; }
    out += rest[0]; i++;
  }
  return out;
}

export function convertTenji(text, opts = {}) {
  const hasKana = /[ぁ-んァ-ヶｦ-ﾟ\u4e00-\u9fff]/.test(text);
  const kana = hasKana ? text : romajiToKana(text);
  return convertKana(kana, opts);
}
