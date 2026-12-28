/**
 * The rules and the plans of `repair-phantom-mates.ts` (#336): which stored participants
 * are only there because their profile links are in the description. No I/O here.
 *
 * Someone is removed only when ALL of these hold; anything else leaves the video alone:
 *
 *   1. The title doesn't name them, and has no word for a group or a collab.
 *   2. The description doesn't name them, or only in a block of lines that the host
 *      repeats in other videos. No other line hints at a collab.
 *   3. Gemini leaves them out twice, reading the description. `_repair-phantom-mates-run`
 *      asks it, and only about people who passed 1 and 2.
 *
 * An earlier rule for new videos (#347) was dropped, because it also removed real guests.
 * This one needs all three, and a person reads the list before anything is written.
 */
import { createHash } from 'node:crypto';

import {
  lineHintsAtCollab,
  mentions,
  mentionsFullName,
  type NamedTalent,
  NICKNAMES,
  namesGroup,
  saysParticipation,
  titleHintsAtCollab,
} from './_phantom-mate-names';
import { type Credits, type SharedChannelRepair, sameCredits } from './_repair-shared-channel';

/** One change, with everything needed to undo it. `added` is always empty, except in a revert. */
export type MateRepair = SharedChannelRepair;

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
  'title-names-them': { outcome: 'kept', text: '題名に名前がある' },
  'title-names-other': { outcome: 'kept', text: '題名にほかのタレントの名前がある' },
  'title-collab-word': { outcome: 'kept', text: '題名に、グループやコラボを表す言葉がある' },
  'description-names-them': {
    outcome: 'kept',
    text: '説明文の、くり返しの定型文ではない所に名前がある',
  },
  'description-collab-word': {
    outcome: 'kept',
    text: '説明文の、定型文ではない所に、グループやコラボを表す言葉がある',
  },
  'block-is-guest-list': { outcome: 'kept', text: '定型文の中に、ゲストなどを表す見出しがある' },
  'gemini-names-them': { outcome: 'kept', text: 'Gemini が出演者に入れた' },
  'no-nicknames': { outcome: 'unclear', text: '愛称の一覧がまだない人' },
  'video-missing': { outcome: 'unclear', text: '動画が見つからない（削除、非公開など）' },
  'youtube-failed': { outcome: 'unclear', text: 'YouTube から動画の情報を取れなかった' },
  'other-channel': { outcome: 'unclear', text: '投稿したチャンネルが、登録された配信者と違う' },
  'not-finished': { outcome: 'unclear', text: '動画の長さが分からない' },
  'too-few-to-compare': {
    outcome: 'unclear',
    text: '名前が説明文にあるが、比べられる動画が少なく、定型文か分からない',
  },
  'block-heading-changes': {
    outcome: 'unclear',
    text: '名前のある定型文の、始まりの見出しが分からない',
  },
  'gemini-blocked': {
    outcome: 'unclear',
    text: 'Gemini が説明文つきの質問に答えなかった（ブロック、または使えない答え）',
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
  /** Numbers only, such as how many videos repeat the block. Never a description. */
  note: string;
}

// ---- 1. The title -------------------------------------------------------------------

