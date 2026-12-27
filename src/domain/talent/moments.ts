/**
 * 盛り上がった動画 (#387) — one list of a talent's standout moments, newest first.
 *
 * Three precomputed sources feed it, all read from the database (no YouTube calls):
 *
 *   - **Comment spikes** — `getTalentReplay(id).chapters`: days a video's comments rose far
 *     above its usual pace. Several spikes of one video collapse to its strongest.
 *   - **Records** — `getTalentMilestones(id)`: the most-viewed video, the Nth stream of a game.
 *   - **Most likes and comments per view** — `getDevotionIndex(id).topVideo`, chosen by the
 *     nightly job on (likes + comments) ÷ views, so the number shown is warmth + conversation.
 *
 * A spike is classed as MV・歌 or 配信 from the video's own category tags (the same
 * vocabulary the music pages use); records are always 記録. A spike whose video has no
 * row has no kind (#395): it shows its date only, and only under すべて. Pure and deterministic: the
 * caller passes the dictionary strings and locale, and gets display-ready rows back.
 */

import type { DevotionTopVideo, ReplayChapterView, TalentMilestone } from '@/db/mappers';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { formatCount, formatCountUp } from '@/utils/format';
import { fillTemplate } from '@/utils/template';

import { isKaraoke, MUSIC_SLICE_CATEGORIES } from '../video/music';

export type MomentKind = 'music' | 'stream' | 'record';

/** The filter order the chips show; `all` is added by the component. */
export const MOMENT_KINDS: readonly MomentKind[] = ['music', 'stream', 'record'];

/** The few columns of a `streams` row the builder needs to class and date a video. */
export interface MomentVideo {
  id: string;
  title: string;
  /** ISO-8601. */
  startedAt: string;
  durationMin: number;
  tags: string[];
}

export interface TalentMoment {
  /** Stable, unique key: `spike:<videoId>` or `record:<kind>`. */
  key: string;
  /** `null` when we can't tell: a spike on a video we have no row for. */
  kind: MomentKind | null;
  /** ISO-8601, or `null` when the date is unknown (sorted last). */
  date: string | null;
  title: string;
  /** For the thumbnail and the YouTube link; `null` when the record names no video. */
  videoId: string | null;
  /** The number, e.g. 「1日4,034コメント」. */
  value: string;
  /** What the number means, e.g. 「（ふだんは2以下）」; empty when the value says it all. */
  note: string;
  /**
   * For a milestone record, its kind: the share link carries it as `?m=<kind>`, so the
   * page's share card shows that milestone. `null` for every other row.
   */
  milestoneKind: string | null;
}

export type TalentMomentsLabels = Dictionary['talentMoments'];

export interface MomentSources {
  chapters: readonly ReplayChapterView[];
  milestones: readonly TalentMilestone[];
  topVideo: DevotionTopVideo | null;
  /** The rows of the videos named by the sources above (any order; missing ones are fine). */
  videos: readonly MomentVideo[];
}

const MOST_VIEWED = 'most_viewed_stream';
const NTH_GAME = 'nth_game_stream';
/** The analytics job's English label for the Nth-game record: "100th Minecraft stream". */
const NTH_GAME_LABEL = /^\d+(?:st|nd|rd|th) (.+) stream$/;

/** Every video id the sources name — what the caller reads from `streams`. */
export function momentVideoIds(
  sources: Pick<MomentSources, 'chapters' | 'milestones' | 'topVideo'>,
): string[] {
  const ids = new Set<string>();
  for (const c of sources.chapters) ids.add(c.videoId);
  for (const m of sources.milestones) if (m.streamId) ids.add(m.streamId);
  if (sources.topVideo) ids.add(sources.topVideo.videoId);
  return [...ids].sort();
}

/**
 * MV・歌 when the video carries a music category (cover / original / dance) and is not a
 * karaoke live; any other video we have a row for is 配信. A video we have no row for gets
 * no kind (`null`) rather than a guess (#395): its tags are unknown, so it may well be a song.
 */
export function momentKindOf(video: MomentVideo | undefined): 'music' | 'stream' | null {
  if (!video) return null;
  const isMusic = video.tags.some((tag) =>
    (MUSIC_SLICE_CATEGORIES as readonly string[]).includes(tag),
  );
  return isMusic && !isKaraoke(video) ? 'music' : 'stream';
}

