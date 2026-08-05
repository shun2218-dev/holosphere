/**
 * Music derivation basis (epic #153, issue #158) — the pure, unit-tested builders behind the
 * nightly music rollups the future Should UI (#159/#160) reads. Like every other `src/scripts/_*`
 * derivation module (`_devotion.ts`, `_fandom-pulse.ts`, `_now-rising.ts`), it is **pure and
 * framework-free**: no DB, no I/O, no wall-clock (it only reads the timestamps it is handed), so the
 * grouping, the null-handling, and the ranking are exhaustively unit-testable without a database.
 * The nightly job (`refresh-analytics.ts`) does all the I/O — the scoped reads, the stoplist
 * composition, the recency window — and feeds the results through here. **Zero YouTube API cost**:
 * every input is already in Neon.
 *
 * Two rollups:
 *
 *   1. {@link groupMusicSongs} — the whole `cover`/`original` slice grouped by canonical song key
 *      into `music_songs` rows (`songKey`, `displayName`, `videoCount`, `talentCount`, `totalViews`,
 *      a bounded `videos` ref list). The **grouping predicate is #01's, reused verbatim** — the same
 *      `songTagsOf` / `songKeyFromTag` / `musicKindOf` the catalog and the song hub use (Strict Lead
 *      note from #154) — so a stoplisted tag can never mint a song and the two never drift. Only the
 *      *orchestration* differs (all-keys single-pass here vs. the hub's single-key `collectSongHub`),
 *      never the membership rule.
 *   2. {@link buildMusicRankings} — the `music_rankings` snapshot: songs ranked by 7-/30-day view
 *      growth plus the newest arrivals, with the observation-start metadata for the "since tracking
 *      began" note. **Only *songs* are ranked, never talents** (no-shaming guardrail G3). Growth is
 *      the **carry-forward endpoint** delta of each song's aggregate view series — reusing
 *      `src/domain/growth.buildGrowthSeries` verbatim rather than re-deriving carry-forward, so the
 *      per-(video, UTC-day) dedupe that absorbs intra-sweep timestamp drift is the *same* geometry
 *      the desktop growth charts draw (and the day-bucketing means there is no equal-timestamp bucket
 *      hazard to cluster around).
 *
 * **Truthful data (the load-bearing rule).** A hidden/absent view count is `null`, never `0`. A song
 * whose videos all hide their view count has `totalViews: null` (unknown), never a fabricated `0`; a
 * song with no honest growth endpoint pair in a window simply does not rank in that window (no
 * invented momentum). A `cover ∩ original` video (both category tags) counts **once**, as an original
 * ({@link musicKindOf}, ruling D8), so `videoCount` / `totalViews` never double-count it.
 */

import { songKeyFromTag } from '@/domain/song/song-key';
import { buildGrowthSeries, type GrowthSample } from '@/domain/talent/growth';
import {
  type MusicDisplayKind,
  musicKindOf,
  songDisplayKindOf,
  songTagsOf,
} from '@/domain/video/music';

/**
 * One music video the grouping consumes — a lean projection of a `streams` row joined with its
 * latest `video_stats` and its participant edges (mirrors the catalog's {@link MusicVideo}, minus
 * the fields the rollups don't need).
 */
export interface MusicSongVideo {
  videoId: string;
  title: string;
  hostId: string;
  /** Everyone on the video including the host (deduped) — feeds the song's distinct-talent count. */
  participantIds: readonly string[];
  /** ISO-8601 datetime the video went live. */
  startedAt: string;
  /** The canonical tags (mutable to match the domain `MusicVideo` the shared predicates read). */
  tags: string[];
  /** Latest `video_stats.view_count`; `null` when hidden/absent or not yet swept. */
  viewCount: number | null;
}

/** One video reference stored in a song's bounded `videos` JSONB (lean, chronological). */
export interface SongVideoRef {
  videoId: string;
  hostId: string;
  /**
   * The badge kind: `'cover' | 'original' | 'dance'` — `original` wins when both sung category
   * tags are present (D8), and a 踊ってみた reads `dance` rather than claiming a sung cover (#189).
   */
  kind: MusicDisplayKind;
  startedAt: string;
  /** Latest view count; `null` when hidden/absent (never coerced to 0). */
  viewCount: number | null;
}

