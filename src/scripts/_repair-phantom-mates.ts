/**
 * The rules and the plans of `repair-phantom-mates.ts` (#336): which stored participants
 * are only there because their profile links are in the description. No I/O here.
 *
 * Someone is removed only when ALL of these hold; anything else leaves the video alone:
 *
 *   1. The title doesn't name them, and has no word for a group or a collab. For one
 *      person who left, some of these words don't count: see `AFTER_GRADUATION`.
 *   2. The description doesn't name them, or only in a list of links which the host
 *      repeats in other videos. Its heading must say so, or it must have the shape in
 *      `matesList`. No other line hints at a collab or names another talent.
 *      Nor does a video of their own at the same time: see `_phantom-mate-overlap`.
 *   3. Gemini leaves them out twice, reading the description. `_repair-phantom-mates-run`
 *      asks it, and only about people who passed 1 and 2.
 *
 * An earlier rule for new videos (#347) was dropped, because it also removed real guests.
 * This one needs all three, and a person reads the list before anything is written.
 *
 * The other way in is a list of videos that the owner made: see `decideFromList`. It is
 * only for the person of `AFTER_GRADUATION`, and none of the three is checked.
 */
import { createHash } from 'node:crypto';

import {
  AFTER_GRADUATION,
  descriptionCollabWord,
  type HeadingDoubt,
  headingDoubt,
  introducesPeople,
  introducingWord,
  isAfterGraduation,
  isBareName,
  isOwnHandle,
  isPlatformHeading,
  lineHintsAtCollab,
  mentions,
  type NamedTalent,
  NICKNAMES,
  nameIn,
  namesGroup,
  saysOccasion,
  saysParticipation,
  titleCollabWord,
} from './_phantom-mate-names';
import { type Credits, type SharedChannelRepair, sameCredits } from './_repair-shared-channel';

/** One change, with everything needed to undo it. `added` is always empty, except in a revert. */
export interface MateRepair extends SharedChannelRepair {
  /** See {@link descriptionHash}. */
  descriptionHash: string;
  /**
   * When the video started, as it was at the preview: `AFTER_GRADUATION` depends on it.
   * Missing only in the files of runs before this was saved, which can still be undone.
   */
  startedAt?: string;
  /**
   * The saved length at the preview: it decides which videos ran at the same time (#663).
   * Missing only in the files of older runs, like the next one.
   */
  durationMin?: number | null;
  /**
   * The videos that YouTube's description linked to at the preview. `--apply` doesn't ask
   * YouTube, so only this tells it. Never the text. A plan from the owner's list has none.
   */
  linkedVideoIds?: string[];
}

export interface RosterTalent extends NamedTalent {
  generation: string;
}

/** A saved video that has the selected talent as a participant. */
export interface SavedStream {
  id: string;
  title: string;
  /** Saved at ingestion; often missing for old videos. */
  description: string | null;
  hostId: string;
  kind: Credits['kind'];
  /** ISO-8601. */
  startedAt: string;
  /** 0 or missing when it isn't known. Only used to find overlapping videos. */
  durationMin?: number | null;
  participantIds: string[];
}

// ---- What can be decided about one person on one video ------------------------------

/** `kept`: there is a sign that they took part. `unclear`: nobody can tell. */
export type Outcome = 'remove' | 'kept' | 'unclear' | 'not-checked';

/** Every reason, with its outcome and the words for the owner's list. */
export const REASONS = {
  removed: {
    outcome: 'remove',
    text: '題名にも説明文にも参加の手がかりがなく、Gemini も2回とも出演者に入れなかった',
  },
  /** Only for the person and the time of `AFTER_GRADUATION`: see `isListReasonAllowed`. */
  'on-owner-list': {
    outcome: 'remove',
    text: 'オーナーが確認した一覧にある、佐命の卒業後の動画（題名と説明文の規則は使わず、Gemini にも聞いていない）',
  },
  'title-names-them': { outcome: 'kept', text: '題名に名前がある' },
  'title-names-other': { outcome: 'kept', text: '題名にほかのタレントの名前がある' },
  'title-collab-word': { outcome: 'kept', text: '題名に、グループやコラボを表す言葉がある' },
  'overlap-names-host': {
    outcome: 'kept',
    text: '同じころの本人の動画に、この配信者の名前がある',
  },
  'overlap-same-event': {
    outcome: 'kept',
    text: '同じころの本人の動画が、同じ企画だと分かる',
  },
  'overlap-unclear': {
    outcome: 'unclear',
    text: '同じころの本人かほかの同期の動画から見て、同じ企画に出たかもしれない',
  },
  'description-names-them': {
    outcome: 'kept',
    text: '説明文の、くり返しの定型文ではない所に名前がある',
  },
  'description-collab-word': {
    outcome: 'kept',
    text: '説明文の、定型文ではない所に、グループやコラボを表す言葉がある',
  },
  'description-names-other': {
    outcome: 'kept',
    text: '説明文の、定型文ではない所に、ほかのタレントの名前がある',
  },
  'block-is-guest-list': { outcome: 'kept', text: '定型文の中に、ゲストなどを表す言葉がある' },
  'gemini-names-them': { outcome: 'kept', text: 'Gemini が出演者に入れた' },
  'no-nicknames': { outcome: 'unclear', text: '愛称の一覧がまだない人' },
  'video-missing': { outcome: 'unclear', text: '動画が見つからない（削除、非公開など）' },
  'youtube-failed': { outcome: 'unclear', text: 'YouTube から動画の情報を取れなかった' },
  'other-channel': { outcome: 'unclear', text: '投稿したチャンネルが、登録された配信者と違う' },
  'not-finished': { outcome: 'unclear', text: '動画の長さが分からない' },
  'times-differ': {
    outcome: 'unclear',
    text: '保存した開始時刻か長さが、YouTube の今の値と違う（どちらかにない、も含む）',
  },
  'too-few-to-compare': {
    outcome: 'unclear',
    text: '名前が説明文にあるが、比べられる動画が少なく、定型文か分からない',
  },
  'block-heading-changes': {
    outcome: 'unclear',
    text: '名前のある定型文の見出しが、ほかの動画と違う',
  },
  'block-not-links': {
    outcome: 'unclear',
    text: '名前のある定型文が、リンクの一覧だとはっきり分からない',
  },
  'description-too-long': {
    outcome: 'unclear',
    text: '説明文が長く、Gemini が最後まで読めない',
  },
  'gemini-blocked': {
    outcome: 'unclear',
    text: 'Gemini が説明文つきの質問に答えなかった（ブロック、または使えない答え）',
  },
  'gemini-bad-answer': {
    outcome: 'unclear',
    text: 'Gemini の答えに配信者がいないか、名簿にない人がいる',
  },
  'gemini-failed': { outcome: 'unclear', text: 'Gemini に聞けなかった' },
  stopped: { outcome: 'not-checked', text: '途中で止まったので、調べていない' },
} as const satisfies Record<string, { outcome: Outcome; text: string }>;

