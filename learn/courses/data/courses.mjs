// Course data for braille-first language introductions (helipad pilot).
// Original phrases only. Braille is NEVER stored here: build.mjs derives
// it from helipad's tables/tenji converter, check.mjs re-derives and
// compares. `brailleInput` is only used where braille orthography
// differs from print (Japanese particles は/へ written as pronounced).
//
// Phrase: { print, brailleInput?, translit?, en, noteEn? }
// Lesson: { id, titleEn, introEn, newCells?, phrases,
//           exercise? { promptEn, answerPrint, answerEn } }

export const COURSES = [
  {
    id: 'ja', lang: 'ja', engine: 'tenji',
    titleEn: 'Japanese in tenji',
    blurbEn: 'Learn Japanese through braille: kana only, no kanji. Tenji writes the sound, so you read exactly what you say. The particles は and へ are written in tenji as pronounced: wa and e. Words are spaced, as in real tenji texts.',
    references: [
      { name: 'NHK WORLD-JAPAN — Easy Japanese (48 lessons, free audio + text downloads)', url: 'https://nihongo-e-na.com/eng/site/id954.html', noteEn: 'Free; audio and PDF per lesson. Video-driven, so lean on the audio and texts.' },
      { name: 'Tatoeba — example sentences (CC BY 2.0 FR, part CC0)', url: 'https://tatoeba.org/en/downloads', noteEn: 'Sentences with translations; paste them into helipad and convert to tenji.' },
      { name: 'Japanese braille — overview of the tenji system (Wikipedia, CC BY-SA)', url: 'https://en.wikipedia.org/wiki/Japanese_braille', noteEn: 'Charts and orthography rules (particles, long vowels, spacing).' },
    ],
    lessons: [
      {
        id: 'ja-1', titleEn: 'Lesson 1 — Greetings',
        introEn: 'Vowels live top-left in the cell: a dots 1, i 1-2, u 1-4, e 1-2-4, o 2-4. Consonants add dots 3, 5 and/or 6. Note こんにちは: printed with は, in tenji with わ, because that is how it sounds.',
        phrases: [
          { print: 'こんにちは', brailleInput: 'こんにちわ', translit: 'konnichiwa', en: 'Hello / good day' },
          { print: 'おはよう ございます', translit: 'ohayō gozaimasu', en: 'Good morning (polite)', noteEn: 'Long ō takes the chōon sign (dots 2-5) in tenji, not an extra う.' },
          { print: 'こんばんは', brailleInput: 'こんばんわ', translit: 'konbanwa', en: 'Good evening' },
          { print: 'さようなら', translit: 'sayōnara', en: 'Goodbye' },
          { print: 'ありがとう ございます', translit: 'arigatō gozaimasu', en: 'Thank you very much', noteEn: 'が is か with a dakuten prefix cell (dot 5) before it: voicing is an extra cell, not a new letter.' },
          { print: 'すみません', translit: 'sumimasen', en: 'Excuse me / sorry' },
          { print: 'はい', translit: 'hai', en: 'Yes' },
          { print: 'いいえ', translit: 'iie', en: 'No' },
        ],
        exercise: { promptEn: 'Read in braille and say what it means:', answerPrint: 'ありがとう', answerBrailleInput: 'ありがとう', answerEn: 'arigatō — thank you' },
      },
      {
        id: 'ja-2', titleEn: 'Lesson 2 — Introducing yourself',
        introEn: 'わたし は … です: "I am …". The particle は sounds wa and is written わ in tenji. Fill in your own name in romaji or kana.',
        phrases: [
          { print: 'わたし は アンナ です', brailleInput: 'わたし わ アンナ です', translit: 'watashi wa Anna desu', en: 'I am Anna', noteEn: 'Foreign names in katakana; in tenji it makes no difference, same cells.' },
          { print: 'おんがくか です', translit: 'ongakuka desu', en: 'I am a musician' },
          { print: 'にほん が すき です', translit: 'nihon ga suki desu', en: 'I like Japan' },
          { print: 'にほんご を べんきょう しています', brailleInput: 'にほんご を べんきょう しています', translit: 'nihongo o benkyō shite imasu', en: 'I am studying Japanese', noteEn: 'を sounds o but stays を (dots 3-5) in tenji: the one exception.' },
          { print: 'よろしく おねがいします', translit: 'yoroshiku onegaishimasu', en: 'Pleased to meet you / please treat me well' },
          { print: 'おなまえ は なん です か', brailleInput: 'おなまえ わ なん です か', translit: 'onamae wa nan desu ka', en: 'What is your name?' },
        ],
        exercise: { promptEn: 'Read and translate:', answerPrint: 'おんがくか です', answerEn: 'ongakuka desu — I am a musician' },
      },
      {
        id: 'ja-3', titleEn: 'Lesson 3 — Counting 1 to 10',
        introEn: 'Digits in tenji: number sign (dots 3-4-5-6) then a=1, b=2 … as internationally. But counting words are words; note 4, 7 and 9 with two readings.',
        phrases: [
          { print: 'いち', translit: 'ichi', en: 'one (1)' },
          { print: 'に', translit: 'ni', en: 'two (2)' },
          { print: 'さん', translit: 'san', en: 'three (3)' },
          { print: 'よん', translit: 'yon', en: 'four (4), also shi' },
          { print: 'ご', translit: 'go', en: 'five (5)' },
          { print: 'ろく', translit: 'roku', en: 'six (6)' },
          { print: 'なな', translit: 'nana', en: 'seven (7), also shichi' },
          { print: 'はち', translit: 'hachi', en: 'eight (8)' },
          { print: 'きゅう', translit: 'kyū', en: 'nine (9), also ku', noteEn: 'きゅ is き with a yōon prefix (dot 4): one sound, two cells.' },
          { print: 'じゅう', translit: 'jū', en: 'ten (10)' },
        ],
        exercise: { promptEn: 'Which number do you read?', answerPrint: 'さん', answerEn: 'san — three' },
      },
      {
        id: 'ja-4', titleEn: 'Lesson 4 — Music words and a little dialogue',
        introEn: 'Words for the lesson and the stage. ゆっくり and もういちど are gold in any music lesson.',
        phrases: [
          { print: 'おんがく', translit: 'ongaku', en: 'music' },
          { print: 'うた', translit: 'uta', en: 'song / singing' },
          { print: 'ピアノ', translit: 'piano', en: 'piano' },
          { print: 'ギター', translit: 'gitā', en: 'guitar' },
          { print: 'れんしゅう', translit: 'renshū', en: 'practice / rehearsal' },
          { print: 'ゆっくり おねがいします', translit: 'yukkuri onegaishimasu', en: 'Slowly, please', noteEn: 'The small っ doubles the next consonant: yu-kkuri.' },
          { print: 'もう いちど おねがいします', translit: 'mō ichido onegaishimasu', en: 'Once more, please' },
          { print: 'きいて ください', translit: 'kiite kudasai', en: 'Please listen' },
          { print: 'いっしょに うたいましょう', translit: 'issho ni utaimashō', en: 'Let us sing together' },
        ],
        dialogue: [
          { speaker: 'A', print: 'こんにちは。おんがくか です か。', brailleInput: 'こんにちわ。おんがくか です か。', translit: 'Konnichiwa. Ongakuka desu ka.', en: 'Hello. Are you a musician?' },
          { speaker: 'B', print: 'はい、ピアノ を ひきます。', translit: 'Hai, piano o hikimasu.', en: 'Yes, I play the piano.' },
          { speaker: 'A', print: 'ゆっくり ひいて ください。', translit: 'Yukkuri hiite kudasai.', en: 'Please play slowly.' },
          { speaker: 'B', print: 'はい、もう いちど ひきます。', translit: 'Hai, mō ichido hikimasu.', en: 'All right, I will play it once more.' },
        ],
        exercise: { promptEn: 'Read and translate:', answerPrint: 'うた', answerEn: 'uta — song' },
      },
    ],
  },
  {
    id: 'cs', lang: 'cs', engine: 'liblouis', table: 'cs.tbl',
    titleEn: 'Czech in braille',
    blurbEn: 'Czech braille is grade 1: one cell per letter, including every háček and čárka. Nothing is lost — č, ř, š, ž, ď, ť, ň, á, é, í, ó, ú, ý, ě and ů each have their own cell. Stress always on the first syllable.',
    references: [
      { name: 'Mluvte česky / Czech Online (Masaryk University, free, 114 lessons A1–A2+)', url: 'https://www.czechonline.org/en/', noteEn: 'Free course with audio and downloads; interactive exercises are visual — texts and audio work with a screen reader.' },
      { name: 'Tatoeba — example sentences (CC BY 2.0 FR, part CC0)', url: 'https://tatoeba.org/en/downloads', noteEn: 'Czech sentences with translations; paste into helipad for braille with all háčky.' },
    ],
    lessons: [
      {
        id: 'cs-1', titleEn: 'Lesson 1 — Greetings and the háčky',
        introEn: 'Pronunciation: č = ch in church, š = sh, ž = zh (as in measure), c = ts, j = y, ch = throaty h (German ch in Bach), ř = r and zh at once (the famous one; no English equivalent), ď/ť/ň soft, like dy/ty/ny run together. Slavic Cyrillic equivalents: č = ч, š = ш, ž = ж, c = ц, j = й, ch = х. A čárka (á) lengthens a vowel, a háček (č) makes a new consonant, ě sounds ye, ů long oo.',
        phrases: [
          { print: 'Dobrý den', translit: 'dobree den', en: 'Good day', noteEn: 'ý is long ee; capitals take the capital sign (dot 6) before them.' },
          { print: 'Dobré ráno', translit: 'dobreh rah-no', en: 'Good morning' },
          { print: 'Dobrý večer', translit: 'dobree vecher', en: 'Good evening' },
          { print: 'Ahoj', translit: 'ahoy', en: 'Hi (informal)' },
          { print: 'Na shledanou', translit: 'na-skhle-da-noh', en: 'Goodbye' },
          { print: 'Děkuji', translit: 'dye-koo-yi', en: 'Thank you', noteEn: 'ě after d sounds ye: soft ďe-, written dě.' },
          { print: 'Prosím', translit: 'pro-seem', en: 'Please / you are welcome' },
          { print: 'Ano', translit: 'ano', en: 'Yes' },
          { print: 'Ne', translit: 'ne', en: 'No' },
        ],
        exercise: { promptEn: 'Read in braille and say what it means:', answerPrint: 'Děkuji', answerEn: 'děkuji — thank you' },
      },
      {
        id: 'cs-2', titleEn: 'Lesson 2 — Introducing yourself',
        introEn: 'Jmenuji se … = my name is …; jsem = I am. Note ř in přátelé and long ů in domů.',
        phrases: [
          { print: 'Jmenuji se Anna', translit: 'y-meh-noo-yi se Anna', en: 'My name is Anna' },
          { print: 'Jsem hudebnice', translit: 'ysem hoo-deb-nyee-tse', en: 'I am a musician (female)' },
          { print: 'Mluvím anglicky', translit: 'mlooveem anglitski', en: 'I speak English' },
          { print: 'Učím se česky', translit: 'oo-cheem se cheski', en: 'I am learning Czech', noteEn: 'č at the start of česky: dots 1-4-6.' },
          { print: 'Těší mě', translit: 'tye-shee mnye', en: 'Pleased to meet you' },
          { print: 'Jak se jmenujete?', translit: 'yak se y-meh-noo-ye-te', en: 'What is your name?' },
          { print: 'Mluvíte anglicky?', translit: 'mloo-vee-te anglitski', en: 'Do you speak English?' },
        ],
        exercise: { promptEn: 'Read and translate:', answerPrint: 'Učím se česky', answerEn: 'učím se česky — I am learning Czech' },
      },
      {
        id: 'cs-3', titleEn: 'Lesson 3 — Counting 1 to 10',
        introEn: 'Digits: number sign (dots 3-4-5-6) plus a=1 … j=0. Counting words are ordinary words, with háčky in tři, čtyři and pět.',
        phrases: [
          { print: 'jedna', translit: 'jedna', en: 'one (1)' },
          { print: 'dva', translit: 'dva', en: 'two (2)' },
          { print: 'tři', translit: 'tr-zhi', en: 'three (3)', noteEn: 'ř at its finest: dots 2-4-5-6.' },
          { print: 'čtyři', translit: 'chtir-zhi', en: 'four (4)' },
          { print: 'pět', translit: 'pyet', en: 'five (5)' },
          { print: 'šest', translit: 'shest', en: 'six (6)' },
          { print: 'sedm', translit: 'sedm', en: 'seven (7)' },
          { print: 'osm', translit: 'osm', en: 'eight (8)' },
          { print: 'devět', translit: 'devyet', en: 'nine (9)' },
          { print: 'deset', translit: 'deset', en: 'ten (10)' },
        ],
        exercise: { promptEn: 'Which number do you read?', answerPrint: 'tři', answerEn: 'tři — three' },
      },
      {
        id: 'cs-4', titleEn: 'Lesson 4 — Music words and a little dialogue',
        introEn: 'Hudba is music, píseň is song. Pomalu, prosím and ještě jednou save every lesson.',
        phrases: [
          { print: 'hudba', translit: 'hoodba', en: 'music' },
          { print: 'píseň', translit: 'pee-seny', en: 'song', noteEn: 'ň at the end: soft, dots 1-2-4-6.' },
          { print: 'klavír', translit: 'kla-veer', en: 'piano' },
          { print: 'kytara', translit: 'ki-ta-ra', en: 'guitar' },
          { print: 'cvičím', translit: 'tsvi-cheem', en: 'I practise' },
          { print: 'Pomalu, prosím', translit: 'pomalu pro-seem', en: 'Slowly, please' },
          { print: 'Ještě jednou, prosím', translit: 'yeshtye yed-noh pro-seem', en: 'Once more, please' },
          { print: 'Poslouchejte, prosím', translit: 'pos-loo-khey-te pro-seem', en: 'Please listen' },
          { print: 'Zpívejme spolu', translit: 'zpee-vey-me spolu', en: 'Let us sing together' },
        ],
        dialogue: [
          { speaker: 'A', print: 'Dobrý den. Jste hudebnice?', translit: 'Dobree den. Yste hoo-deb-nyee-tse?', en: 'Good day. Are you a musician?' },
          { speaker: 'B', print: 'Ano, hraji na klavír.', translit: 'Ano, hra-yi na kla-veer.', en: 'Yes, I play the piano.' },
          { speaker: 'A', print: 'Hrajte pomalu, prosím.', translit: 'Hray-te pomalu, pro-seem.', en: 'Play slowly, please.' },
          { speaker: 'B', print: 'Dobře, ještě jednou.', translit: 'Dobrzhe, yeshtye yed-noh.', en: 'All right, once more.' },
        ],
        exercise: { promptEn: 'Read and translate:', answerPrint: 'píseň', answerEn: 'píseň — song' },
      },
    ],
  },
  {
    id: 'eo', lang: 'eo', engine: 'liblouis', table: 'eo.tbl',
    titleEn: 'Esperanto in braille (sketch)',
    blurbEn: 'Esperanto braille is uncontracted and phonetic: ĉ, ĝ, ĥ, ĵ, ŝ and ŭ have their own cells. One lesson as a sketch; same template, so extending is cheap.',
    references: [
      { name: 'Esperanto Nederland — learning online (overview incl. lernu.net)', url: 'https://esperanto-nederland.nl/index.php/online-esperanto-leren/', noteEn: 'Overview of free courses (Dutch page); lernu.net itself has interfaces in many languages.' },
      { name: 'Tatoeba — example sentences (CC BY 2.0 FR, part CC0)', url: 'https://tatoeba.org/en/downloads', noteEn: 'Esperanto is one of the largest languages on Tatoeba.' },
    ],
    lessons: [
      {
        id: 'eo-1', audioIntro: { file: 'audio/eo-intro.mp3', textEo: 'Esperanta brajlo estas fonetika. Ĉiu litero havas propran ĉelon. La akcentitaj literoj ĉ, ĝ, ĥ, ĵ, ŝ kaj ŭ ankaŭ havas proprajn ĉelojn. Aŭskultu la frazojn, kaj legu ilin en brajlo.', textEn: 'Esperanto braille is phonetic. Every letter has its own cell. The accented letters ĉ, ĝ, ĥ, ĵ, ŝ and ŭ also have their own cells. Listen to the phrases, and read them in braille.' }, titleEn: 'Lesson 1 — Saluton!',
        introEn: 'Pronunciation: ĉ = ch, ĝ = j, ĥ = throaty h, ĵ = zh, ŝ = sh, ŭ = w after a vowel, j = y, c = ts. Stress on the penultimate syllable.',
        phrases: [
          { print: 'Saluton!', audio: 'audio/eo-01.mp3', translit: 'sa-loo-ton', en: 'Hello!' },
          { print: 'Kiel vi fartas?', audio: 'audio/eo-02.mp3', translit: 'kee-el vee fartas', en: 'How are you?' },
          { print: 'Mi fartas bone, dankon', audio: 'audio/eo-03.mp3', translit: 'mee fartas bone dankon', en: 'Well, thank you' },
          { print: 'Mi nomiĝas Anna', audio: 'audio/eo-04.mp3', translit: 'mee no-mee-jas Anna', en: 'My name is Anna', noteEn: 'ĝ: dots 1-2-4-5-6.' },
          { print: 'Mi estas muzikistino', audio: 'audio/eo-05.mp3', translit: 'mee estas moo-zee-kee-stee-no', en: 'I am a musician' },
          { print: 'Bonvolu', audio: 'audio/eo-06.mp3', translit: 'bon-vo-loo', en: 'Please' },
          { print: 'Dankon', audio: 'audio/eo-07.mp3', translit: 'dankon', en: 'Thank you' },
          { print: 'Muziko', audio: 'audio/eo-08.mp3', translit: 'moo-zee-ko', en: 'Music' },
          { print: 'Kanto', audio: 'audio/eo-09.mp3', translit: 'kanto', en: 'Song' },
          { print: 'Malrapide, bonvolu', audio: 'audio/eo-10.mp3', translit: 'mal-ra-pee-e-de bon-vo-loo', en: 'Slowly, please' },
          { print: 'Denove, bonvolu', audio: 'audio/eo-11.mp3', translit: 'de-no-ve bon-vo-loo', en: 'Once more, please' },
          { print: 'Ni kantu kune', audio: 'audio/eo-12.mp3', translit: 'nee kan-too koo-ne', en: 'Let us sing together' },
        ],
        exercise: { promptEn: 'Read and translate:', answerPrint: 'Kanto', answerEn: 'kanto — song' },
      },
    ],
  },
];