/** One grouped song — the payload the nightly job UPSERTs into `music_songs` (one row per key). */
export interface MusicSong {
  /** Canonical song key (the public hub URL segment); the grouping identity. */
  songKey: string;
  /** Most-frequent original tag spelling across the group (never the lossy key). */
  displayName: string;
  /** Distinct videos in the group. */
  videoCount: number;
  /** Distinct talents (hosts + participants) across every version — the song's reach. */
  talentCount: number;
  /** Σ visible view counts across the group; `null` when **no** video exposes a view count. */
  totalViews: number | null;
  /** Original-song versions in the group (provenance). **Sung versions only.** */
  originalCount: number;
  /** Sung-cover versions in the group (provenance). A dance version counts toward neither (#189). */
  coverCount: number;
  /** The group's videos, chronologically ascending — the bounded ref list for the future hub. */
  videos: SongVideoRef[];
}

/** Ascending chronological order: `startedAt` then `videoId` — deterministic, matches the catalog. */
function chronoCompare(a: { startedAt: string; videoId: string }, b: typeof a): number {
  return a.startedAt.localeCompare(b.startedAt) || a.videoId.localeCompare(b.videoId);
}

/** Per-key running group state before finalization. */
interface SongAccumulator {
  /** Every raw spelling of the matching tag → its occurrence count (for the display name). */
  spellings: Map<string, number>;
  /** Every raw spelling → its chronologically earliest carrier (the display-name tie-break). */
  earliest: Map<string, SongVideoRef>;
  /** Video ids already folded, so a video with two matching tags for one key counts once. */
  seen: Set<string>;
  talents: Set<string>;
  refs: SongVideoRef[];
  totalViews: number | null;
  originalCount: number;
  coverCount: number;
}

/**
 * Resolve a group's display name: the most frequent original spelling of the matching tag, ties
 * broken toward the chronologically earliest carrier, then lexicographically — identical to the song
 * hub's rule ({@link collectSongHub}) so the two never disagree.
 */
function resolveDisplayName(acc: SongAccumulator): string {
  let best = '';
  let bestCount = -1;
  let bestEarliest: SongVideoRef | null = null;
  for (const [spelling, count] of acc.spellings) {
    const earliest = acc.earliest.get(spelling) ?? null;
    const beats =
      count > bestCount ||
      (count === bestCount &&
        earliest !== null &&
        (bestEarliest === null ||
          chronoCompare(earliest, bestEarliest) < 0 ||
          (chronoCompare(earliest, bestEarliest) === 0 && spelling < best)));
    if (beats) {
      best = spelling;
      bestCount = count;
      bestEarliest = earliest;
    }
  }
  return best;
}

/**
 * Group the whole music slice by canonical song key.
 *
 * A video joins a key's group iff one of its `songTagsOf(video, stoplist)` tags canonicalizes to that
 * key (the #01 predicate). A video carrying two distinct song tags joins both groups (matching the
 * catalog's `coverCounts`); within a single group it is folded once (its ids/views never double
 * count). Videos with no song tag (~1.8% of the slice) simply produce no group. Returns the groups
 * sorted by descending video count then key, so the output is deterministic.
 */
