/**
 * Which of one song's videos the song page lists, and how many of each kind.
 *
 * The page lists every video, so the whole song can be followed in posting
 * order. Links shared with `?shorts=` or `?karaoke=` keep the catalog's meaning,
 * where whichever of the two isn't asked for stays hidden and a karaoke Short counts
 * as a Short (#708).
 */

import { formatsOfParams } from '../search-params';
import type { MusicDisplayKind, MusicVideo } from '../video/music';
import { filterMusicItems, songDisplayKindOf } from '../video/music';
import { sortLineage } from './song-lineage';
import type { SongHubView } from './song-url';

/** Kinds in the order they are offered. */
export const SONG_KINDS = ['original', 'cover', 'dance'] as const satisfies MusicDisplayKind[];

export interface SongVideoList {
  /** In the requested order. */
  videos: MusicVideo[];
  /** Counts per kind before the kind is applied, so each matches its list. */
  counts: Record<MusicDisplayKind, number>;
  /** Every kind together. */
  total: number;
}

export function listSongVideos(group: readonly MusicVideo[], view: SongHubView): SongVideoList {
  const base =
    view.shorts || view.karaoke
      ? // No search text or branch here, so the roster isn't needed.
        filterMusicItems(group, { formats: formatsOfParams(view.shorts, view.karaoke) }, [])
      : group;

  const counts = { original: 0, cover: 0, dance: 0 };
  for (const video of base) counts[songDisplayKindOf(video)] += 1;

  const videos = view.kind ? base.filter((v) => songDisplayKindOf(v) === view.kind) : base;
  return { videos: sortLineage(videos, view.sort), counts, total: base.length };
}