// Optional far-end invitation: kantenji (8-dot kanji braille).
// Examples generated/verified against liblouis ja-kantenji.utb.
export const KANTENJI = {
  table: 'ja-kantenji.utb',
  examples: [
    { print: '木', reading: 'ki', en: 'tree', noteEn: 'The kana cell for ki with both upper dots: this is a whole character.' },
    { print: '林', reading: 'hayashi', en: 'grove', noteEn: 'The element 木 twice: first cell with only the left upper dot (first part), second with only the right (final part).' },
    { print: '森', reading: 'mori', en: 'forest', noteEn: 'The 木 element plus a digit sign for "three times": three trees.' },
    { print: '目', reading: 'me', en: 'eye' },
    { print: '相', reading: 'ai / sō', en: 'mutual; aspect', noteEn: '木 + 目 as parts of one character.' },
    { print: '日', reading: 'hi / nichi', en: 'sun; day' },
    { print: '月', reading: 'tsuki / getsu', en: 'moon; month' },
    { print: '山', reading: 'yama', en: 'mountain' },
    { print: '川', reading: 'kawa', en: 'river' },
    { print: '人', reading: 'hito / jin', en: 'person' },
    { print: '学', reading: 'gaku', en: 'learning; study' },
    { print: '語', reading: 'go', en: 'language; word' },
    { print: '日本語', reading: 'nihongo', en: 'Japanese (language)' },
    { print: '音楽', reading: 'ongaku', en: 'music' },
    { print: '歌', reading: 'uta', en: 'song' },
    { print: '心', reading: 'kokoro', en: 'heart' },
    { print: '漢字', reading: 'kanji', en: 'kanji themselves' },
  ],
  references: [
    { name: 'Braille kanji (Wikipedia, CC BY-SA) — system, principles, element chart', url: 'https://en.wikipedia.org/wiki/Braille_kanji', noteEn: 'English overview with all elements and examples.' },
    { name: 'Japanese braille (Wikipedia, CC BY-SA) — tenji as the base', url: 'https://en.wikipedia.org/wiki/Japanese_braille', noteEn: 'The lower six dots are plain tenji.' },
  ],
};
