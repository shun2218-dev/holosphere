import { videoOwnerIds } from '@/data/shared-channel';
import { normalizeTagKey, synonymKeysOf } from '@/ingestion/tags';

import type { Stream, Talent } from '../types';
import { isShorts } from '../video/music';

/** One stream on the tag view, reduced to what the page renders. */
export interface TaggedStream {
  id: string;
  title: string;
  /** Whose video it is: the host, or both owners of a shared channel. */
  ownerIds: readonly string[];
  startedAt: string;
  /** 0 when unknown. */
  durationMin: number;
  /** A Short: the sides of its thumbnail are dark. */
  vertical: boolean;
}

/** A talent who has streamed this tag, with how often. */
export interface TagTalent {
  talentId: string;
  /** Streams by this talent carrying the tag. Shown as context, never as a rank. */
  streamCount: number;
}

export interface TagView {
  /** The tag, as matched. */
  tag: string;
  /** Total streams carrying it, before the `limit` below is applied. */
  streamCount: number;
  /** Everyone whose own streams these are, in the roster or not. */
  hostCount: number;
  /** Most recent first, capped at `limit`. */
  recent: TaggedStream[];
  /**
   * Everyone **in the roster** who has streamed it, in **roster order** — see the
   * ordering note. There can be fewer of them than `hostCount`.
   */
  talents: TagTalent[];
}

export interface TagViewOptions {
  /** How many recent streams to keep. Default 27. */
  limit?: number;
}

/**
 * The tag page shows three large videos, then a grid of three or four columns. The 24
 * left for the grid fill its last row either way.
 */
const DEFAULT_LIMIT = 27;

/** Tag matching is case-insensitive and width-insensitive, like the rest of the tag vocabulary. */
export const normalizeTagName = (value: string): string =>
  value.normalize('NFKC').toLowerCase().trim();

/**
 * Everything one tag's view shows: the streams carrying it and the talents who
 * have streamed it.
 *
 * **Ordering is deliberate and load-bearing.** Streams are newest-first — recency
 * is a fact, not a judgement. Talents are returned in **roster order** (the order
 * `getTalents()` yields: debut date, then roster file), *not* by how often they
 * stream the tag. Sorting them by count would turn every tag page into a cross-talent
 * leaderboard, which is exactly what the no-shaming rule forbids
 * (`docs/OOUI_MODEL.md` §6.1: "A Branch or Tag single view may not rank the
 * talents inside it"). The per-talent count is still shown, as context.
 *
 * Pure and framework-free: the page passes the cached `getStreams()` /
 * `getTalents()` slices and this filters them in memory. No new query, no
 * request-path fetching.
 */
export function buildTagView(
  streams: readonly Stream[],
  talents: readonly Talent[],
  tag: string,
  options: TagViewOptions = {},
): TagView {
  const limit = options.limit ?? DEFAULT_LIMIT;
  const wanted = normalizeTagName(tag);
  // Other spellings of the same tag (#383): `/tags/Tetris 99` also lists videos stored as
  // `テトリス99` before the alias existed. Empty for a tag with no synonyms.
  const synonymKeys = synonymKeysOf(tag);
  const matches = (t: string): boolean =>
    normalizeTagName(t) === wanted || (synonymKeys.size > 0 && synonymKeys.has(normalizeTagKey(t)));

  const matching = streams.filter((stream) => stream.tags.some(matches));

  const countByTalent = new Map<string, number>();
  for (const stream of matching) {
    for (const id of videoOwnerIds(stream)) {
      countByTalent.set(id, (countByTalent.get(id) ?? 0) + 1);
    }
  }

  const recent = [...matching]
    .sort((a, b) => (a.startedAt < b.startedAt ? 1 : a.startedAt > b.startedAt ? -1 : 0))
    .slice(0, limit)
    .map((stream) => ({
      id: stream.id,
      title: stream.title,
      ownerIds: videoOwnerIds(stream),
      startedAt: stream.startedAt,
      durationMin: stream.durationMin,
      vertical: isShorts(stream),
    }));

  // Roster order, not count order — see the ordering note above.
  const talentRows = talents
    .filter((talent) => countByTalent.has(talent.id))
    .map((talent) => ({ talentId: talent.id, streamCount: countByTalent.get(talent.id) ?? 0 }));

  return {
    tag,
    streamCount: matching.length,
    hostCount: countByTalent.size,
    recent,
    talents: talentRows,
  };
}