export function groupMusicSongs(
  videos: readonly MusicSongVideo[],
  stoplist: ReadonlySet<string>,
): MusicSong[] {
  const groups = new Map<string, SongAccumulator>();

  for (const video of videos) {
    // The ref carries the DISPLAY kind (#189), so a 踊ってみた in a song's lineage reads
    // 踊ってみた rather than claiming somebody sang it. The two stored counters below stay
    // about SUNG versions: a dance version counts toward neither.
    const kind = songDisplayKindOf(video);
    const sungKind = musicKindOf(video.tags);
    const ref: SongVideoRef = {
      videoId: video.videoId,
      hostId: video.hostId,
      kind,
      startedAt: video.startedAt,
      viewCount: video.viewCount,
    };

    // Distinct canonical keys this video contributes to (dedupe repeated spellings of one key).
    const tagsByKey = new Map<string, string>();
    for (const tag of songTagsOf(video, stoplist)) {
      const key = songKeyFromTag(tag);
      if (key === '') continue;
      // Keep the first spelling seen for this key on this video (occurrence is per-video, not per-tag).
      if (!tagsByKey.has(key)) tagsByKey.set(key, tag);
    }

    for (const [key, spelling] of tagsByKey) {
      let acc = groups.get(key);
      if (!acc) {
        acc = {
          spellings: new Map(),
          earliest: new Map(),
          seen: new Set(),
          talents: new Set(),
          refs: [],
          totalViews: null,
          originalCount: 0,
          coverCount: 0,
        };
        groups.set(key, acc);
      }

      acc.spellings.set(spelling, (acc.spellings.get(spelling) ?? 0) + 1);
      const priorEarliest = acc.earliest.get(spelling);
      if (!priorEarliest || chronoCompare(ref, priorEarliest) < 0) acc.earliest.set(spelling, ref);

      if (acc.seen.has(video.videoId)) continue; // already folded into this key (a repeated spelling)
      acc.seen.add(video.videoId);

      acc.refs.push(ref);
      acc.talents.add(video.hostId);
      for (const id of video.participantIds) acc.talents.add(id);
      if (video.viewCount !== null) acc.totalViews = (acc.totalViews ?? 0) + video.viewCount;
      if (sungKind === 'original') acc.originalCount += 1;
      else if (sungKind === 'cover') acc.coverCount += 1;
    }
  }

  const songs: MusicSong[] = [];
  for (const [songKey, acc] of groups) {
    acc.refs.sort(chronoCompare);
    songs.push({
      songKey,
      displayName: resolveDisplayName(acc),
      videoCount: acc.refs.length,
      talentCount: acc.talents.size,
      totalViews: acc.totalViews,
      originalCount: acc.originalCount,
      coverCount: acc.coverCount,
      videos: acc.refs,
    });
  }

  // Deterministic order: most versions first, then key — stable across re-runs (idempotent writes).
  songs.sort((a, b) => b.videoCount - a.videoCount || a.songKey.localeCompare(b.songKey));
  return songs;
}

/** One song ranked by windowed view growth (the `rising7d` / `rising30d` boards). */
export interface MusicRankingEntry {
  songKey: string;
  displayName: string;
  /** Views the song's aggregate gained across the window (carry-forward endpoint delta; > 0). */
  viewsGained: number;
  /** Latest aggregate view total for the song (context); `null` when unknown. */
  latestViews: number | null;
  /** Distinct videos that contributed a reading to the series (provenance). */
  videoCount: number;
  /** Days the series actually spanned — may be < the window when history is short. */
  spanDays: number;
}

/** One newly-debuted song (the `newArrivals` board) — recency by first upload, no history needed. */
export interface MusicNewArrivalEntry {
  songKey: string;
  displayName: string;
  /** The song's earliest video start — the "new" moment. */
  startedAt: string;
  videoCount: number;
  /** Latest aggregate view total for the song (context); `null` when unknown. */
  latestViews: number | null;
}

/**
 * The `'music_rankings'` snapshot payload. A `type` (not an `interface`) so it carries an implicit
 * index signature and is assignable to `analytics_snapshots.payload`'s `Record<string, unknown>`
 * `$type` — mirrors `_now-rising.NowRisingPayload` / `_fandom-pulse.FandomPulsePayload`.
 */
export type MusicRankingsPayload = {
  /** Self-describing metric id for consumers + the mapper's discriminator. */
  metric: 'music_rankings';
  /**
   * Earliest `video_stats_history` capture across the music slice — the "tracking began" date the UI
   * annotates rising boards with. `null` before any history exists. History only reaches back to
   * ~2026-06, so short windows can honestly span less than their nominal length (see `spanDays`).
   */
  observationStart: string | null;
  /** Songs ranked by 7-day view growth, descending; bounded to the top-N. */
  rising7d: MusicRankingEntry[];
  /** Songs ranked by 30-day view growth, descending; bounded to the top-N. */
  rising30d: MusicRankingEntry[];
  /** Newest-debuted songs, most recent first; bounded to the top-N. */
  newArrivals: MusicNewArrivalEntry[];
  /** The top-N cap applied to each board (provenance). */
  topN: number;
  /** The recency window (days) that defines a "new arrival" (provenance). */
  newArrivalWindowDays: number;
};

export interface MusicRankingsInput {
  /** The grouped songs ({@link groupMusicSongs} output) — carries each song's video ids + display. */
  songs: readonly MusicSong[];
  /** Recent `video_stats_history` readings per video id (the job's windowed scan). */
  samplesByVideo: ReadonlyMap<string, readonly GrowthSample[]>;
  /** Earliest history capture across the music slice (the job's MIN query); the observation start. */
  observationStart: string | null;
  /** Reference "now" (ISO) for the new-arrival window — the job's wall-clock, kept out of the module. */
  nowIso: string;
}