export type Reason = keyof typeof REASONS;

export interface Decision {
  streamId: string;
  title: string;
  startedAt: string;
  hostId: string;
  talentId: string;
  reason: Reason;
  /**
   * How many videos repeat the block, or which video of their own was at the same time, with
   * its title. Never a description.
   */
  note: string;
  /** A finer cause to count by: one of `LIST_DOUBTS`, or a name or word from our own lists. */
  detail?: string;
}

/** Why a repeated block isn't clearly a list of links. Only the kind, never the text. */
export const LIST_DOUBTS: Readonly<
  Record<HeadingDoubt | 'no-heading' | 'no-profile-link' | 'people-above' | 'mates-heading', string>
> = {
  'no-heading': '名前の上に見出しがない',
  'group-heading': '見出しがグループの名前で、リンクを表す言葉がない',
  'no-link-word': '見出しにリンクを表す言葉がない',
  'doubtful-heading': '見出しにリンクを表す言葉があるが、参加や「今日」などを表す言葉もある',
  'no-profile-link': '名前の下に、その人のページだと確かめられるリンクがない',
  'people-above': '見出しの上に、人を紹介する言葉か、ほかの人の名前がある',
  'mates-heading':
    '同期のリンクが並ぶ形だが、その上がサイト名の見出しと配信者のページではないか、さらに上に人を紹介する言葉がある',
};

// ---- 1. The title -------------------------------------------------------------------

export interface TitleSign {
  reason: Reason | null;
  /** The word or the name from our own lists that decided it. */
  detail?: string;
  /** The word that would keep anyone else: see `AFTER_GRADUATION`. */
  ignored?: string;
}

/** Why the title keeps this person, or `null` for no reason. */
export function titleSign(
  { title, startedAt, hostId }: Pick<SavedStream, 'title' | 'startedAt' | 'hostId'>,
  mate: NamedTalent,
  roster: readonly RosterTalent[],
): TitleSign {
  if (mentions(title, mate)) return { reason: 'title-names-them' };
  const word = titleCollabWord(title, isAfterGraduation(mate.id, startedAt));
  if (word !== null) return { reason: 'title-collab-word', detail: word };
  const other = otherNameIn(title, mate, hostId, roster);
  if (other !== null) return { reason: 'title-names-other', detail: other };
  const ignored = titleCollabWord(title);
  return { reason: null, ...(ignored !== null && { ignored }) };
}

/** The name of anyone but the host and this person that the text has, or `null`. */
export function otherNameIn(
  text: string,
  mate: NamedTalent,
  hostId: string,
  roster: readonly NamedTalent[],
): string | null {
  for (const other of roster) {
    if (other.id === hostId || other.id === mate.id) continue;
    const name = nameIn(text, other);
    if (name !== null) return name;
  }
  return null;
}

// ---- 2. The description -------------------------------------------------------------

/** A video is compared with at most this many of the host's others, the nearest in time. */
export const COMPARE_WITH = 20;
/** A line or a block is boilerplate when at least this many of them have it… */
export const MIN_REPEATS = 5;
/** …and at least this share of them… */
export const MIN_REPEAT_SHARE = 0.5;
/** …over at least this many days. One series of collabs can have the same guest list. */
export const MIN_REPEAT_DAYS = 14;
/** A line only counts as repeated together with its neighbours: this many in a row. */
export const MIN_BLOCK_LINES = 3;
/** A link to a video this close below a name can be that person's view of the stream. */
const VIDEO_LINK_LINES = 4;

