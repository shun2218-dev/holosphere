/**
 * The names and words that `repair-phantom-mates.ts` (#336) looks for in a title or a
 * description. A hit always means "leave this person in", so a wrong hit only costs a
 * repair, while a missing one could cost a real guest. When in doubt, add it.
 *
 * It can never be complete. That is why these words are only one of three checks.
 */

/**
 * Everything each talent is known to be called, besides `name` and `nameJp` in the
 * roster. Nobody without an entry here is ever removed, so a generation must be added
 * before the tool can be used for it.
 */
export const NICKNAMES: Readonly<Record<string, readonly string[]>> = {
  // EN Council / Promise
  'tsukumo-sana': ['sana', 'tsukumo', '佐命', '九十九', 'サナ', 'つくも', 'speaker of space', '🪐'],
  'ceres-fauna': [
    'fauna',
    'ceres',
    'faufau',
    'ファウナ',
    'セレス',
    'kronfau',
    'faumei',
    'kirin',
    '🌿',
  ],
  'ouro-kronii': [
    'kronii',
    'kroni',
    'ouro',
    'クロニー',
    'オーロ',
    'kronmei',
    'kromei',
    'kronfau',
    '⏳',
  ],
  'nanashi-mumei': [
    'mumei',
    'moomei',
    'nanashi',
    'moom',
    'ムメイ',
    '七詩',
    'kronmei',
    'kromei',
    'faumei',
    'owl',
    '🪶',
    '🦉',
  ],
  'hakos-baelz': [
    'bae',
    'baelz',
    'hakos',
    'baerys',
    'hakotaro',
    'ベー',
    'ベールズ',
    'ハコス',
    'ハコ太郎',
    'rat',
    'chaos',
    '🎲',
    '🐀',
  ],
  irys: ['irys', 'baerys', 'アイリス', 'nephilim', '💎'],
  // EN Advent
  'shiori-novella': ['shiori', 'shiorin', 'novella', 'シオリ', 'ノヴェラ'],
  'koseki-bijou': ['bijou', 'biboo', 'koseki', 'ビジュー', '古石', '🗿'],
  'nerissa-ravencroft': ['nerissa', 'rissa', 'ravencroft', 'ネリッサ', '🎼'],
  'fuwawa-abyssgard': ['fuwawa', 'fuwamoco', 'abyssgard', 'フワワ', 'フワモコ', '🩵'],
  'mococo-abyssgard': [
    'mococo',
    'fuwamoco',
    'mogogo',
    'abyssgard',
    'モココ',
    'フワモコ',
    'モコちゃん',
    '🩷',
  ],
  // ID 1st, 2nd and 3rd generation
  'ayunda-risu': ['risu', 'ayunda', 'リス', 'アユンダ', '🐿'],
  'moona-hoshinova': ['moona', 'hoshinova', 'moomoo', 'ムーナ', 'ホシノヴァ', '🔮'],
  'airani-iofifteen': ['iofi', 'airani', 'iopi', 'イオフィ', 'アイラニ', '🎨'],
  'kureiji-ollie': ['ollie', 'kureiji', 'オリー', 'クレイジー', '🧟'],
  'anya-melfissa': ['anya', 'melfissa', 'アーニャ', 'メルフィッサ', '🍂'],
  'pavolia-reine': ['reine', 'pavolia', 'レイネ', 'パヴォリア', '🦚'],
  'vestia-zeta': ['zeta', 'vestia', 'ゼータ', 'ベスティア', '📜'],
  'kaela-kovalskia': ['kaela', 'kovalskia', 'カエラ', 'コヴァルスキア', '🔨'],
  'kobo-kanaeru': ['kobo', 'kanaeru', 'こぼ', 'かなえる', '☔'],
  // ReGLOSS
  'hiodoshi-ao': [
    '火威',
    '青くん',
    '青さん',
    '青ちゃん',
    'あおくん',
    '青',
    'hiodoshi',
    'aokun',
    'ao',
  ],
  'otonose-kanade': ['kanade', 'otonose', '奏', 'かなで', '音乃瀬'],
  'ichijou-ririka': ['ririka', 'ichijou', '莉々華', 'りりか', '一条'],
  'juufuutei-raden': ['raden', 'juufuutei', 'らでん', '儒烏風亭'],
  'todoroki-hajime': ['hajime', 'todoroki', 'はじめ', '轟', '番長'],
};

/**
 * The same for the other generations. They only show that a title or a line is about
 * someone else. Move a generation up, after checking its names, before it can be repaired.
 */
