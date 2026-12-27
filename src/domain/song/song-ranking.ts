/**
 * Song-ranking presentation builders (epic #153, issue #159) — the pure, deterministic shaping
 * behind the "歌い継がれた曲 / Passed down" board on `/music`. Framework-free like every other
 * `src/domain/` builder: no DOM, no I/O, no wall-clock — it only reads the fields it is handed, so
 * the ordering and de-duplication are exhaustively unit-testable and the component stays a thin
 * renderer.
 *
 * The no-shaming rule (hard gate G3) is structural here: a song's participating singers are listed
 * **in the order they first sang it (chronological), never ranked** — no position number, no
 * per-talent metric — while the *songs* themselves are ordered by how widely they've been covered.
 * The board answers "which songs has the roster kept singing", not "who sang it best".
 */

import { videoOwnerIds } from '@/data/shared-channel';

import { collectSongHub } from './song-hub';
import type { CanonicalTag, SongGroup } from './song-tags';

/** One version reference the builder reads. */
export interface SongVersionRef {
  /** Hosting talent id — the singer of this version. */
  hostId: string;
  /** Everyone on it: a shared channel's video can be both owners' (#532). */
  participantIds: readonly string[];
  /** ISO-8601 datetime the version went live (drives the first-appearance ordering). */
  startedAt: string;
}

/** One grouped song the builder consumes. */
export interface PassedDownSong {
  songKey: string;
  displayName: string;
  /** Distinct versions in the group. */
  videoCount: number;
  /** Distinct talents (hosts + participants) across every version — the "M名" sample figure. */
  talentCount: number;
  /** The song's versions (any order); the builder normalizes ordering internally. */
  versions: readonly SongVersionRef[];
}

/** One row of the passed-down board — a song plus its singers, no rank on any talent. */
export interface PassedDownRow {
  songKey: string;
  displayName: string;
  /** "N本" — how many versions exist. */
  videoCount: number;
  /** "M名" — how many distinct talents across all versions. */
  talentCount: number;
  /**
   * Distinct singer (host) ids, ordered by **first appearance** (who sang it earliest → latest).
   * No rank, no metric — the enumeration itself is the story. The page resolves these to localized
   * names; a host missing from the roster is still listed (it just renders as its id).
   */
  singerIds: string[];
}

export interface PassedDownOptions {
  /**
   * A song must have at least this many versions to count as "passed down" — a lone upload has no
   * lineage to show (mirrors the catalog's `coverCount >= 2` hub-link rule). Default 2.
   */
  minVideos?: number;
  /** Keep at most this many rows (the board is a glanceable few). Default {@link DEFAULT_LIMIT}. */
  limit?: number;
}

/** Default board size — a short, glanceable list. */
export const DEFAULT_LIMIT = 5;
const DEFAULT_MIN_VIDEOS = 2;
/** How many songs {@link buildPassedDownRows} chooses its rows from. */
const CANDIDATES = 12;

/**
 * Distinct singer (host) ids of a song, ordered by the earliest version each first appears on.
 * Ties (same earliest timestamp) break by host id for determinism. A host that hosts several
 * versions is listed once, at its first appearance.
 */
export function orderedSingerIds(versions: readonly SongVersionRef[]): string[] {
  // First (earliest) appearance per host.
  const firstSeen = new Map<string, string>();
  for (const v of versions) {
    for (const id of videoOwnerIds(v)) {
      const prior = firstSeen.get(id);
      if (prior === undefined || v.startedAt < prior) firstSeen.set(id, v.startedAt);
    }
  }
  return [...firstSeen.entries()]
    .sort((a, b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0]))
    .map(([hostId]) => hostId);
}

/**
 * The songs the board chooses from, taken from the catalog so that they match the song pages. The
 * stored `music_songs` top rows can't be used: a song whose spellings were stored apart may only
 * reach the top once they are combined (#308). Songs with the most videos come first. On a tie, a
 * song more people took part in comes first. This only decides which songs are candidates: the
 * board then orders ties by `songKey`, and no talent is ranked.
 */
export function passedDownSongs(
  groups: ReadonlyMap<string, SongGroup>,
  stoplist: ReadonlySet<string>,
  canonicalTag: CanonicalTag,
): PassedDownSong[] {
  return [...groups]
    .filter(([, { videos }]) => videos.length >= DEFAULT_MIN_VIDEOS)
    .sort(
      ([keyA, a], [keyB, b]) =>
        b.videos.length - a.videos.length ||
        b.talents.size - a.talents.size ||
        (keyA < keyB ? -1 : 1),
    )
    .slice(0, CANDIDATES)
    .flatMap(([songKey, { videos, talents }]) => {
      const hub = collectSongHub(videos, stoplist, songKey, canonicalTag);
      if (!hub) return [];
      return [
        {
          songKey,
          displayName: hub.displayName,
          videoCount: videos.length,
          talentCount: talents.size,
          versions: videos,
        },
      ];
    });
}

/**
 * Shape the passed-down board: keep songs with a real lineage (`>= minVideos`), most-covered first
 * with exact ties broken by `songKey`, order each song's singers by first appearance, and cap the
 * list.
 */
export function buildPassedDownRows(
  songs: readonly PassedDownSong[],
  options: PassedDownOptions = {},
): PassedDownRow[] {
  const minVideos = options.minVideos ?? DEFAULT_MIN_VIDEOS;
  const limit = options.limit ?? DEFAULT_LIMIT;

  return songs
    .filter((song) => song.videoCount >= minVideos)
    .slice()
    .sort((a, b) => b.videoCount - a.videoCount || a.songKey.localeCompare(b.songKey))
    .slice(0, limit)
    .map((song) => ({
      songKey: song.songKey,
      displayName: song.displayName,
      videoCount: song.videoCount,
      talentCount: song.talentCount,
      singerIds: orderedSingerIds(song.versions),
    }));
}
