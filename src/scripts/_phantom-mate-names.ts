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

/** Without full-width and styled letters, and without invisible characters. */
const plainText = (raw: string): string =>
  raw.normalize('NFKC').replace(/\p{Default_Ignorable_Code_Point}/gu, '');

/**
 * One spelling for text that means the same: full-width and styled letters, invisible
 * characters, katakana and hiragana. "SanaPOV" also becomes "sana pov", next to the
 * text as it is, because "IRyS" must stay whole.
 */
export function foldText(raw: string): string {
  const text = plainText(raw);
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
  /(?<![a-z])with(?![a-z])|(?<![a-z])w\/|[×✕╳✗]|together|一緒|いっしょ|みんな|全員|(?:[2-9]|二|三|四|五)人|ふたり|お?泊まり|お泊り|おとまり|sleepover|(?<![a-z])visit|friends?(?![a-z])|友達|teman|(?<![a-z])party(?![a-z])|(?<![a-z])(?<!opti ?fine )team(?![a-z]|17(?!\d))|ちーむ|めんばー(?!しっぷ|限定)|members(?! ?-?only)|everyone|(?<![a-z])(?:vs|versus)(?![a-z])|対決|対戦|co-?op|multiplayer|(?<![a-z])players?(?![a-z])|りれー|(?<![a-z])relay|合同|とあそぶ|と遊ぶ/;

/** Events that others usually take part in, and units. Only for titles. */
const EVENT =
  /(?<![a-z])x(?![a-z])|anniversa|versary|周年|(?<![a-z\d])3d(?![a-z])|showcase|debut|でびゅー|reveal|お?披露目|concert|(?<![a-z])fes|tournament|大会|marathon|まらそん|karaoke|からおけ|歌枠|graduation|卒業|farewell|reunion|sports|運動会|hang(?:ing|s)? ?out|(?<![a-z])totsu(?![a-z])|(?:surprise|phone) calls?|(?<![a-z])call-?ins?(?![a-z])|holo ?(?:en|id|jp)(?![a-z])|(?<![a-z])en(?![a-z])|(?<![a-z])en ?reco|enigmatic/;

/** A song can have the voice of someone who isn't in the video, or who left long ago. */
const RECORDING =
  /(?<![a-z])covers?(?![a-z])|(?<![a-z])(?:songs?|mv|music video|chorus)(?![a-z])|歌ってみた|かばー|おりじなる曲|新曲/;

const BIRTHDAY = /birthday|誕生|生誕|joubi/;

/** Games that people often play together, and places where they meet. */
const GAME =
  /(?:nintendo|switch) (?:switch )?sports|it takes two|among ?us|a way out|split fiction|overcooked|まりおぱーてぃ|まりおかーと|まりか|mario (?:party|kart|bros)|party animals|gartic|jackbox|fall guys|goose goose duck|phasmophobia|lethal company|content warning|valorant|(?<![a-z])apex(?![a-z])|人狼|桃鉄|(?<![a-z])rust(?![a-z])|overwatch|おーばーうぉっち|palworld|ぱるわーるど|(?<![a-z])dota|(?<![a-z])unite(?![a-z])|ゆないと|game ?night|trivia|mine ?craft|まいくら|まいんくらふと|holo ?cure|ほろきゅあ|civilization|construction sim|geo ?guessr|terraria|valheim|splatoon|すぷらとぅーん|smash bros|すまぶら|monster hunter|もんはん|dead by daylight|(?<![a-z])gta(?![a-z])|(?<![a-z])(?:open ?)?vc(?![a-z])|voice chat|ぼいすちゃっと|ぼいちゃ|(?<![a-z])servers?(?![a-z])|さーばー|鯖/;

/** A call that others can be in. Also for the description. */
const CALL =
  /(?<![a-z])(?:open ?)?vc(?![a-z])|voice ?(?:chat|call)|(?<![a-z])(?:in|on|join) (?:the|a|my|our) call(?![a-z])|discord call|ぼいすちゃっと|ぼいちゃ|通話/;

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

/** The first word of these lists in folded text. Only that word is ever saved or shown. */
function wordIn(folded: string, lists: readonly RegExp[]): string | null {
  for (const list of lists) {
    const word = list.exec(folded)?.[0].trim();
    if (word) return word;
  }
  return null;
}

/**
 * A rule for one person, and never for anyone else. Tsukumo Sana left on this day (see
 * `ENDED_ACTIVITIES`), so a later "with", birthday, game or server in someone else's title
 * isn't a sign of her. It only turns off those title words. A unit, a song, an
 * anniversary, a debut, a collab, a guest or her name still keeps her, because something
 * recorded earlier can come out later. So do all rules for the description, and Gemini.
 */
export const AFTER_GRADUATION = {
  talentId: 'tsukumo-sana',
  /** Her last day, in Japan. */
  lastDay: '2022-07-31',
  reason: 'She graduated on 2022-07-31, so she can not join a later stream.',
} as const;

const WEAK_AFTER_GRADUATION = new RegExp(
  [/(?<![a-z])with(?![a-z])|(?<![a-z])w\//, BIRTHDAY, GAME].map(({ source }) => source).join('|'),
  'g',
);

const DAY_IN_JAPAN = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' });

/** Whether {@link AFTER_GRADUATION} is about this person on a video of this time. */
export const isAfterGraduation = (talentId: string, startedAt: string): boolean =>
  talentId === AFTER_GRADUATION.talentId &&
  !Number.isNaN(Date.parse(startedAt)) &&
  DAY_IN_JAPAN.format(new Date(startedAt)) > AFTER_GRADUATION.lastDay;

/**
 * {@link foldText} without the hashtag "#holoCouncil". The hosts also put it on streams they did
 * alone (93 titles of August 2021 to July 2022 have "council" only there), so it doesn't
 * say that anyone else takes part (#336). "Council" without the "#", and any longer
 * hashtag, still count. The "¦" keeps the words around it apart: "with" and
 * "approval" don't become a rights notice. The tag must go before the fold, which also
 * writes it as "#holo council".
 */
const foldWithoutGroupTag = (raw: string): string =>
  foldText(plainText(raw).replace(/#holocouncil(?![\p{L}\p{N}_])/giu, ' ¦ '));

/** The word that makes a title a possible collab, even if it names nobody, or `null`. */
export function titleCollabWord(title: string, afterGraduation = false): string | null {
  const text = foldWithoutGroupTag(title);
  return wordIn(afterGraduation ? text.replace(WEAK_AFTER_GRADUATION, '\n') : text, [
    GROUP,
    PARTICIPATION,
    COMPANY,
    EVENT,
    RECORDING,
    BIRTHDAY,
    GAME,
    CALL,
  ]);
}

export const titleHintsAtCollab = (title: string): boolean => titleCollabWord(title) !== null;

const LINE_WORDS = [GROUP, PARTICIPATION, COMPANY, CALL];

/** The same for a line of the description. The hashtag counts here: it can be a heading. */
export function lineHintsAtCollab(line: string): boolean {
  return wordIn(foldText(line), LINE_WORDS) !== null;
}

/** The same for the title of the mate's own video, where the hashtag alone says nothing. */
export function ownTitleHintsAtCollab(title: string): boolean {
  return wordIn(foldWithoutGroupTag(title), LINE_WORDS) !== null;
}

/** Words that show who was asked: a company, or someone who can give the rights. */
const COMPANY_OR_RIGHTS =
  /moneti[sz]|permission|permitted|approval|licen[sc]|copyright|©|(?<![a-z])rights(?![a-z])|guidelines?|(?<![a-z])terms(?![a-z])|(?<![a-z])(?:games|studios?|interactive|entertainment|software|publish(?:er|ing)|developers?|inc|ltd|llc|corp|corporation|company|team17|nintendo)(?![a-z])/;
/** What is asked of people, not of a company. */
const ASKS_PEOPLE =
  /(?<![a-z])(?:they|we|callers?|people|guys|girls|boys|gang|play(?:s|ing)?|join(?:s|ing)?|two|three|four|five)(?![a-z])/;

/**
 * The "with" of a notice about the rights to a game or music. Only whole phrases that say
 * nothing else: "streamed after confirming with the girls" is about people, and only "This
 * game is being streamed …" is the notice. A phrase we don't know keeps people in.
 */
const RIGHTS_WITH = new RegExp(
  [
    // "This game is being streamed and monetized after confirming with Example Games."
    /(?<=(?<![a-z])this (?:game|content) is being streamed (?:and moneti[sz]ed )?after confirming )with(?! (?:the|a|my|our|your|some|all|every\w*|them|him|her|you|both)(?![a-z]))/,
    // "This game has been confirmed with © 2020 Example Games"
    /(?<=(?<![a-z])confirmed )with(?= ?(?:©|\(c\)))/,
    // "used with the kind permission of", "with approval from"
    /(?<![a-z])with(?= (?:(?:the|their|kind|official|full|express|explicit|written|prior|special) )*(?:permission|approval)(?![a-z]))/,
    /(?<=(?<![a-z])in (?:accordance|compliance) )with(?![a-z])/,
  ]
    .map(({ source }) => source)
    .join('|'),
  'g',
);

/**
 * The word in a line of the description that hints at a collab, or `null`. The "with" of a
 * rights notice says nothing about who plays. Any other word in that line still counts,
 * also another "with". The hashtag of {@link foldWithoutGroupTag} doesn't count.
 */
export function descriptionCollabWord(line: string): string | null {
  const text = foldWithoutGroupTag(line);
  const isNotice = COMPANY_OR_RIGHTS.test(text) && !ASKS_PEOPLE.test(text);
  const rest = isNotice ? text.replace(RIGHTS_WITH, '\n') : text;
  return wordIn(rest, LINE_WORDS);
}

/**
 * Words that introduce the people below or next to them. "Talents" only as a heading: a
 * sentence about "our talents" is in many descriptions.
 */
const INTRODUCES =
  /(?<![a-z])(?:voices?|appearing|starring|the gang|performers?|line[ -]?up)(?![a-z])|(?<![a-z])talents?(?=\s*:|[^\p{L}\p{N}]*$)/u;

/** The word in a line that introduces people, or `null`. */
export const introducingWord = (line: string): string | null =>
  wordIn(foldText(line), [INTRODUCES]);

/**
 * Whether a line above a list may say that the people in it take part. Here the hashtag of
 * the generation counts too: it can be the heading of the list.
 */
export const introducesPeople = (line: string): boolean =>
  descriptionCollabWord(line) !== null ||
  namesGroup(line) ||
  saysOccasion(line) ||
  introducingWord(line) !== null;

const PLATFORM_OR_LINK = new Set(
  (
    'twitter x youtube instagram tiktok facebook twitch sns social socials media link links ' +
    'follow me my on official りんく 公式'
  ).split(' '),
);

/** A heading of only platform or link words, such as "≪Twitter≫". "VC Twitter" isn't one. */
export function isPlatformHeading(line: string): boolean {
  const words = foldText(line.toLowerCase())
    .split(/[^\p{L}\p{N}ー]+/u)
    .filter(Boolean);
  return words.length > 0 && words.every((word) => PLATFORM_OR_LINK.has(word));
}

/** Whether a line is this person's full name and nothing else but symbols. */
export function isBareName(line: string, { name, nameJp }: NamedTalent): boolean {
  const bare = (text: string) => squash(text.normalize('NFKC').toLowerCase());
  return [name, nameJp ?? ''].some((full) => full !== '' && bare(full) === bare(line));
}

/**
 * Whether an account's name can only be this person's own. We have no checked list of
 * accounts, so it must be exactly their full name in Latin letters, with nothing after it
 * but their branch ("_en"). "kaela_fans" or "kaelakovalskia_clips" is someone else's. A
 * name of one word ("irys") is too easy to take, so it needs the branch. Real accounts
 * with another form are refused too, which only keeps people in.
 */
export function isOwnHandle(handle: string, name: string, generation: string): boolean {
  const words = name
    .toLowerCase()
    .split(/\s+/)
    .map((word) => word.replace(/[^a-z\d]/g, ''))
    .filter(Boolean);
  if (words.length === 0) return false;
  const branch = /^(en|id)_/.exec(generation)?.[1] ?? 'jp';
  const end = words.length === 1 ? `_?${branch}` : `(?:_?${branch})?`;
  return new RegExp(`^@?${words.join('_?')}${end}$`, 'i').test(handle);
}