const OTHER_NICKNAMES: Readonly<Record<string, readonly string[]>> = {
  sora: ['sora', 'そらちゃん', 'ときのそら'],
  roboco: ['roboco', 'ロボ子', 'ロボさん'],
  miko: ['miko', 'mikochi', 'みこち', 'みこ'],
  'hoshimachi-suisei': ['suisei', 'sui-chan', 'すいせい', 'すいちゃん', '星街', 'micomet'],
  azki: ['azki', 'あずき', 'あずきち'],
  'aki-rosenthal': ['rosenthal', 'akirose', 'アキロゼ', 'アキちゃん'],
  'akai-haato': ['haato', 'haachama', 'はあと', 'はあちゃま', '赤井'],
  'natsuiro-matsuri': ['natsuiro', '夏色', 'まつりちゃん'],
  'nakiri-ayame': ['nakiri', 'ayame', '百鬼', 'あやめ', 'お嬢'],
  'yuzuki-choco': ['yuzuki', 'choco', 'ちょこ先生', 'ちょこせん', '癒月'],
  'oozora-subaru': ['subaru', 'スバル', '大空'],
  'minato-aqua': ['aqua', 'あくあ', 'あくたん', '湊'],
  'murasaki-shion': ['shion', 'シオン', '紫咲'],
  fubuki: ['fubuki', 'フブキ', 'フブちゃん', '白上'],
  mio: ['mio', 'ミオ', 'ミオしゃ', '大神', 'ookami'],
  'nekomata-okayu': ['okayu', 'おかゆ', '猫又', 'okakoro', 'おかころ'],
  korone: ['korone', 'koro-san', 'ころね', 'ころさん', '戌神', 'okakoro', 'おかころ'],
  pekora: ['pekora', 'peko', 'ぺこら', 'ぺこーら', '兎田'],
  flare: ['flare', 'フレア', '不知火'],
  noel: ['noel', 'ノエル', '団長', '白銀'],
  marine: ['marine', 'マリン', '船長', '宝鐘', 'senchou'],
  kanata: ['kanata', 'かなた', 'かなたん', '天音'],
  watame: ['watame', 'わため', '角巻'],
  towa: ['towa', 'トワ', '常闇'],
  'himemori-luna': ['luna', 'ルーナ', '姫森', '姫様'],
  'kiryu-coco': ['kiryu', 'coco', 'ココ会長', '桐生', '会長'],
  lamy: ['lamy', 'ラミィ', '雪花'],
  'momosuzu-nene': ['nene', 'ねねち', 'ねね', '桃鈴'],
  botan: ['botan', 'ぼたん', '獅白', 'ししろん'],
  'omaru-polka': ['polka', 'ポルカ', '尾丸', 'おまるん'],
  laplus: ['laplus', 'la+', 'ラプラス', 'ラプ様', '総帥'],
  'takane-lui': ['lui', 'ルイ姉', '鷹嶺', 'takane'],
  'hakui-koyori': ['koyori', 'こより', 'こんこよ', '博衣'],
  'kazama-iroha': ['iroha', 'いろは', '風真'],
  'sakamata-chloe': ['chloe', 'sakamata', 'クロヱ', '沙花叉'],
  'isaki-riona': ['riona', 'リオナ', '響咲'],
  'koganei-niko': ['niko', '笑虎', 'ニコたん', '虎金妃'],
  'mizumiya-su': ['mizumiya', '水宮', '枢', 'すうちゃん'],
  'rindo-chihaya': ['chihaya', 'rindo', '千速', '輪堂', 'ちはや'],
  'kikirara-vivi': ['vivi', 'kikirara', 'ヴィヴィ', '綺々羅々'],
  'achichi-mela': ['achichi', 'mela', 'めら', '熱千'],
  'sorashina-sopia': ['sopia', 'sorashina', 'そぴあ', '宙科'],
  'suzuna-tsuzuri': ['tsuzuri', 'suzuna', 'つづり', '鈴鳴'],
  'hyakuto-kyoko': ['kyoko', 'hyakuto', 'キョーコ', '百灯'],
  'mori-calliope': ['calliope', 'calli', 'mori', 'カリオペ', 'カリ', 'takamori', 'reaper', '💀'],
  'takanashi-kiara': ['kiara', 'takanashi', 'tenchou', 'キアラ', '小鳥遊', 'takamori', '🐔'],
  'ninomae-inanis': [
    'ina',
    "ina'nis",
    'inanis',
    'ninomae',
    'イナニス',
    '伊那尓栖',
    'takodachi',
    '🐙',
  ],
  'gawr-gura': ['gura', 'gawr', 'goob', 'ぐら', 'サメちゃん', 'shark', '🔱', '🦈'],
  'watson-amelia': ['amelia', 'watson', 'ame', 'smol ame', 'アメリア', 'ワトソン', '🔎'],
  'elizabeth-rose-bloodflame': ['elizabeth', 'liz', 'erb', 'bloodflame', 'エリザベス', 'リズ'],
  'gigi-murin': ['gigi', 'murin', 'ジジ'],
  'cecilia-immergreen': ['cecilia', 'cece', 'immergreen', 'セシリア'],
  'raora-panthera': ['raora', 'panthera', 'ラオーラ'],
};

