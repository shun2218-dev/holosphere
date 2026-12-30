/**
 * What a talent's own channel did while someone else's video ran (#336): a guest often
 * streams the same event from their side. It can only keep people. No overlap, or one with
 * something else, never removes anyone, and is only shown. No I/O here.
 *
 * Who is stored as a participant of their own video is never used: that has the same error.
 * Only the two owners of the shared channel are, to tell whose video it is (#663).
 */
import { isOwnVideo } from '@/data/shared-channel';

import { mentions, ownTitleHintsAtCollab } from './_phantom-mate-names';
import {
  type ComparedVideo,
  DAY_MS,
  namedWhere,
  REASONS,
  type Reason,
  type RosterTalent,
  type SavedStream,
} from './_repair-phantom-mates';

/** A saved video on the channel of a possible guest. */
export interface OwnVideo {
  id: string;
  hostId: string;
  /** Only read for whose video it is: a video of both owners has the first one as its host. */
  participantIds: string[];
  title: string;
  description: string | null;
  /** ISO-8601. Uploads have the time of publishing here, not of the event. */
  startedAt: string;
  durationMin: number | null;
}

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
/** Guests start early or late, and a saved start can be rounded or that of publishing. */
export const NEAR_MS = HOUR_MS;
/** A video without a length may have run for this long, the most YouTube archives. */
export const UNKNOWN_LENGTH_MS = 12 * HOUR_MS;
/** Midnight sharp, in UTC or Japan, is probably only a date. */
const DATE_ONLY_MS = 24 * HOUR_MS;
/**
 * Their descriptions are only compared within so many days. So what a sign says depends on
 * the videos around it, and not on which others were read: `--apply` reads fewer.
 */
const COMPARE_DAYS = 60;
/** So many days around the videos of the hosts must be read for `overlapSigns`. */
export const OWN_VIDEO_DAYS = COMPARE_DAYS + 5;

interface Span {
  start: number;
  end: number;
  /** How far off the start may be. */
  slack: number;
  exact: boolean;
}

function spanOf({ startedAt, durationMin }: Pick<OwnVideo, 'startedAt' | 'durationMin'>): Span {
  const start = Date.parse(startedAt);
  const hasLength = typeof durationMin === 'number' && durationMin > 0;
  const onTheHour = start % HOUR_MS === 0;
  const hour = new Date(start).getUTCHours();
  const dateOnly = onTheHour && (hour === 0 || hour === 15);
  return {
    start,
    end: start + (hasLength ? durationMin * MINUTE_MS : UNKNOWN_LENGTH_MS),
    slack: dateOnly ? DATE_ONLY_MS : NEAR_MS,
    exact: hasLength && !onTheHour,
  };
}

/**
 * `overlap`: both ran at the same time. `maybe`: they may have, but a length or a start
 * isn't known well enough. `near`: they didn't, but at most an hour lay between them.
 */
export type Timing = 'overlap' | 'maybe' | 'near';

export function timingOf(
  a: Pick<OwnVideo, 'startedAt' | 'durationMin'>,
  b: Pick<OwnVideo, 'startedAt' | 'durationMin'>,
): { timing: Timing; minutes: number } | null {
  const [x, y] = [spanOf(a), spanOf(b)];
  const shared = Math.min(x.end, y.end) - Math.max(x.start, y.start);
  // Also for a date that can't be read: every comparison with NaN is false.
  if (!(shared >= -Math.max(x.slack, y.slack))) return null;
  if (!x.exact || !y.exact) return { timing: 'maybe', minutes: 0 };
  return shared > 0
    ? { timing: 'overlap', minutes: Math.round(shared / MINUTE_MS) }
    : { timing: 'near', minutes: 0 };
}