/** `youtube.com/@name/live` is that person's stream too, not only their page. */
const VIDEO_LINK =
  /youtu\.be\/|youtube\.com\/(?:watch|live\/|shorts\/|(?:[^/\s?#]+\/){1,2}(?:live|streams)(?![\w-]))/i;
const YOUTUBE_URL = /\S*(?:youtu\.be|youtube(?:-nocookie)?\.com)\/\S*/gi;
const LINKED_ID =
  /(?:youtu\.be\/|[?&;#]v=|\/(?:watch|live|shorts|embed|v|e)\/)([\w-]{11})(?![\w-])/gi;
const ENCODED: Readonly<Record<string, string>> = {
  '%2f': '/',
  '%3f': '?',
  '%3d': '=',
  '%26': '&',
};

/**
 * The ids of the videos that a text links to. Only ids in the address of a video, so that
 * no word of the text gets into a plan: "description" has eleven letters too.
 */
export function linkedVideoIds(text: string): string[] {
  const urls = (text.match(YOUTUBE_URL) ?? []).map((url) =>
    // An address inside another one, as in YouTube's own redirects.
    url.replace(/%(?:2f|3f|3d|26)/gi, (code) => ENCODED[code.toLowerCase()]),
  );
  return [...new Set(urls.flatMap((url) => [...url.matchAll(LINKED_ID)].map(([, id]) => id)))];
}

/** How many lines of text above the heading of a list of mates are read. */
const LINES_ABOVE_HEADING = 4;
/** A link to a person's page. A bare "@name" isn't one: that is how guests are called. */
const PROFILE_LINK =
  /(?:twitter|x|instagram|tiktok|facebook|twitch)\.(?:com|tv)\/|youtube\.com\/(?:channel\/|c\/|user\/|@)|(?:twitter|instagram|tiktok|facebook|twitch|youtube)\s*[:：]\s*(?:@|\/)/i;

const URLS = /(?:https?:\/\/)?(?:[\w-]+\.)+[a-z]+\/[^\s<>"'()（）【】「」、。]*/gi;
const PROFILE_HOST =
  /^(?:(?:www|m|mobile)\.)?(?:(?:twitter|x|instagram|tiktok|facebook)\.com|twitch\.tv)$/;
const YOUTUBE_HOST = /^(?:(?:www|m)\.)?youtube\.com$/;
const LABELLED_HANDLE =
  /(?:twitter|instagram|tiktok|facebook|twitch|youtube)\s*[:：]\s*(?:@|\/\s*)([\w.-]+)(?:\s|$)/i;

/**
 * Whether the line links to this very person's page: the account in the address must be
 * theirs. A link to an event's account below a name says nothing about why it is there,
 * whatever else that link has in it.
 */
function linksTo(line: string, mate: RosterTalent): boolean {
  const urls = line.match(URLS) ?? [];
  if (urls.length > 0) return urls.some((url) => isPageOf(url, mate));
  const handle = LABELLED_HANDLE.exec(line)?.[1];
  return handle !== undefined && isOwn(handle, mate);
}

const isOwn = (handle: string, { name, generation }: RosterTalent): boolean =>
  isOwnHandle(handle, name, generation);

function isPageOf(text: string, mate: RosterTalent): boolean {
  const url = URL.parse(/^https?:/i.test(text) ? text : `https://${text}`);
  if (!url) return false;
  const [first = '', second = ''] = url.pathname.split('/').slice(1);
  // A post is on their account too, but it isn't their page.
  if (PROFILE_HOST.test(url.hostname)) return second === '' && isOwn(first, mate);
  if (!YOUTUBE_HOST.test(url.hostname)) return false;
  if (first === 'channel') return second !== '' && second === mate.channelId;
  if (first === 'c' || first === 'user') return isOwn(second, mate);
  return first.startsWith('@') && isOwn(first, mate);
}

/** Case and spaces don't matter. Everything else does, so a changed line is a new line. */
const normalizeLine = (line: string): string =>
  line
    .normalize('NFKC')
    .replace(/\p{Default_Ignorable_Code_Point}/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

interface Lines {
  raw: string[];
  key: string[];
}

/** The lines that say something. Blank ones and rows of symbols are left out. */
function linesOf(description: string): Lines {
  const raw = description
    .split(/\r?\n/)
    .filter((line) => /[\p{L}\p{N}\p{Extended_Pictographic}×✕╳✗]/u.test(line));
  return { raw, key: raw.map(normalizeLine) };
}

/** Another video of the same host. */
export interface ComparedVideo {
  id: string;
  description: string;
  startedAt: string;
}

export const DAY_MS = 86_400_000;

/** Whether these are enough of the compared videos, over enough days. */
function isRepeated(found: readonly ComparedVideo[], compared: number): boolean {
  if (found.length < MIN_REPEATS || found.length < compared * MIN_REPEAT_SHARE) return false;
  const times = found.map(({ startedAt }) => Date.parse(startedAt));
  return Math.max(...times) - Math.min(...times) >= MIN_REPEAT_DAYS * DAY_MS;
}

export type DescriptionSign = { reason: Reason | null; note: string; detail?: string };

interface Run {
  start: number;
  end: number;
}

/** For each line of `a`, the longest run of lines around it that `b` has too. */
function runsIn(a: readonly string[], b: readonly string[]): Array<Run | null> {
  return a.map((line, i) => {
    let best: Run | null = null;
    b.forEach((other, j) => {
      if (other !== line) return;
      const run = runAround(a, i, b, j);
      if (!best || run.end - run.start > best.end - best.start) best = run;
    });
    return best;
  });
}

interface Compared {
  raw: string[];
  /** How many videos it was compared with. */
  compared: number;
  /** How many of them have the lines from `start` to `end` in one run, if enough do. */
  repeats: (at: number, start?: number, end?: number) => number;
}

/** Which lines of a description the same channel repeats in its other videos. */
function compareLines(video: ComparedVideo, others: readonly ComparedVideo[]): Compared {
  const time = Date.parse(video.startedAt);
  const { raw, key } = linesOf(video.description);
  const near = others
    .filter((other) => other.id !== video.id && other.description.trim() !== '')
    .sort(
      (a, b) =>
        Math.abs(Date.parse(a.startedAt) - time) - Math.abs(Date.parse(b.startedAt) - time) ||
        (a.id < b.id ? -1 : 1),
    )
    .slice(0, COMPARE_WITH)
    .map((other) => ({ video: other, runs: runsIn(key, linesOf(other.description).key) }));
  const repeats = (at: number, start = at, end = at): number => {
    const same = near.filter(({ runs }) => {
      const run = runs[at];
      return (
        run !== null &&
        run.end - run.start + 1 >= MIN_BLOCK_LINES &&
        run.start <= start &&
        run.end >= end
      );
    });
    return isRepeated(
      same.map((other) => other.video),
      near.length,
    )
      ? same.length
      : 0;
  };
  return { raw, compared: near.length, repeats };
}

/**
 * Where a description names someone: `no`, only in lines the channel repeats, in a line of
 * this video, or `unknown` when there is too little to compare with.
 */
export function namedWhere(
  video: ComparedVideo,
  who: NamedTalent,
  others: readonly ComparedVideo[],
): 'no' | 'repeated' | 'this-video' | 'unknown' {
  if (!mentions(video.description, who)) return 'no';
  const { raw, compared, repeats } = compareLines(video, others);
  if (compared < MIN_REPEATS) return 'unknown';
  const named = raw.flatMap((line, i) => (mentions(line, who) ? [i] : []));
  // The name can be over two lines, and then no line has it.
  if (named.length === 0) return 'unknown';
  return named.every((i) => repeats(i) > 0) ? 'repeated' : 'this-video';
}

/**
 * Why the description keeps this person, or `null` for no reason.
 *
 * A line is boilerplate when it is in a run of lines that enough of the host's other
 * videos have exactly the same. All other lines are searched for names and for words that
 * introduce people or mean a group or a collab. A name in boilerplate needs more: see
 * `listAround`.
 */
export function descriptionSign(
  video: ComparedVideo,
  mate: RosterTalent,
  hostId: string,
  roster: readonly RosterTalent[],
  others: readonly ComparedVideo[],
): DescriptionSign {
  const { raw, compared: count, repeats } = compareLines(video, others);
  const named = raw.flatMap((line, i) => (mentions(line, mate) ? [i] : []));
  const compared = `比べた動画 ${count}本`;
  const because = (reason: Reason): DescriptionSign => ({ reason, note: compared });

  // Without a comparison every line looks new, so say that first.
  if (named.length > 0 && count < MIN_REPEATS) return because('too-few-to-compare');

  for (const [i, line] of raw.entries()) {
    if (named.includes(i)) continue;
    if (repeats(i) > 0) {
      // A guest list that the host repeats is still a guest list.
      if (saysParticipation(line)) return because('block-is-guest-list');
      continue;
    }
    // Wherever it is: "Starring:" can be far above the list, or below it.
    const word = descriptionCollabWord(line) ?? introducingWord(line);
    if (word !== null) return { ...because('description-collab-word'), detail: word };
    if (otherNameIn(line, mate, hostId, roster) !== null) return because('description-names-other');
  }
  if (named.length === 0) return { reason: null, note: '説明文に名前がない' };
  if (named.some((i) => repeats(i) === 0)) return because('description-names-them');

  let fewest = count;
  for (const at of named) {
    const list = listAround(raw, at, mate, hostId, roster, (i) => repeats(i) > 0);
    if ('reason' in list) return { ...because(list.reason), detail: list.detail };
    const same = repeats(at, list.start, list.end);
    if (same === 0) return because('block-heading-changes');
    fewest = Math.min(fewest, same);
  }
  return {
    reason: null,
    note: `名前は定型文のリンクの一覧の中だけ（ほかの動画 ${count}本のうち ${fewest}本に同じ文）`,
  };
}

/**
 * The part of a list of links that must be the same elsewhere: from the line above its
 * heading to this person's link. A reason when it isn't clearly such a list: the first
 * line above the names that is neither a name nor a link must be a heading for links,
 * unless the list has the shape in `matesList`.
 */
function listAround(
  raw: readonly string[],
  at: number,
  mate: RosterTalent,
  hostId: string,
  roster: readonly RosterTalent[],
  isRepeatedLine: (at: number) => boolean,
): Run | { reason: Reason; detail?: string } {
  const notLinks = (doubt: keyof typeof LIST_DOUBTS) => ({
    reason: 'block-not-links' as const,
    detail: LIST_DOUBTS[doubt],
  });
  const isLink = (line: string) => PROFILE_LINK.test(line) || VIDEO_LINK.test(line);
  const names = (line: string) => roster.some((person) => mentions(line, person));

  // "Playing with Sana" has a name, but it isn't an entry in a list of links.
  if (lineHintsAtCollab(raw[at]) || saysOccasion(raw[at])) {
    return { reason: 'block-is-guest-list' };
  }
  const viewBelow = raw.slice(at, at + 1 + VIDEO_LINK_LINES).some((line) => VIDEO_LINK.test(line));
  const mates = matesList(raw, at, mate, hostId, roster);
  if (mates) {
    const top = topOfMatesList(raw, mates.start, hostId, roster, isRepeatedLine);
    if (top !== null) {
      return viewBelow ? { reason: 'description-names-them' } : { start: top, end: mates.end };
    }
  }

  let heading = at - 1;
  while (heading >= 0 && (isLink(raw[heading]) || names(raw[heading]))) {
    if (lineHintsAtCollab(raw[heading]) || saysOccasion(raw[heading])) {
      return { reason: 'block-is-guest-list' };
    }
    heading -= 1;
  }
  if (heading < 0) return notLinks('no-heading');
  const doubt = headingDoubt(raw[heading]);
  if (doubt) return notLinks(mates ? 'mates-heading' : doubt);

  // This person's own links: up to the next name, or the first line that isn't a link.
  let end = at;
  while (
    end + 1 < raw.length &&
    isLink(raw[end + 1]) &&
    !roster.some((person) => person.id !== mate.id && mentions(raw[end + 1], person))
  ) {
    end += 1;
  }
  const own = raw.slice(at, end + 1);
  if (viewBelow) return { reason: 'description-names-them' };
  if (!own.some((line) => linksTo(line, mate))) return notLinks('no-profile-link');
  if (hasPeopleAbove(raw, heading, hostId, roster, isRepeatedLine)) return notLinks('people-above');
  return { start: Math.max(0, heading - 1), end };
}

/** So many different generation-mates in a row are a list of the generation. */
export const MIN_MATES_IN_ROW = 4;
/** A link and nothing else but the name of its platform, such as `[YouTube] https://…`. */
const ONLY_LINK =
  /^[^\p{L}\p{N}]*(?:(?:youtube|twitter|x|instagram|tiktok|facebook|twitch)[^\p{L}\p{N}]+)?https?:\/\/\S+\s*$/iu;
const TWITTER_HOST = /^(?:(?:www|m|mobile)\.)?(?:twitter|x)\.com$/;

/** The one address in such a line, whole: another one can hide in its query. */
const urlOf = (line: string): string => /https?:\/\/\S+/i.exec(line)?.[0] ?? '';
const isTwitterLink = (line: string): boolean =>
  TWITTER_HOST.test(URL.parse(urlOf(line))?.hostname ?? '');

/**
 * The list of links that a host has of their whole generation, known by its shape: at
 * least four different mates in a row, each a bare name and then only links, one of them
 * to that person's own Twitter. Four guests would also look like this, so the caller needs
 * `topOfMatesList` and the same lines in enough other videos. `null` when this person's
 * line isn't in such a list.
 */
function matesList(
  raw: readonly string[],
  at: number,
  mate: RosterTalent,
  hostId: string,
  roster: readonly RosterTalent[],
): Run | null {
  const generation = roster.find(({ id }) => id === hostId)?.generation;
  const members = roster.filter((person) => person.generation === generation);
  const entryAt = (start: number): { id: string; end: number } | null => {
    const who = start < raw.length && members.find((person) => isBareName(raw[start], person));
    if (!who || lineHintsAtCollab(raw[start])) return null;
    let end = start;
    while (end + 1 < raw.length && ONLY_LINK.test(raw[end + 1])) end += 1;
    const links = raw.slice(start + 1, end + 1);
    const twitter = links.filter(isTwitterLink);
    const isTheirs = twitter.length > 0 && twitter.every((line) => isPageOf(urlOf(line), who));
    return isTheirs && !links.some((line) => VIDEO_LINK.test(line)) ? { id: who.id, end } : null;
  };

  for (let start = 0; start <= at; start += 1) {
    const ids: string[] = [];
    let owner: string | null = null;
    let end = start - 1;
    for (let entry = entryAt(start); entry; entry = entryAt(end + 1)) {
      if (end < at && at <= entry.end) owner = entry.id;
      ids.push(entry.id);
      end = entry.end;
    }
    if (ids.length === 0) continue;
    const mates = ids.filter((id) => id !== hostId);
    if (owner === mate.id && new Set(ids).size === ids.length && mates.length >= MIN_MATES_IN_ROW) {
      return { start, end };
    }
    // The next look starts below this row, so a part of a refused one never counts.
    start = end;
  }
  return null;
}

/**
 * The first line above such a list that must be repeated with it, or `null` when that part
 * may be about guests. What a host writes above it is a heading of only the platform, a
 * link to their own page there, and often their bare "@name". The text above the heading
 * must not be about people either: "Playing with", a row of emoji, then "Twitter".
 */
function topOfMatesList(
  raw: readonly string[],
  start: number,
  hostId: string,
  roster: readonly RosterTalent[],
  isRepeatedLine: (at: number) => boolean,
): number | null {
  const host = roster.find(({ id }) => id === hostId);
  if (!host) return null;
  const heading = pastLinks(raw, start - 1, host);
  if (heading < 0 || !isPlatformHeading(raw[heading])) return null;
  // Every Twitter link in between must be the host's, and there must be one.
  const twitter = raw.slice(heading + 1, start).filter(isTwitterLink);
  if (twitter.length === 0 || !twitter.every((line) => isPageOf(urlOf(line), host))) return null;

  if (hasPeopleAbove(raw, heading, hostId, roster, isRepeatedLine)) return null;
  return Math.max(0, heading - 1);
}

/** The next line up that is neither only a link nor the bare handle of the host. */
function pastLinks(raw: readonly string[], from: number, host: RosterTalent): number {
  const isHandle = (line: string) => /^\s*@/.test(line) && isOwn(line.trim(), host);
  let at = from;
  while (at >= 0 && (ONLY_LINK.test(raw[at]) || isHandle(raw[at]))) at -= 1;
  return at;
}

/**
 * Whether the text above that heading may be about people. It reads up to the fourth
 * repeated line. Lines of only this video don't use up that number, but they count just
 * the same: "Starring:" can be new above a heading and a list that never change.
 */
function hasPeopleAbove(
  raw: readonly string[],
  heading: number,
  hostId: string,
  roster: readonly RosterTalent[],
  isRepeatedLine: (at: number) => boolean,
): boolean {
  const host = roster.find(({ id }) => id === hostId);
  if (!host) return true;
  let left = LINES_ABOVE_HEADING;
  let at = pastLinks(raw, heading - 1, host);
  for (; at >= 0 && left > 0; at = pastLinks(raw, at - 1, host)) {
    const line = raw[at];
    if (!/[\p{L}\p{N}×✕╳✗]/u.test(line)) continue;
    if (introducesPeople(line)) return true;
    if (roster.some((person) => person.id !== hostId && mentions(line, person))) return true;
    if (isRepeatedLine(at)) left -= 1;
  }
  return false;
}

/** The longest stretch around both places where the two texts have the same lines. */
function runAround(a: readonly string[], i: number, b: readonly string[], j: number): Run {
  let up = 0;
  while (i - up > 0 && j - up > 0 && a[i - up - 1] === b[j - up - 1]) up += 1;
  let down = 0;
  while (
    i + down < a.length - 1 &&
    j + down < b.length - 1 &&
    a[i + down + 1] === b[j + down + 1]
  ) {
    down += 1;
  }
  return { start: i - up, end: i + down };
}

/** The host's stored generation-mates on this video: the only people it decides about. */
export function matesOn(
  stream: Pick<SavedStream, 'hostId' | 'participantIds'>,
  roster: readonly RosterTalent[],
): RosterTalent[] {
  const generation = roster.find(({ id }) => id === stream.hostId)?.generation;
  if (!generation) return [];
  return roster.filter(
    ({ id, generation: own }) =>
      own === generation && id !== stream.hostId && stream.participantIds.includes(id),
  );
}

export const hasNicknames = (talentId: string): boolean => Object.hasOwn(NICKNAMES, talentId);

/** Whether Gemini's answer has this person, also when it wrote a name instead of the id. */
export const answerNames = (answer: readonly string[], mate: NamedTalent): boolean =>
  answer.some((entry) => entry === mate.id || mentions(entry, mate) || namesGroup(entry));

/**
 * Whether an answer can show that someone is missing from it. The prompt asks for the
 * host and for ids on the roster only, so an answer without either wasn't a careful one.
 */
export const isSoundAnswer = (
  answer: readonly string[],
  hostId: string,
  roster: readonly NamedTalent[],
): boolean => answer.includes(hostId) && answer.every((id) => roster.some((p) => p.id === id));

// ---- The owner's list of videos ------------------------------------------------------

/**
 * One video id a line. The first `#` starts a comment, because no id has one. Anything
 * else stops it, with the numbers of the lines and not their text: it could be the wrong
 * file, with a secret in it.
 */
export function parseVideoList(text: string): string[] {
  const lineOf = new Map<string, number>();
  const problems: string[] = [];
  for (const [i, line] of text.split(/\r?\n/).entries()) {
    const id = line.replace(/#.*$/, '').trim();
    if (id === '') continue;
    const first = lineOf.get(id);
    if (!/^[\w-]{11}$/.test(id)) problems.push(`line ${i + 1} is not a video id`);
    else if (first !== undefined) problems.push(`line ${i + 1} is the same as line ${first}`);
    else lineOf.set(id, i + 1);
  }
  if (problems.length > 0) {
    const more = problems.length > 20 ? `; and ${problems.length - 20} more` : '';
    throw new Error(`Check the list of videos: ${problems.slice(0, 20).join('; ')}${more}.`);
  }
  if (lineOf.size === 0) throw new Error('The list of videos has no video in it.');
  return [...lineOf.keys()];
}

/** Why a video on the list isn't in the plan. */
export const LEFT_OUT = {
  missing: 'データベースにない',
  'own-video': '佐命自身の動画',
  'too-early': `${AFTER_GRADUATION.lastDay}以前の動画`,
  'not-on-it': '佐命はもう参加者ではない',
} as const;

export interface ListResult {
  decisions: Decision[];
  leftOut: Array<{ id: string; why: keyof typeof LEFT_OUT; stream?: SavedStream }>;
  /** Later videos of others that still have her, but aren't on the list. */
  notListed: SavedStream[];
}

/**
 * Take the person of `AFTER_GRADUATION`, and nobody else, off the listed videos. `streams`
 * has the listed videos that exist, and all others that may have her after that day.
 */
export function decideFromList(
  ids: readonly string[],
  streams: readonly SavedStream[],
): ListResult {
  const { talentId } = AFTER_GRADUATION;
  const problemOf = (stream: SavedStream): keyof typeof LEFT_OUT | null => {
    if (stream.hostId === talentId) return 'own-video';
    if (!isAfterGraduation(talentId, stream.startedAt)) return 'too-early';
    return stream.participantIds.includes(talentId) ? null : 'not-on-it';
  };
  const found = new Map(streams.map((stream) => [stream.id, stream]));
  const decisions: Decision[] = [];
  const leftOut: ListResult['leftOut'] = [];
  for (const id of ids) {
    const stream = found.get(id);
    const why = stream ? problemOf(stream) : 'missing';
    if (!stream || why) {
      leftOut.push({ id, why: why ?? 'missing', stream });
      continue;
    }
    const { title, startedAt, hostId } = stream;
    const about = { streamId: id, title, startedAt, hostId, talentId };
    decisions.push({ ...about, reason: 'on-owner-list', note: '' });
  }
  const listed = new Set(ids);
  const notListed = streams.filter((s) => !listed.has(s.id) && problemOf(s) === null);
  return { decisions, leftOut, notListed };
}

/** What the plan doesn't have, for the screen and the owner's list: one line a video. */
export function listReport(
  { leftOut, notListed }: ListResult,
  roster: readonly RosterTalent[],
): string[] {
  const line = (id: string, stream?: SavedStream): string =>
    [
      id,
      ...(stream
        ? [
            DAY_IN_JAPAN.format(new Date(stream.startedAt)),
            labelOf(stream.hostId, roster),
            stream.title.replace(/\s+/g, ' '),
          ]
        : []),
    ].join('  ');
  return [
    `■ 一覧にあるが、計画に入れなかった動画（${leftOut.length}本）`,
    ...(Object.keys(LEFT_OUT) as Array<keyof typeof LEFT_OUT>).flatMap((why) => {
      const mine = leftOut.filter((video) => video.why === why);
      if (mine.length === 0) return [];
      return [
        `${LEFT_OUT[why]}: ${mine.length}本`,
        ...mine.map(({ id, stream }) => `  ${line(id, stream)}`),
      ];
    }),
    '',
    `■ 佐命が残っていて、一覧にない動画（${notListed.length}本。変えない）`,
    ...notListed.map((stream) => `  ${line(stream.id, stream)}`),
  ];
}

// ---- The plan -----------------------------------------------------------------------

const without = (before: Credits, removed: readonly string[]): Credits => {
  const participantIds = before.participantIds.filter((id) => !removed.includes(id));
  return {
    hostId: before.hostId,
    // With others left, whatever the kind was isn't this tool's to correct.
    kind: participantIds.some((id) => id !== before.hostId) ? before.kind : 'solo',
    participantIds,
  };
};

/**
 * The saved description at the preview, as a fingerprint: it was part of the evidence, so
 * a video whose description changed since must be looked at again.
 */
export const descriptionHash = (description: string | null): string =>
  fingerprint(JSON.stringify(description));

/**
 * One change per video, from the people to remove. It can only take people out. `links` are
 * from `preview`; without those of a video its plan is refused, except the owner's list.
 */
export function planMateRepairs(
  streams: readonly SavedStream[],
  decisions: readonly Decision[],
  links: ReadonlyMap<string, string[]>,
): MateRepair[] {
  return streams.flatMap((stream) => {
    const { id, title, description, startedAt, hostId, kind, participantIds } = stream;
    const removed = decisions
      .filter((d) => d.streamId === id && REASONS[d.reason].outcome === 'remove')
      .map((d) => d.talentId);
    if (removed.length === 0) return [];
    const before: Credits = { hostId, kind, participantIds };
    const after = without(before, removed);
    const hash = descriptionHash(description);
    const change = { streamId: id, title, startedAt, before, after, added: [], removed };
    const durationMin = stream.durationMin ?? null;
    const linked = links.get(id);
    return [
      { ...change, descriptionHash: hash, durationMin, ...(linked && { linkedVideoIds: linked }) },
    ];
  });
}

export interface Veto {
  streamId: string;
  /** `null`: everyone on the video stays. */
  talentId: string | null;
}

/** One veto a line: a video id, or a video id and a talent id. `#` starts a comment. */
export function parseVetoes(text: string): Veto[] {
  return text.split(/\r?\n/).flatMap((line, i) => {
    const words = line
      .replace(/(^|\s)#.*$/, '')
      .trim()
      .split(/[\s,+]+/)
      .filter(Boolean);
    if (words.length === 0) return [];
    if (words.length > 2) {
      throw new Error(
        `Line ${i + 1} of the veto list must be a video id, or a video id and one talent.`,
      );
    }
    return [{ streamId: words[0], talentId: words[1] ?? null }];
  });
}

/**
 * The plan without what the owner vetoed. A veto that matches nothing is an error: it is
 * probably a typing mistake, and ignoring it would remove someone the owner wants to keep.
 */
export function applyVetoes(repairs: readonly MateRepair[], vetoes: readonly Veto[]): MateRepair[] {
  const unmatched = vetoes.filter(
    ({ streamId, talentId }) =>
      !repairs.some(
        (r) => r.streamId === streamId && (talentId === null || r.removed.includes(talentId)),
      ),
  );
  if (unmatched.length > 0) {
    const list = unmatched.map((v) => [v.streamId, v.talentId].filter(Boolean).join(' '));
    throw new Error(`The plan has no such removal, so check the veto list: ${list.join('; ')}`);
  }
  return repairs.flatMap((repair) => {
    const mine = vetoes.filter(({ streamId }) => streamId === repair.streamId);
    const removed = repair.removed.filter(
      (id) => !mine.some(({ talentId }) => talentId === null || talentId === id),
    );
    if (removed.length === 0) return [];
    return [{ ...repair, after: without(repair.before, removed), removed }];
  });
}

/** Where the approved changes stand against the database now. */
export function compareWithNow(
  repairs: readonly MateRepair[],
  now: ReadonlyArray<
    Pick<SavedStream, 'id' | 'title' | 'description' | 'startedAt' | 'durationMin'> & Credits
  >,
): { changed: string[]; done: string[] } {
  const rows = new Map(now.map((row) => [row.id, row]));
  const changed: string[] = [];
  const done: string[] = [];
  for (const repair of repairs) {
    const { streamId, title, startedAt, durationMin, before, after } = repair;
    const row = rows.get(streamId);
    if (row && sameCredits(row, after)) done.push(streamId);
    else if (
      !row ||
      row.title !== title ||
      row.startedAt !== startedAt ||
      (row.durationMin ?? null) !== durationMin ||
      descriptionHash(row.description) !== repair.descriptionHash ||
      !sameCredits(row, before)
    ) {
      changed.push(streamId);
    }
  }
  return { changed, done };
}

// ---- The files ----------------------------------------------------------------------

export type RunMode = 'preview' | 'apply' | 'revert';

export interface MateRecord {
  tool: typeof TOOL;
  /** See {@link RULES_VERSION}. */
  rules: number;
  /** See {@link recordId}. The owner's list has it too. */
  id: string;
  mode: RunMode;
  /** False when a limit stopped the preview. Such a file can never be applied. */
  complete: boolean;
  /** See {@link targetKey}. */
  target: string;
  createdAt: string;
  /** The database and the tables themselves, as Postgres names them. */
  tables: string;
  /**
   * The Postgres transaction that wrote. The file is saved before the writes, and never
   * touched again. Whether they were committed is in the database: see `revertRun`.
   */
  transaction: string | null;
  /** Which file this run applied or reverted, or the owner's list that a plan is from. */
  source: string | null;
  /** Which talent and days a preview was about: see `windowLabel`. Older files lack it. */
  window?: string;
  repairs: MateRepair[];
  decisions: Decision[];
}

export const TOOL = 'repair-phantom-mates';

/**
 * Raise this whenever the rules change. A plan made with other rules can't be applied: it
 * could remove someone whom the rules keep now. Files without it are from the first rules.
 */
export const RULES_VERSION = 8;

/** A short fingerprint. Files and output get shared, so they never have the text itself. */
export const fingerprint = (text: string): string =>
  createHash('sha256').update(text).digest('hex').slice(0, 16);

/** Ties the list the owner read to the plan, and shows when a file was changed since. */
export const recordId = ({ id: _, ...content }: MateRecord): string =>
  fingerprint(JSON.stringify(content));

export function newRecord(content: Omit<MateRecord, 'id' | 'tool' | 'rules'>): MateRecord {
  const record: MateRecord = { tool: TOOL, rules: RULES_VERSION, id: '', ...content };
  return { ...record, id: recordId(record) };
}

const isStrings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');

const isCredits = (value: unknown): value is Credits => {
  const credits = value as Credits | null;
  return (
    typeof credits?.hostId === 'string' &&
    (credits.kind === 'solo' || credits.kind === 'collab') &&
    isStrings(credits.participantIds)
  );
};

/** A change that only takes people out, never the host, and says so consistently. */
const isRemoval = (repair: MateRepair | null): boolean =>
  typeof repair?.streamId === 'string' &&
  typeof repair.title === 'string' &&
  typeof repair.descriptionHash === 'string' &&
  isCredits(repair.before) &&
  isCredits(repair.after) &&
  isStrings(repair.added) &&
  isStrings(repair.removed) &&
  repair.added.length === 0 &&
  repair.removed.length > 0 &&
  repair.removed.every(
    (id) => id !== repair.before.hostId && repair.before.participantIds.includes(id),
  ) &&
  sameCredits(repair.after, without(repair.before, repair.removed));

/** Whether the changes are exactly the removals that the owner's list is made from. */
function followsDecisions({ decisions, repairs }: MateRecord): boolean {
  if (!Array.isArray(decisions)) return false;
  const pair = (...parts: string[]) => JSON.stringify(parts);
  const about = decisions.map((d) => pair(d?.streamId, d?.talentId));
  if (new Set(about).size !== about.length) return false;
  if (!decisions.every((d) => Object.hasOwn(REASONS, d.reason))) return false;
  const reviewed = decisions
    .filter((d) => REASONS[d.reason].outcome === 'remove')
    .map((d) => pair(d.streamId, d.talentId, d.hostId, d.title, d.startedAt));
  const planned = repairs.flatMap((r) =>
    r.removed.map((id) => pair(r.streamId, id, r.before.hostId, r.title, r.startedAt ?? '')),
  );
  return (
    planned.length === reviewed.length &&
    new Set(planned).size === planned.length &&
    planned.every((key) => reviewed.includes(key))
  );
}

/** Whether the plan is from `--preview-list`. A plan never mixes both kinds. */
export const isFromList = ({ decisions }: Pick<MateRecord, 'decisions'>): boolean =>
  decisions.some(({ reason }) => reason === 'on-owner-list');

/** Whether `--apply` can check it: the length, and the links unless no rule was used (#663). */
const isCheckable = ({ durationMin, linkedVideoIds: ids }: MateRepair, listed: boolean): boolean =>
  (durationMin === null || Number.isFinite(durationMin)) &&
  (listed || (isStrings(ids) && ids.every((id) => /^[\w-]{11}$/.test(id))));

/** The owner's list only speaks for one person, after her last day. An edited plan too. */
const isListReasonAllowed = ({ reason, talentId, hostId, startedAt }: Decision): boolean =>
  reason !== 'on-owner-list' || (talentId !== hostId && isAfterGraduation(talentId, startedAt));

/**
 * Read a file of this tool. Refuses another kind of run, another database and a partial one.
 * `target` is only `null` where no database is used.
 */
export function parseMateRecord(text: string, mode: RunMode, target: string | null): MateRecord {
  let record: MateRecord | null = null;
  try {
    record = JSON.parse(text) as MateRecord | null;
  } catch {
    // Not the original error, because its message can quote the file.
  }
  if (record?.tool !== TOOL || !Array.isArray(record.repairs)) {
    throw new Error(`This is not a file of ${TOOL}.ts.`);
  }
  if (record.mode !== mode) {
    throw new Error(`This is the file of a run in "${record.mode}" mode; it must be "${mode}".`);
  }
  if (record.complete !== true) {
    throw new Error('This preview stopped before the end, so it can not be applied.');
  }
  // Only for plans: a run can always be undone, whatever its rules were.
  if (mode === 'preview' && record.rules !== RULES_VERSION) {
    throw new Error('This plan was made with other rules. Do another preview.');
  }
  if (target !== null && record.target !== target)
    throw new Error('This file is for another database.');
  const ids = record.repairs.map((repair) => repair?.streamId);
  if (!record.repairs.every(isRemoval) || new Set(ids).size !== ids.length) {
    throw new Error('This file has a change that is not a plain removal. Was it edited?');
  }
  if (mode === 'preview' && !followsDecisions(record)) {
    throw new Error("The changes in this file aren't the ones in its reviewed list.");
  }
  if (mode === 'preview' && !record.decisions.every(isListReasonAllowed)) {
    throw new Error("The owner's list is not a reason for this person or this video.");
  }
  const listed = isFromList(record);
  if (mode === 'preview' && !record.repairs.every((repair) => isCheckable(repair, listed))) {
    throw new Error('This plan lacks the length or the linked videos. Do another preview.');
  }
  const reasons = record.decisions
    .map(({ reason }) => reason)
    .filter((reason) => REASONS[reason].outcome === 'remove');
  if (mode === 'preview' && new Set(reasons).size > 1) {
    throw new Error("This plan mixes the owner's list with other reasons. Was it edited?");
  }
  if (mode === 'apply' && !/^\d+$/.test(String(record.transaction))) {
    throw new Error('This file does not say which transaction wrote it.');
  }
  if (record.id !== recordId(record)) throw new Error('This file was edited after the run.');
  return record;
}

// ---- The owner's list ---------------------------------------------------------------

/** How many videos that stay as they are the list shows. */
export const EXAMPLES = 20;

export function countReasons(decisions: readonly Decision[]): Array<[Reason, number]> {
  return (Object.keys(REASONS) as Reason[])
    .map((reason): [Reason, number] => [
      reason,
      decisions.filter((d) => d.reason === reason).length,
    ])
    .filter(([, count]) => count > 0);
}

/** The finer causes of one reason, the most common first. */
export function countDetails(
  decisions: readonly Decision[],
  reason: Reason,
): Array<[string, number]> {
  const counts = new Map<string, number>();
  for (const { detail } of decisions.filter((d) => d.reason === reason)) {
    if (detail) counts.set(detail, (counts.get(detail) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]);
}

/** Some of each reason in turn, so that a common one doesn't fill the list. */
export function pickExamples(decisions: readonly Decision[], limit = EXAMPLES): Decision[] {
  const groups = countReasons(decisions)
    .filter(([reason]) => ['kept', 'unclear'].includes(REASONS[reason].outcome))
    .map(([reason]) => decisions.filter((d) => d.reason === reason));
  const picked: Decision[] = [];
  for (let i = 0; picked.length < limit && groups.some((group) => i < group.length); i += 1) {
    for (const group of groups) {
      if (i < group.length && picked.length < limit) picked.push(group[i]);
    }
  }
  return picked;
}

export const DAY_IN_JAPAN = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' });

export const labelOf = (id: string, roster: readonly RosterTalent[]): string => {
  const talent = roster.find((person) => person.id === id);
  return `${talent?.nameJp ?? talent?.name ?? id}（${id}）`;
};

/**
 * The list the owner reads: plain text, with no description and no database host in it.
 * `rest` is what it says about the videos that stay as they are, instead of examples.
 */
export function ownerList(
  {
    id,
    complete,
    decisions,
    repairs,
  }: Pick<MateRecord, 'id' | 'complete' | 'decisions' | 'repairs'>,
  roster: readonly RosterTalent[],
  about: readonly string[],
  rest?: readonly string[],
): string {
  const nameOf = (id: string): string => labelOf(id, roster);
  const video = (d: Decision, n: number): string[] => [
    `${n}. ${d.title.replace(/\s+/g, ' ')}`,
    `   日付: ${DAY_IN_JAPAN.format(new Date(d.startedAt))}`,
    `   URL: https://www.youtube.com/watch?v=${d.streamId}`,
    `   配信者: ${nameOf(d.hostId)}`,
  ];
  /** One video, with everyone who goes and everyone who stays. */
  const removal = ({ streamId, before, after, removed }: MateRepair, n: number): string[] => {
    const mine = removals.filter((d) => d.streamId === streamId);
    const stay = after.participantIds.filter((id) => id !== after.hostId);
    const alone = before.kind === 'collab' && after.kind === 'solo';
    const notes = [...new Set(mine.map(({ note }) => note))].filter(Boolean);
    const whose = (note: string): string =>
      mine
        .filter((d) => d.note === note)
        .map((d) => nameOf(d.talentId))
        .join('、');
    return [
      ...video(mine[0], n),
      `   外す人: ${removed.map(nameOf).join('、')}`,
      `   残る人: ${stay.length > 0 ? stay.map(nameOf).join('、') : '配信者だけ'}${alone ? '（1人の配信になる）' : ''}`,
      ...notes.map((note) => `   根拠${notes.length > 1 ? `（${whose(note)}）` : ''}: ${note}`),
      '',
    ];
  };
  const example = (d: Decision, n: number): string[] => [
    ...video(d, n),
    `   残す人: ${nameOf(d.talentId)}`,
    `   理由: ${REASONS[d.reason].text}${d.detail ? `（${d.detail}）` : ''}${d.note ? `。${d.note}` : ''}`,
    '',
  ];
  const removals = decisions.filter((d) => REASONS[d.reason].outcome === 'remove');
  const examples = pickExamples(decisions);
  const toSolo = repairs.filter(
    (r) => r.before.kind === 'collab' && r.after.kind === 'solo',
  ).length;
  return [
    '間違って登録された同期の、直す前の確認（#336）',
    ...(complete
      ? []
      : ['', '※ 途中で止まった結果です。すべては調べていません。この結果は書き込みに使えません。']),
    '',
    `計画の番号: ${id}`,
    ...about,
    `外す: ${removals.length}件（動画 ${repairs.length}本。そのうち1人の配信になる動画 ${toSolo}本）`,
    '',
    '■ 理由ごとの件数（1件は、1本の動画の1人）',
    ...countReasons(decisions).flatMap(([reason, count]) => [
      `${count}件: ${REASONS[reason].text}`,
      ...countDetails(decisions, reason).map(([detail, n]) => `    うち${n}件: ${detail}`),
    ]),
    '',
    `■ 外す人（動画 ${repairs.length}本、${removals.length}件）`,
    // With nobody to remove, a reason would say something that never happened.
    removals.length > 0 ? `どれも: ${REASONS[removals[0].reason].text}` : 'なし',
    '',
    ...repairs.flatMap((r, i) => removal(r, i + 1)),
    ...(rest ?? [
      `■ 変えないものの例（${examples.length}件）`,
      '',
      ...examples.flatMap((d, i) => example(d, i + 1)),
    ]),
  ].join('\n');
}