/**
 * One spelling for text that means the same: full-width and styled letters, invisible
 * characters, katakana and hiragana. "SanaPOV" also becomes "sana pov", next to the
 * text as it is, because "IRyS" must stay whole.
 */
export function foldText(raw: string): string {
  const text = raw.normalize('NFKC').replace(/\p{Default_Ignorable_Code_Point}/gu, '');
  const split = text.replace(/([a-z])(?=[A-Z])/g, '$1 ');
  return (split === text ? text : `${text} ${split}`)
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/\s+/g, ' ')
    .trim();
}

/** Letters and digits only: `【Tsukumo Sana】` and `@tsukumosana` read the same. */
const squash = (folded: string): string => folded.replace(/[^\p{L}\p{N}]+/gu, '');

/**
 * Whether folded text has this name. Long names count anywhere, also inside a handle.
 * Short Latin ones must start a word ("hanya" isn't Anya), and those of up to three
 * letters must be a whole word.
 */
function hasName(folded: string, name: string): boolean {
  const wanted = foldText(name);
  if (!/^[a-z ]+$/.test(wanted)) return folded.includes(wanted);
  if (wanted.includes(' ')) return squash(folded).includes(squash(wanted));
  if (wanted.length >= 5) return folded.includes(wanted);
  const end = wanted.length <= 3 ? '(?![a-z])' : '';
  return new RegExp(`(?<![a-z])${wanted}${end}`).test(folded);
}

export interface NamedTalent {
  id: string;
  name: string;
  nameJp: string | null;
  channelId: string | null;
}

/**
 * A name and each part of it: "Natsuiro Matsuri" is also "Matsuri", and 夏色まつり is also
 * まつり. Japanese names have no spaces, so they are cut where the script changes.
 */
function withParts(name: string): string[] {
  const parts = name
    .split(/[\s・･]+/)
    .flatMap((part) => [part, ...(part.match(/\p{Script=Han}+|[ぁ-んー]+|[ァ-ヶー]+/gu) ?? [])]);
  // One letter means nothing, and さん (ロボ子さん) is everyone's.
  return [name, ...parts].filter((part) => part.length > 1 && part !== 'さん');
}

/** Every nickname we know. Only those in `NICKNAMES` allow a repair. */
export const ALL_NICKNAMES: Readonly<Record<string, readonly string[]>> = {
  ...OTHER_NICKNAMES,
  ...NICKNAMES,
};

const SHORT_KANA = /^(?:[ぁ-んー]{2}|[ァ-ヶー]{2})$/;

/** Full names, their parts between dots, and nicknames. They count in any script. */
function wholeNames({ id, name, nameJp }: NamedTalent): string[] {
  const parts = nameJp ? [nameJp, ...nameJp.split(/[・･]/)] : [];
  return [name, ...parts, ...(ALL_NICKNAMES[id] ?? [])].filter((part) => part.trim() !== '');
}

/**
 * ココ is Coco, but ここ is "here", and モココ is someone else. So a part this short, which
 * nobody checked by hand, must be in its own script, and katakana must stand alone.
 */
function hasShortKana(text: string, name: string): boolean {
  if (/^[ぁ-んー]+$/.test(name)) return text.includes(name);
  return new RegExp(`(?<![ァ-ヶー])${name}(?![ァ-ヶー])`).test(text);
}

/**
 * The name in our own lists that text uses for this talent, or `null`. Text is raw:
 * channel ids are case-sensitive, so they are looked up before folding.
 */
export function nameIn(text: string, talent: NamedTalent): string | null {
  if (talent.channelId && text.includes(talent.channelId)) return talent.name;
  const folded = foldText(text);
  const plain = text.normalize('NFKC');
  return (
    wholeNames(talent).find((name) => hasName(folded, name)) ??
    [...withParts(talent.name), ...withParts(talent.nameJp ?? '')].find((part) =>
      SHORT_KANA.test(part) ? hasShortKana(plain, part) : hasName(folded, part),
    ) ??
    null
  );
}

export const mentions = (text: string, talent: NamedTalent): boolean =>
  nameIn(text, talent) !== null;

