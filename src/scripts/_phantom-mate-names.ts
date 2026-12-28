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
  'ceres-fauna': ['fauna', 'ceres', 'faufau', 'ファウナ', 'セレス', 'kronfau', 'faumei', '🌿'],
  'ouro-kronii': ['kronii', 'kroni', 'ouro', 'クロニー', 'オーロ', 'kronmei', 'kronfau', '⏳'],
  'nanashi-mumei': [
    'mumei',
    'moomei',
    'nanashi',
    'moom',
    'ムメイ',
    '七詩',
    'kronmei',
    'faumei',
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

/** Everything that would point at this talent, the channel link included. */
export function namesOf(talent: NamedTalent): string[] {
  return [
    talent.name,
    ...(talent.nameJp ? [talent.nameJp, ...talent.nameJp.split(/[・･]/)] : []),
    ...(NICKNAMES[talent.id] ?? []),
  ].filter((name) => name.trim() !== '');
}

/** `text` is raw. Channel ids are case-sensitive, so they are looked up before folding. */
export function mentions(text: string, talent: NamedTalent): boolean {
  if (talent.channelId && text.includes(talent.channelId)) return true;
  const folded = foldText(text);
  return namesOf(talent).some((name) => hasName(folded, name));
}

/** Whether text has the talent's full name, for people whose nicknames we don't list. */
export function mentionsFullName(text: string, { name, nameJp }: NamedTalent): boolean {
  const folded = foldText(text);
  return hasName(folded, name) || (nameJp !== null && hasName(folded, nameJp));
}

/** A word for a generation or a unit. "adventure" isn't Advent. */
const GROUP =
  /期生|同期|(?<![a-z])gen(?:s|eration|erations)?(?![a-z])|(?<![a-z])gen ?-?\d|(?<![a-z])gen ?-?mates?|(?:\d(?:st|nd|rd|th)|first|second|third) ?-?gen|council|holoh3ro|holoro(?![a-z])|area ?15|(?<![a-z])(?:holo)?(?:myth|promise|advent|justice)(?![a-z])|regloss|flow ?glow|holox|ねぽらぼ|ほろふぉーす|holoforce|りぐろす|(?<![a-z])id ?-?[123](?![a-z\d])/;

/** Words that nearly always mean that someone else takes part. */
const PARTICIPATION =
  /guest|げすと|collab|こらぼ|kolab|(?<![a-z])pov|視点|共演|出演|参加|participant|(?<![a-z])cast(?![a-z])|きゃすと|featuring|(?<![a-z])(?:feat|ft)(?![a-z])|co-?host|(?<![a-z])join(?:ing|ed|s)(?![a-z])|(?<![a-z])join (?:me|us)(?![a-z])|mabar|(?<![a-z])bareng|bersama|(?<![a-z])tamu(?![a-z])|peserta|(?<![a-z])main bar/;

/** Weaker ones. They count in a title and in text that is only on this video. */
const COMPANY =
  /(?<![a-z])with(?![a-z])|(?<![a-z])w\/|[×✕╳✗]|together|一緒|いっしょ|みんな|全員|sisters?(?![a-z])|buddy|buddies|friends?(?![a-z])|友達|teman|(?<![a-z])(?:team|squad|duo|trio|party)(?![a-z])|ちーむ|めんばー(?!しっぷ|限定)|members(?! ?-?only)|everyone|(?<![a-z])(?:vs|versus)(?![a-z])|対決|対戦|co-?op|multiplayer|(?<![a-z])players?(?![a-z])|りれー|(?<![a-z])relay|合同|とあそぶ|と遊ぶ/;

/** Events that others usually take part in. Only for titles. */
const EVENT =
  /(?<![a-z])x(?![a-z])|birthday|誕生|生誕|anniversary|周年|(?<![a-z\d])3d(?![a-z])|concert|(?<![a-z])fes|tournament|大会|graduation|卒業|farewell|reunion|sports|運動会/;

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
