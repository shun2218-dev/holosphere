/**
 * Song-hub grouping (epic #153, issue #156) — collects one song's versions out
 * of the whole music catalog and derives the hub header facts. Pure and
 * framework-free like every `src/domain` module.
 *
 * The membership predicate is *identical* to the catalog's song grouping (the
 * Strict Lead rule from #154): a video belongs to the hub iff one of its
 * `songTagsOf(video, stoplist)` tags matches the key — so a stoplisted tag
 * (`singing_stream`, a talent name…) can never mint a hub, and the page maps
 * an empty group to `notFound()`.
 *
 *   - **Display name = the most frequent original spelling** of the matching
 *     tag across the group; ties break toward the spelling seen on the
 *     chronologically earliest video ("first spelling wins"). The key itself is
 *     lossy (lower-cased, hyphen-folded) and is never shown.
 *   - **Originals vs covers (ruling D8).** `musicKindOf` decides; originals are
 *     pinned by the page, covers form the lineage. Both lists come back in
 *     canonical chronological order.
 *   - **Talent count** spans the whole group — hosts *and* participants of
 *     every version, deduped — because the hub tells the song's story, not one
 *     view's.
 */

import { type MusicVideo, musicKindOf, songTagsOf } from '../video/music';
import { matchesSongKey } from './song-key';
import { chronoCompare } from './song-lineage';

/** One song's hub: every catalog version plus the derived header facts. */
export interface SongHub {
  /** The display title — most frequent original tag spelling (see module doc). */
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
): SongHub | null {
  const members: MusicVideo[] = [];
  const matchingTags = new Map<string, MusicVideo>();

  for (const video of videos) {
    let matched = false;
    for (const tag of songTagsOf(video, stoplist)) {
      if (!matchesSongKey(tag, key)) continue;
      matched = true;
      // Track each raw spelling's chronologically earliest carrier for the
      // tie-break; count occurrences separately below.
      const existing = matchingTags.get(tag);
      if (!existing || chronoCompare(video, existing) < 0) matchingTags.set(tag, video);
    }
    if (matched) members.push(video);
  }

  if (members.length === 0) return null;

  members.sort(chronoCompare);

  // Most frequent spelling; ties break toward the earliest first appearance
  // (then spelling order for full determinism when even that ties).
  const spellingCounts = new Map<string, number>();
  for (const video of members) {
    for (const tag of songTagsOf(video, stoplist)) {
      if (!matchesSongKey(tag, key)) continue;
      spellingCounts.set(tag, (spellingCounts.get(tag) ?? 0) + 1);
    }
  }
  let displayName = '';
  let bestCount = -1;
  let bestFirstSeen: MusicVideo | null = null;
  for (const [spelling, count] of spellingCounts) {
    const firstSeen = matchingTags.get(spelling) ?? null;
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