/** A word for a generation or a unit. "adventure" isn't Advent. */
const GROUP =
  /期生|同期|(?<![a-z])gen(?:s|eration|erations)?(?![a-z])|(?<![a-z])gen ?-?\d|(?<![a-z])gen ?-?mates?|(?:\d(?:st|nd|rd|th)|first|second|third) ?-?gen|council|holoh3ro|holoro(?![a-z])|area ?15|(?<![a-z])(?:holo)?(?:myth|promise|advent|justice)(?![a-z])|regloss|flow ?glow|holox|ねぽらぼ|ほろふぉーす|holoforce|りぐろす|(?<![a-z])id ?-?[123](?![a-z\d])/;

/** Words that nearly always mean that someone else takes part. */
const PARTICIPATION =
  /guest|げすと|collab|こらぼ|kolab|(?<![a-z])pov|視点|共演|出演|参加|participant|(?<![a-z])cast(?![a-z])|きゃすと|featuring|(?<![a-z])(?:feat|ft)(?![a-z])|co-?host|(?<![a-z])join(?:ing|ed|s)(?![a-z])|(?<![a-z])join (?:me|us)(?![a-z])|mabar|(?<![a-z])bareng|bersama|(?<![a-z])tamu(?![a-z])|peserta|(?<![a-z])main bar|pemain|line-?up|(?<![a-z])crew(?![a-z])|相手|sisters?(?![a-z])|buddy|buddies|(?<![a-z])(?:squad|duo|trio|duet)(?![a-z])|でゅえっと|凸/;

/** Weaker ones. They count in a title and in text that is only on this video. */
const COMPANY =
  /(?<![a-z])with(?![a-z])|(?<![a-z])w\/|[×✕╳✗]|together|一緒|いっしょ|みんな|全員|(?:[2-9]|二|三|四|五)人|ふたり|お?泊まり|お泊り|おとまり|sleepover|(?<![a-z])visit|friends?(?![a-z])|友達|teman|(?<![a-z])(?:team|party)(?![a-z])|ちーむ|めんばー(?!しっぷ|限定)|members(?! ?-?only)|everyone|(?<![a-z])(?:vs|versus)(?![a-z])|対決|対戦|co-?op|multiplayer|(?<![a-z])players?(?![a-z])|りれー|(?<![a-z])relay|合同|とあそぶ|と遊ぶ/;

/** Events that others usually take part in, and games that need them. Only for titles. */
const EVENT =
  /(?<![a-z])x(?![a-z])|birthday|誕生|生誕|anniversary|周年|(?<![a-z\d])3d(?![a-z])|concert|(?<![a-z])fes|tournament|大会|graduation|卒業|farewell|reunion|sports|運動会|it takes two|among ?us|a way out|split fiction|overcooked|まりおぱーてぃ|まりおかーと|まりか|mario (?:party|kart)|gartic|jackbox|fall guys|goose goose duck|phasmophobia|lethal company|content warning|valorant|(?<![a-z])apex(?![a-z])|人狼|桃鉄/;

/** The heading of a list of links. "Support", but not "Support them": that is about someone. */
const LINK_HEADING =
  /support|(?<![a-z])follow(?![a-z])|subscribe|(?<![a-z])links?(?![a-z])|social|(?<![a-z])sns(?![a-z])|応援|ふぉろー|りんく|ちゃんねる登録|dukung|ikuti/;

/** A heading with one of these may be about this video only, however often it is used. */
const OCCASION =
  /today|tonight|this (?:stream|video|time|week)|episode|(?<![a-z])(?:them|their|they|these)(?![a-z])|本日|今日|今回|今夜|hari ini|malam/;

export type HeadingDoubt = 'group-heading' | 'no-link-word' | 'doubtful-heading';

/**
 * Why a heading isn't positive evidence that the names below it are only links, or
 * `null` when it is. Any doubt counts.
 */
export function headingDoubt(line: string): HeadingDoubt | null {
  const text = foldText(line);
  if (!LINK_HEADING.test(text)) return GROUP.test(text) ? 'group-heading' : 'no-link-word';
  return [OCCASION, PARTICIPATION, COMPANY].some((words) => words.test(text))
    ? 'doubtful-heading'
    : null;
}

export const saysOccasion = (text: string): boolean => OCCASION.test(foldText(text));
export const namesGroup = (text: string): boolean => GROUP.test(foldText(text));
export const saysParticipation = (text: string): boolean => PARTICIPATION.test(foldText(text));

/** A title with one of these may be a collab, even if it names nobody. */
export function titleHintsAtCollab(title: string): boolean {
  const text = foldText(title);
  return [GROUP, PARTICIPATION, COMPANY, EVENT].some((words) => words.test(text));
}

/** The same for a line of the description that isn't a repeated one. */
export function lineHintsAtCollab(line: string): boolean {
  const text = foldText(line);
  return [GROUP, PARTICIPATION, COMPANY].some((words) => words.test(text));
}