export interface MusicRankingsOptions {
  /** Top-N kept per board. Default {@link DEFAULT_TOP_N}. */
  topN?: number;
  /** Days back a song's debut must fall within to be a "new arrival". Default {@link DEFAULT_NEW_ARRIVAL_DAYS}. */
  newArrivalWindowDays?: number;
}

/** Curated board size — small enough to read at a glance, matching the other analytics boards. */
export const DEFAULT_TOP_N = 20;
/** A song counts as a "new arrival" if its first upload is within this many days of "now". */
export const DEFAULT_NEW_ARRIVAL_DAYS = 30;
const MS_PER_DAY = 86_400_000;

/** The window growth of one song's aggregate view series (carry-forward endpoints via growth.ts). */
function windowGrowth(
  song: MusicSong,
  samplesByVideo: ReadonlyMap<string, readonly GrowthSample[]>,
  windowDays: number,
): MusicRankingEntry | null {
  const samples: GrowthSample[] = [];
  for (const ref of song.videos) {
    const videoSamples = samplesByVideo.get(ref.videoId);
    if (videoSamples) samples.push(...videoSamples);
  }
  if (samples.length === 0) return null;

  // Reuse the desktop growth geometry verbatim: per-(video, day) dedupe + carry-forward aggregate,
  // then `viewsGained` is the window's endpoint delta. A short/hidden history yields hasData:false
  // or a null/≤0 gain, which we drop — no fabricated momentum.
  const series = buildGrowthSeries(samples, { windowDays });
  if (!series.hasData || series.viewsGained === null || series.viewsGained <= 0) return null;

  return {
    songKey: song.songKey,
    displayName: song.displayName,
    viewsGained: series.viewsGained,
    latestViews: series.latestViews,
    videoCount: series.videoCount,
    spanDays: series.spanDays,
  };
}

/** Rank songs by a window's view growth, descending; ties broken by key for determinism. Top-N. */
function rankWindow(
  songs: readonly MusicSong[],
  samplesByVideo: ReadonlyMap<string, readonly GrowthSample[]>,
  windowDays: number,
  topN: number,
): MusicRankingEntry[] {
  return songs
    .map((song) => windowGrowth(song, samplesByVideo, windowDays))
    .filter((entry): entry is MusicRankingEntry => entry !== null)
    .sort((a, b) => b.viewsGained - a.viewsGained || a.songKey.localeCompare(b.songKey))
    .slice(0, topN);
}

/**
 * Build the `music_rankings` snapshot: the 7-/30-day rising boards + the newest arrivals, with the
 * observation-start metadata. **Ranks songs, never talents** (G3). Accepts empty inputs (the reality
 * until the metrics sweep populates history) — the rising boards come back empty (the UI's
 * encouraging empty state) while `newArrivals` still works off `startedAt` alone.
 */
export function buildMusicRankings(
  input: MusicRankingsInput,
  options: MusicRankingsOptions = {},
): MusicRankingsPayload {
  const topN = options.topN ?? DEFAULT_TOP_N;
  const newArrivalWindowDays = options.newArrivalWindowDays ?? DEFAULT_NEW_ARRIVAL_DAYS;
  const { songs, samplesByVideo, observationStart, nowIso } = input;

  // New arrivals: songs whose earliest upload falls within the recency window. Independent of
  // history — the earliest ref's `startedAt` (refs are chrono-sorted, so [0] is the debut).
  const nowMs = Date.parse(nowIso);
  const cutoffMs = Number.isFinite(nowMs) ? nowMs - newArrivalWindowDays * MS_PER_DAY : null;
  const newArrivals: MusicNewArrivalEntry[] = [];
  for (const song of songs) {
    const debut = song.videos[0];
    if (!debut) continue;
    const debutMs = Date.parse(debut.startedAt);
    if (cutoffMs !== null && (!Number.isFinite(debutMs) || debutMs < cutoffMs)) continue;
    newArrivals.push({
      songKey: song.songKey,
      displayName: song.displayName,
      startedAt: debut.startedAt,
      videoCount: song.videoCount,
      latestViews: song.totalViews,
    });
  }
  newArrivals.sort(
    (a, b) => b.startedAt.localeCompare(a.startedAt) || a.songKey.localeCompare(b.songKey),
  );

  return {
    metric: 'music_rankings',
    observationStart,
    rising7d: rankWindow(songs, samplesByVideo, 7, topN),
    rising30d: rankWindow(songs, samplesByVideo, 30, topN),
    newArrivals: newArrivals.slice(0, topN),
    topN,
    newArrivalWindowDays,
  };
}