const BRACKETS = /[【[≪《〈「『(]([^【】[\]≪≫《》〈〉「」『』()]+)[】\]≫》〉」』)]/g;
/** What many streams have in brackets, whatever they are about. */
const GENERIC =
  /^(?:(?:just )?chatting|chat|zatsudan|雑談|free ?talk|talk|karaoke|singing|歌枠|unarchived|no archive|endurance|耐久|stream|live|game|gaming|vod|(?:super ?chat|superchat|supa|donation)s? ?(?:reading)?|スパチャ読み|asmr|(?:members?|membership)(?: only)?|メン限|drawing|art|shorts?|cover|original(?: song)?|mv|eng?(?: sub)?|jp|id|new|vtuber|(?:holo(?:live|council|myth|pro)?|ホロライブ).*)$/;

const wordsOf = (text: string): string =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .join(' ');

/** What a title has in brackets, such as a game, without the number of the part. */
const topicsOf = (title: string): string[] =>
  [...title.normalize('NFKC').matchAll(BRACKETS)]
    .map(([, inside]) => wordsOf(inside).replace(/(?: (?:part|ep|episode|day))? ?\d+$/, ''))
    .filter((topic) => topic.length >= 3 && !GENERIC.test(topic));

/** Whether what one title has in brackets is in the other title too. */
export function sharesTopic(a: string, b: string): boolean {
  const has = (title: string, topic: string): boolean =>
    /^[a-z\d ]+$/.test(topic)
      ? ` ${wordsOf(title)} `.includes(` ${topic} `)
      : wordsOf(title).includes(topic);
  return topicsOf(a).some((topic) => has(b, topic)) || topicsOf(b).some((topic) => has(a, topic));
}

export interface OverlapSign {
  /** `null`: their own video is about something else, as far as we can tell. */
  reason: Extract<Reason, `overlap-${string}`> | null;
  /** What shows it, in words of our own. */
  detail?: string;
  own: OwnVideo;
  timing: Timing;
  /** How long both ran, or 0 when that isn't known. */
  minutes: number;
  /** The video is on the channel of another mate: see `overlapSigns`. */
  ofOther?: true;
}

/**
 * What is known of the video of the host. Its text can be both what we saved and what
 * YouTube says. Its times are the saved ones, which `--apply` reads again: the preview leaves
 * out every video where YouTube says something else.
 */
export interface HostVideo
  extends Pick<SavedStream, 'id' | 'hostId'>,
    Pick<OwnVideo, 'startedAt' | 'durationMin'> {
  titles: readonly string[];
  descriptions: ReadonlyArray<string | null>;
}

export const asHostVideo = (
  stream: Pick<
    SavedStream,
    'id' | 'hostId' | 'startedAt' | 'durationMin' | 'title' | 'description'
  >,
): HostVideo => ({
  id: stream.id,
  hostId: stream.hostId,
  startedAt: stream.startedAt,
  durationMin: stream.durationMin ?? null,
  titles: [stream.title],
  descriptions: [stream.description],
});

const STRENGTH = ['overlap-names-host', 'overlap-same-event', 'overlap-unclear', null] as const;

/**
 * The strongest sign from this person's own videos around that time, or `null` when they
 * had none. `ownVideos` can have those of others too, and should have enough of theirs from
 * the time around it: else nobody can tell their usual links from the rest of the text.
 */
export function overlapSign(
  video: HostVideo,
  mate: RosterTalent,
  roster: readonly RosterTalent[],
  ownVideos: readonly OwnVideo[],
): OverlapSign | null {
  const host = roster.find(({ id }) => id === video.hostId);
  if (!host) return null;
  const theirs = ownVideos.filter((own) => isOwnVideo(own, mate.id) && own.id !== video.id);
  const signs = theirs.flatMap((own): OverlapSign[] => {
    const when = timingOf(video, own);
    if (!when) return [];
    const found = evidence(video, host, own, when.timing, theirs);
    return (found.length > 0 ? found : [{ reason: null }]).map((e) => ({ ...e, own, ...when }));
  });
  const best = signs.sort((a, b) => rank(a) - rank(b) || b.minutes - a.minutes)[0];
  // One that was only near and is about something else says nothing at all.
  return best && (best.reason !== null || best.timing !== 'near') ? best : null;
}