function formatPercent(value: number, locale: Locale): string {
  return new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 2 }).format(
    value,
  );
}

/** Newest first; undated last; the key breaks ties so the order never depends on input order. */
function compareMoments(a: TalentMoment, b: TalentMoment): number {
  if (a.date !== b.date) {
    if (a.date === null) return 1;
    if (b.date === null) return -1;
    const diff = Date.parse(b.date) - Date.parse(a.date);
    if (diff !== 0) return diff;
  }
  return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
}

/**
 * A milestone as a 記録 row, or `null` for a kind this list can't write in the reader's
 * language: the job's labels are English, so an unknown kind (or an Nth-game label that
 * doesn't parse) is left out rather than shown in English.
 */
function recordFromMilestone(
  m: TalentMilestone,
  video: MomentVideo | undefined,
  labels: TalentMomentsLabels,
  locale: Locale,
): TalentMoment | null {
  let value: string;
  let note = '';
  let fallbackTitle: string;
  if (m.kind === MOST_VIEWED) {
    value =
      m.value == null
        ? labels.noValue
        : fillTemplate(labels.views, { count: formatCount(m.value, locale) });
    note = labels.mostViewedNote;
    fallbackTitle = labels.mostViewedTitle;
  } else if (m.kind === NTH_GAME && m.value != null) {
    const game = NTH_GAME_LABEL.exec(m.label)?.[1];
    if (!game) return null;
    value = fillTemplate(labels.nthGame, { game, n: formatCount(m.value, locale) });
    fallbackTitle = value;
  } else {
    return null;
  }
  return {
    key: `record:${m.kind}`,
    kind: 'record',
    date: m.achievedAt ?? video?.startedAt ?? null,
    title: video?.title ?? fallbackTitle,
    videoId: m.streamId,
    value,
    note,
    milestoneKind: m.kind,
  };
}

export function buildTalentMoments(
  sources: MomentSources,
  labels: TalentMomentsLabels,
  locale: Locale,
): TalentMoment[] {
  const videos = new Map(sources.videos.map((v) => [v.id, v]));

  // One spike per video: the strongest (highest comments a day; the earlier one on a tie).
  const strongest = new Map<string, ReplayChapterView>();
  for (const c of sources.chapters) {
    const cur = strongest.get(c.videoId);
    if (
      !cur ||
      c.commentsPerDay > cur.commentsPerDay ||
      (c.commentsPerDay === cur.commentsPerDay && c.startedAt < cur.startedAt)
    ) {
      strongest.set(c.videoId, c);
    }
  }

  const moments: TalentMoment[] = [];
  for (const c of strongest.values()) {
    const video = videos.get(c.videoId);
    moments.push({
      key: `spike:${c.videoId}`,
      kind: momentKindOf(video),
      date: c.startedAt,
      title: video?.title ?? c.title,
      videoId: c.videoId,
      value: fillTemplate(labels.commentsPerDay, {
        count: formatCount(Math.round(c.commentsPerDay), locale),
      }),
      // "Usually N or fewer": rounded up to stay true, and at least 1 so it never reads "0 or fewer".
      note: fillTemplate(labels.usual, {
        count: formatCountUp(Math.max(1, c.baselineCommentsPerDay), locale),
      }),
      milestoneKind: null,
    });
  }

  for (const m of sources.milestones) {
    const row = recordFromMilestone(
      m,
      m.streamId ? videos.get(m.streamId) : undefined,
      labels,
      locale,
    );
    if (row) moments.push(row);
  }

  const top = sources.topVideo;
  if (top) {
    const video = videos.get(top.videoId);
    moments.push({
      key: 'record:engagement',
      kind: 'record',
      date: video?.startedAt ?? null,
      title: video?.title ?? top.title,
      videoId: top.videoId,
      // The nightly job picks this video by (likes + comments) ÷ views, so that is the number.
      value: fillTemplate(labels.engagementRate, {
        rate: formatPercent(top.warmth + top.conversation, locale),
      }),
      note: labels.engagementNote,
      milestoneKind: null,
    });
  }

  return moments.sort(compareMoments);
}