/** Why the title keeps this person, or `null`. */
export function titleSign(
  title: string,
  mate: NamedTalent,
  hostId: string,
  roster: readonly RosterTalent[],
): Reason | null {
  if (mentions(title, mate)) return 'title-names-them';
  if (titleHintsAtCollab(title)) return 'title-collab-word';
  const generation = roster.find(({ id }) => id === hostId)?.generation;
  const others = roster.filter(({ id }) => id !== hostId && id !== mate.id);
  const named = others.some((other) =>
    other.generation === generation ? mentions(title, other) : mentionsFullName(title, other),
  );
  return named ? 'title-names-other' : null;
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
/** The lines around the name, the name included, that must be exactly the same. */
export const MIN_BLOCK_LINES = 3;
/** A link to a video this close below a name can be that person's view of the stream. */
const VIDEO_LINK_LINES = 4;

const VIDEO_LINK = /youtu\.be\/|youtube\.com\/(?:watch|live\/|shorts\/)/i;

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

const DAY_MS = 86_400_000;

/** Whether these are enough of the compared videos, over enough days. */
function isRepeated(found: readonly ComparedVideo[], compared: number): boolean {
  if (found.length < MIN_REPEATS || found.length < compared * MIN_REPEAT_SHARE) return false;
  const times = found.map(({ startedAt }) => Date.parse(startedAt));
  return Math.max(...times) - Math.min(...times) >= MIN_REPEAT_DAYS * DAY_MS;
}

export type DescriptionSign = { reason: Reason | null; note: string };

/**
 * Why the description keeps this person, or `null` for no reason.
 *
 * Each line with their name must be in a run of lines that is exactly the same in enough
 * of the host's other videos. That run must also begin with a line that names nobody of
 * the generation: if it begins with a name, the heading above it is different each time,
 * and may say "Tonight's guests". Every line that isn't repeated is searched for words
 * for a group or a collab, wherever it is.
 */
export function descriptionSign(
  video: ComparedVideo,
  mate: NamedTalent,
  mates: readonly NamedTalent[],
  others: readonly ComparedVideo[],
): DescriptionSign {
  const time = Date.parse(video.startedAt);
  const near = others
    .filter((other) => other.id !== video.id && other.description.trim() !== '')
    .sort(
      (a, b) =>
        Math.abs(Date.parse(a.startedAt) - time) - Math.abs(Date.parse(b.startedAt) - time) ||
        (a.id < b.id ? -1 : 1),
    )
    .slice(0, COMPARE_WITH)
    .map((other) => ({ video: other, lines: linesOf(other.description) }));

  const { raw, key } = linesOf(video.description);
  const repeated = key.map((line) =>
    isRepeated(
      near.filter(({ lines }) => lines.key.includes(line)).map((other) => other.video),
      near.length,
    ),
  );
  const named = raw.flatMap((line, i) => (mentions(line, mate) ? [i] : []));
  const compared = `比べた動画 ${near.length}本`;

  // Without a comparison every line looks new, so say that first.
  if (named.length > 0 && near.length < MIN_REPEATS) {
    return { reason: 'too-few-to-compare', note: compared };
  }
  if (raw.some((line, i) => !repeated[i] && !named.includes(i) && lineHintsAtCollab(line))) {
    return { reason: 'description-collab-word', note: compared };
  }
  if (named.length === 0) return { reason: null, note: '説明文に名前がない' };
  if (named.some((i) => !repeated[i])) return { reason: 'description-names-them', note: compared };

  let fewest = near.length;
  for (const at of named) {
    for (let i = at; i <= at + VIDEO_LINK_LINES && i < raw.length; i += 1) {
      if (!repeated[i] && VIDEO_LINK.test(raw[i])) {
        return { reason: 'description-names-them', note: compared };
      }
    }

    const same: ComparedVideo[] = [];
    let start = at;
    let headless = false;
    for (const { video: other, lines } of near) {
      const runs = lines.key.flatMap((line, i) =>
        line === key[at] ? [runAround(key, at, lines.key, i)] : [],
      );
      const run = runs.sort((a, b) => b.end - b.start - (a.end - a.start))[0];
      if (!run || run.end - run.start + 1 < MIN_BLOCK_LINES) continue;
      // The next line must be the same too: it is usually this person's first link.
      if (run.end === at && at < key.length - 1) continue;
      if (run.start === at || mates.some((person) => mentions(raw[run.start], person))) {
        headless = true;
        continue;
      }
      same.push(other);
      start = Math.min(start, run.start);
    }
    if (!isRepeated(same, near.length)) {
      return {
        reason: headless ? 'block-heading-changes' : 'description-names-them',
        note: compared,
      };
    }
    // A guest list that the host repeats is still a guest list.
    if (raw.slice(start, at + 1).some(saysParticipation)) {
      return { reason: 'block-is-guest-list', note: compared };
    }
    fewest = Math.min(fewest, same.length);
  }
  return {
    reason: null,
    note: `名前は定型文の中だけ（ほかの動画 ${near.length}本のうち ${fewest}本に同じ文）`,
  };
}

/** The longest stretch around both places where the two texts have the same lines. */
function runAround(a: readonly string[], i: number, b: readonly string[], j: number) {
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

// ---- The plan -----------------------------------------------------------------------

const without = (before: Credits, removed: readonly string[]): Credits => {
  const participantIds = before.participantIds.filter((id) => !removed.includes(id));
  return {
    hostId: before.hostId,
    kind: participantIds.some((id) => id !== before.hostId) ? 'collab' : 'solo',
    participantIds,
  };
};

/** One change per video, from the people to remove. It can only take people out. */
export function planMateRepairs(
  streams: readonly SavedStream[],
  decisions: readonly Decision[],
): MateRepair[] {
  return streams.flatMap(({ id, title, hostId, kind, participantIds }) => {
    const removed = decisions
      .filter((d) => d.streamId === id && REASONS[d.reason].outcome === 'remove')
      .map((d) => d.talentId);
    if (removed.length === 0) return [];
    const before: Credits = { hostId, kind, participantIds };
    return [{ streamId: id, title, before, after: without(before, removed), added: [], removed }];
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
  now: ReadonlyArray<Pick<SavedStream, 'id' | 'title'> & Credits>,
): { changed: string[]; done: string[] } {
  const rows = new Map(now.map((row) => [row.id, row]));
  const changed: string[] = [];
  const done: string[] = [];
  for (const { streamId, title, before, after } of repairs) {
    const row = rows.get(streamId);
    if (row && sameCredits(row, after)) done.push(streamId);
    else if (!row || row.title !== title || !sameCredits(row, before)) changed.push(streamId);
  }
  return { changed, done };
}

// ---- The files ----------------------------------------------------------------------

export type RunMode = 'preview' | 'apply' | 'revert';

export interface MateRecord {
  tool: typeof TOOL;
  mode: RunMode;
  /** False when a limit stopped the preview. Such a file can never be applied. */
  complete: boolean;
  /** See {@link targetKey}. */
  target: string;
  createdAt: string;
  /** False until the database has committed. */
  committed: boolean;
  /** Which file this run applied or reverted. */
  source: string | null;
  repairs: MateRepair[];
  decisions: Decision[];
}

export const TOOL = 'repair-phantom-mates';

/**
 * Tells one database from another without saying which it is: the files get shown to
 * people, and the host must not be in them.
 */
export const targetKey = (target: string): string =>
  createHash('sha256').update(target).digest('hex').slice(0, 16);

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

/** Read a file of this tool. Refuses another kind of run, another database and a partial one. */
export function parseMateRecord(text: string, mode: RunMode, target: string): MateRecord {
  const record = JSON.parse(text) as MateRecord | null;
  if (record?.tool !== TOOL || !Array.isArray(record.repairs)) {
    throw new Error(`This is not a file of ${TOOL}.ts.`);
  }
  if (record.mode !== mode) {
    throw new Error(`This is the file of a run in "${record.mode}" mode; it must be "${mode}".`);
  }
  if (record.complete !== true) {
    throw new Error('This preview stopped before the end, so it can not be applied.');
  }
  if (record.target !== target) throw new Error('This file is for another database.');
  const ids = record.repairs.map((repair) => repair?.streamId);
  if (!record.repairs.every(isRemoval) || new Set(ids).size !== ids.length) {
    throw new Error('This file has a change that is not a plain removal. Was it edited?');
  }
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

const DAY_IN_JAPAN = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' });

/** The list the owner reads: plain text, with no description and no database host in it. */
export function ownerList(
  { complete, decisions, repairs }: Pick<MateRecord, 'complete' | 'decisions' | 'repairs'>,
  roster: readonly RosterTalent[],
  about: readonly string[],
): string {
  const nameOf = (id: string): string => {
    const talent = roster.find((person) => person.id === id);
    return `${talent?.nameJp ?? talent?.name ?? id}（${id}）`;
  };
  const entry = (d: Decision, n: number, who: string): string[] => [
    `${n}. ${d.title.replace(/\s+/g, ' ')}`,
    `   日付: ${DAY_IN_JAPAN.format(new Date(d.startedAt))}`,
    `   URL: https://www.youtube.com/watch?v=${d.streamId}`,
    `   配信者: ${nameOf(d.hostId)}`,
    `   ${who}: ${nameOf(d.talentId)}`,
    `   理由: ${REASONS[d.reason].text}${d.note ? `。${d.note}` : ''}`,
    '',
  ];
  const removals = decisions.filter((d) => REASONS[d.reason].outcome === 'remove');
  const examples = pickExamples(decisions);
  const toSolo = repairs.filter((r) => r.before.kind !== r.after.kind).length;
  return [
    '間違って登録された同期の、直す前の確認（#336）',
    ...(complete
      ? []
      : ['', '※ 途中で止まった結果です。すべては調べていません。この結果は書き込みに使えません。']),
    '',
    ...about,
    `外す: ${removals.length}件（動画 ${repairs.length}本。そのうち1人の配信になる動画 ${toSolo}本）`,
    '',
    '■ 理由ごとの件数（1件は、1本の動画の1人）',
    ...countReasons(decisions).map(([reason, count]) => `${count}件: ${REASONS[reason].text}`),
    '',
    `■ 外す人（${removals.length}件）`,
    '',
    ...removals.flatMap((d, i) => entry(d, i + 1, '外す人')),
    `■ 変えないものの例（${examples.length}件）`,
    '',
    ...examples.flatMap((d, i) => entry(d, i + 1, '残す人')),
  ].join('\n');
}
