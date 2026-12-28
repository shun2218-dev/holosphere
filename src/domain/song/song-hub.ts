/**
 * Song-hub grouping (epic #153, issue #156) — collects one song's versions out
 * of the whole music catalog and derives the hub header facts. Pure and
 * framework-free like every `src/domain` module.
 *
 * The membership predicate is *identical* to the catalog's song grouping (the
 * Strict Lead rule from #154): a video belongs to the hub iff `songsOf` gives
 * the key, so alternate spellings belong too (#308) and a stoplisted tag
 * (`singing_stream`, a talent name…) can never mint a hub, and the page maps
 * an empty group to `notFound()`.
 *
 *   - **Display name = the most frequent spelling** of the matching tag across
 *     the group, where a known alternate spelling counts as the official name;
 *     ties break toward the spelling seen on the
 *     chronologically earliest video ("first spelling wins"). The key itself is
 *     lossy (lower-cased, hyphen-folded) and is never shown.
 *   - **Originals vs covers (ruling D8).** `musicKindOf` decides; originals are
 *     pinned by the page, covers form the lineage. Both lists come back in
 *     canonical chronological order.
 *   - **Talent count** spans the whole group — hosts *and* participants of
 *     every version, deduped — because the hub tells the song's story, not one
 *     view's.
 */

import { type MusicVideo, musicKindOf } from '../video/music';
import { chronoCompare, pioneerOf } from './song-lineage';
import { type CanonicalTag, songsOf } from './song-tags';

/** One song's hub: every catalog version plus the derived header facts. */
export interface SongHub {
  /** The display title — the most frequent spelling (see module doc). */
  displayName: string;
  /** Original-song versions, chronologically ascending. Usually 0 or 1. */
  originals: MusicVideo[];
  /** Cover versions, chronologically ascending — the lineage's raw material. */
  covers: MusicVideo[];
  /** Distinct talents (hosts + participants) across the whole group. */
  talentCount: number;
}

/**
 * Collect the hub for `key` from the whole catalog slice. Returns `null` when
 * no video carries a matching song tag — the page's `notFound()` signal, which
 * therefore also covers stoplisted and misspelled keys.
 */
export function collectSongHub(
  videos: readonly MusicVideo[],
  stoplist: ReadonlySet<string>,
  key: string,
  canonicalTag: CanonicalTag,
): SongHub | null {
  const members: MusicVideo[] = [];
  // Each spelling's count and its earliest video, which breaks ties.
  const spellingCounts = new Map<string, number>();
  const firstSeenBy = new Map<string, MusicVideo>();

  for (const video of videos) {
    const name = songsOf(video, stoplist, canonicalTag).get(key);
    if (name === undefined) continue;
    members.push(video);
    spellingCounts.set(name, (spellingCounts.get(name) ?? 0) + 1);
    const existing = firstSeenBy.get(name);
    if (!existing || chronoCompare(video, existing) < 0) firstSeenBy.set(name, video);
  }

  if (members.length === 0) return null;

  members.sort(chronoCompare);

  // Most frequent spelling; ties break toward the earliest first appearance
  // (then spelling order for full determinism when even that ties).
  let displayName = '';
  let bestCount = -1;
  let bestFirstSeen: MusicVideo | null = null;
  for (const [spelling, count] of spellingCounts) {
    const firstSeen = firstSeenBy.get(spelling) ?? null;
    const beats =
      count > bestCount ||
      (count === bestCount &&
        firstSeen !== null &&
        (bestFirstSeen === null ||
          chronoCompare(firstSeen, bestFirstSeen) < 0 ||
          (chronoCompare(firstSeen, bestFirstSeen) === 0 && spelling < displayName)));
    if (beats) {
      displayName = spelling;
      bestCount = count;
      bestFirstSeen = firstSeen;
    }
  }

  const originals: MusicVideo[] = [];
  const covers: MusicVideo[] = [];
  for (const video of members) {
    (musicKindOf(video.tags) === 'original' ? originals : covers).push(video);
  }

  const talents = new Set<string>();
  for (const video of members) {
    talents.add(video.hostId);
    for (const id of video.participantIds) talents.add(id);
  }

  return { displayName, originals, covers, talentCount: talents.size };
}

/** Every version of the song, originals first: what its page and search both count. */
export function hubVideos(hub: SongHub): MusicVideo[] {
  return [...hub.originals, ...hub.covers];
}

/**
 * The song's first post: the video search names. The song page works out the same one
 * from the same videos, so they agree even when two videos share a time (#313).
 */
export function firstPostOf(hub: SongHub): MusicVideo | null {
  return pioneerOf(hubVideos(hub));
}