/**
 * The sign for each of these mates. When the own video of one shows that they took part, the
 * video was a collab, and others may have been there too. So nobody else on it is removed,
 * just as when a title names someone.
 */
export function overlapSigns(
  video: HostVideo,
  mates: readonly RosterTalent[],
  roster: readonly RosterTalent[],
  ownVideos: readonly OwnVideo[],
): Map<string, OverlapSign | null> {
  const signs = new Map(mates.map((m) => [m.id, overlapSign(video, m, roster, ownVideos)]));
  const proof = [...signs.values()].find((sign) => sign && provesCollab(sign));
  if (!proof) return signs;
  return new Map(
    [...signs].map(([id, sign]) => [
      id,
      sign?.reason
        ? sign
        : {
            ...proof,
            reason: 'overlap-unclear',
            detail: 'ほかの同期の動画から、コラボだと分かる',
            ofOther: true,
          },
    ]),
  );
}

/** Whether it shows that they took part, and not only that they may have. */
export const provesCollab = ({ reason }: OverlapSign): boolean =>
  reason !== null && REASONS[reason].outcome === 'kept';

type Evidence = Pick<OverlapSign, 'reason' | 'detail'>;

const rank = ({ reason }: Evidence): number => STRENGTH.indexOf(reason);

/** Every sign in one video of theirs. A weak one must never hide a strong one. */
function evidence(
  video: HostVideo,
  host: RosterTalent,
  own: OwnVideo,
  timing: Timing,
  theirs: readonly OwnVideo[],
): Evidence[] {
  const signs: Evidence[] = [];
  if (mentions(own.title, host)) {
    signs.push({ reason: 'overlap-names-host', detail: '本人の動画の題名に名前がある' });
  }
  const text = own.description ?? '';
  if (text.includes(video.id) || video.descriptions.some((other) => other?.includes(own.id))) {
    signs.push({
      reason: 'overlap-same-event',
      detail: '一方の説明文に、もう一方へのリンクがある',
    });
  }
  // Their description can list the links of the whole generation too, so a name in lines
  // that they always repeat shows nothing.
  const time = Date.parse(own.startedAt);
  const around = theirs.filter(
    ({ startedAt }) => Math.abs(Date.parse(startedAt) - time) <= COMPARE_DAYS * DAY_MS,
  );
  const where = namedWhere(compared(own), host, around.map(compared));
  if (where === 'this-video') {
    signs.push({
      reason: 'overlap-names-host',
      detail: '本人の動画の説明文の、定型文ではない所に名前がある',
    });
  }
  if (where === 'unknown') {
    signs.push({
      reason: 'overlap-unclear',
      detail: '本人の動画の説明文に名前があるが、定型文か分からない',
    });
  }
  // The same game an hour later isn't the same event.
  if (timing !== 'near' && video.titles.some((title) => sharesTopic(title, own.title))) {
    signs.push({ reason: 'overlap-same-event', detail: '題名のかっこの中が同じ' });
  }
  if (ownTitleHintsAtCollab(own.title)) {
    signs.push({
      reason: 'overlap-unclear',
      detail: '本人の動画の題名に、グループやコラボを表す言葉がある',
    });
  }
  return signs;
}

const compared = ({ id, description, startedAt }: OwnVideo): ComparedVideo => ({
  id,
  description: description ?? '',
  startedAt,
});

const TIMING_TEXT: Readonly<Record<Timing, string>> = {
  overlap: '同じ時間',
  maybe: '同じ時間かもしれない（長さか開始時刻が不確か）',
  near: '前後1時間以内',
};

/** The video that a sign is from, for the owner's list. */
export const overlapNote = ({ own, timing, minutes, ofOther }: OverlapSign): string =>
  `${ofOther ? 'ほかの同期' : '本人'}の動画: https://www.youtube.com/watch?v=${own.id}「${own.title.replace(/\s+/g, ' ')}」、` +
  `${TIMING_TEXT[timing]}${minutes > 0 ? `（${minutes}分）` : ''}`;
