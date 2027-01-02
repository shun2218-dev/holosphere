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
 *      `songsOf` / `musicKindOf` the catalog and the song hub use (Strict Lead
 *      note from #154) — so a stoplisted tag can never mint a song and the two never drift. Only the
 *      *orchestration* differs (all-keys single-pass here vs. the hub's single-key `collectSongHub`),
 *      never the membership rule.
 *   2. {@link buildMusicRankings} — the `music_rankings` snapshot: songs ranked by 7-/30-day view
 *      growth plus the newest arrivals, with the observation-start metadata for the "since tracking
 *      began" note. **Only *songs* are ranked, never talents** (no-shaming guardrail G3). Growth is
 *      the **carry-forward endpoint** delta of each song's aggregate view series — reusing
 *      `src/domain/talent/growth.buildGrowthSeries` verbatim rather than re-deriving carry-forward, so the
 *      per-(video, UTC-day) dedupe that absorbs intra-sweep timestamp drift is the *same* geometry
 *      the desktop growth charts draw (and the day-bucketing means there is no equal-timestamp bucket
 *      hazard to cluster around). It also gets the talent growth's corrections (#411,
 *      #393): each version's publish time, so a video read for the first time partway through adds
 *      no jump, while a new one next to an older version still counts from zero (a song's only
 *      version counts from its first reading: the series has no day before it); and the days the
 *      sweep ran (from the run log, #412) up to its latest measurement, so every window ends on the board's "today" (not on the song's last change or
 *      last reading) and starts on a measured day.
 *
 * **Truthful data (the load-bearing rule).** A hidden/absent view count is `null`, never `0`. A song
 * whose videos all hide their view count has `totalViews: null` (unknown), never a fabricated `0`; a
 * song with no honest growth endpoint pair in a window simply does not rank in that window (no
 * invented momentum). A `cover ∩ original` video (both category tags) counts **once**, as an original
 * ({@link musicKindOf}, ruling D8), so `videoCount` / `totalViews` never double-count it.
 */

import { heroArtOf, pickSongHero, type SongArt } from '@/domain/song/song-hero';
import { type CanonicalTag, songsOf } from '@/domain/song/song-tags';
import { buildGrowthSeries, type GrowthSample } from '@/domain/talent/growth';
import { type MusicDisplayKind, musicKindOf, songDisplayKindOf } from '@/domain/video/music';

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
  durationMin: number;
  /** The canonical tags (mutable to match the domain `MusicVideo` the shared predicates read). */
  tags: string[];
  /** Latest `video_stats.view_count`; `null` when hidden/absent or not yet swept. */
  viewCount: number | null;
  /**
   * When it was last measured (`video_stats.fetched_at`, ISO-8601); `null` when not yet swept. Read
   * by the rising boards only (#411), never stored in the song's refs.
   */
  fetchedAt?: string | null;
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
  /** Most frequent spelling; a known alternate counts as the official name. Never the lossy key. */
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
  /** The picture at the top of the song's page, chosen by the page's own rule (#706). */
  art: SongArt | null;
}

/** Ascending chronological order: `startedAt` then `videoId` — deterministic, matches the catalog. */
function chronoCompare(a: { startedAt: string; videoId: string }, b: typeof a): number {
  return a.startedAt.localeCompare(b.startedAt) || a.videoId.localeCompare(b.videoId);
}

/** Per-key running group state before finalization. */
interface SongAccumulator {
  /** Every spelling (see `songsOf`) → how many videos use it (for the display name). */
  spellings: Map<string, number>;
  /** Every spelling → its chronologically earliest carrier (the display-name tie-break). */
  earliest: Map<string, SongVideoRef>;
  /** Video ids already folded, so a video with two matching tags for one key counts once. */
  seen: Set<string>;
  talents: Set<string>;
  refs: SongVideoRef[];
  members: MusicSongVideo[];
  totalViews: number | null;
  originalCount: number;
  coverCount: number;
}

/**
 * Resolve a group's display name: the most frequent spelling of the matching tag, ties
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
 * A video joins a key's group iff `songsOf` gives that key, so alternate spellings join the song's
 * own row (#308). A video carrying two distinct song tags joins both groups (matching the
 * pages' `groupSongs`); within a single group it is folded once (its ids/views never double
 * count). Videos with no song tag (~1.8% of the slice) simply produce no group. Returns the groups
 * sorted by descending video count then key, so the output is deterministic.
 */
export function groupMusicSongs(
  videos: readonly MusicSongVideo[],
  stoplist: ReadonlySet<string>,
  canonicalTag: CanonicalTag,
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

    for (const [key, spelling] of songsOf(video, stoplist, canonicalTag)) {
      let acc = groups.get(key);
      if (!acc) {
        acc = {
          spellings: new Map(),
          earliest: new Map(),
          seen: new Set(),
          talents: new Set(),
          refs: [],
          members: [],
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
      acc.members.push(video);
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
      art: heroArtOf(pickSongHero(acc.members.map((video) => ({ ...video, id: video.videoId })))),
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
  /**
   * UTC days (`YYYY-MM-DD`) the metrics sweep ran, changed or not (#411, as the talent growth's
   * `sweepDays`): each one from a song's first reading on is a reading of every version.
   */
  sweepDays?: readonly string[];
  /**
   * When the sweep last measured the music slice (`max(video_stats.fetched_at)`, ISO-8601): the
   * boards' "today" and the cutoff of the history they read (#411). Every song's windows end on its
   * UTC day, whether or not its own videos were read then, so a song the sweep stopped reading
   * (made private, removed) gains 0 in this week's window instead of showing the gain of the weeks
   * it was last read. A reading after it (a sweep still running when the job read) is ignored, so
   * no song's windows end on a later day than the others'.
   */
  measuredAt?: string | null;
  /**
   * The first UTC day of the sweep's run log (#412), as the talent growth's `sweepDaysOnlyFrom`:
   * from it on, only `sweepDays` are points, so a day on which the sweep only stopped partway is
   * no point for any song, whether or not its versions have rows that day. The day of
   * `measuredAt` is then a point only when it is a sweep day too (a complete run finished on it).
   */
  sweepDaysOnlyFrom?: string | null;
}

/**
 * Days of history the rising boards read before their cutoff. Covers the widest window (30 days,
 * which opens at the start of the UTC day 30 days before the cutoff's day) with slack.
 */
export const MUSIC_HISTORY_ACTIVE_DAYS = 35;
/**
 * How far before the {@link MUSIC_HISTORY_ACTIVE_DAYS} scan the boards look for each music video's
 * starting row (#411). Bounds that lookup to a range of the `(video_id, captured_at)` PK index; a
 * video with no row in it is treated like one first read inside the scan (its count is carried
 * back, so it adds nothing). 90 days covers the 2026-10-25 → 11-29 sweep outage with room to spare.
 */
export const MUSIC_HISTORY_BASE_DAYS = 90;

/** The time bounds of the rising boards' history read (ISO-8601). */
export interface MusicHistoryBounds {
  /** No row captured after this is read: the boards' {@link MusicRankingsInput.measuredAt}. */
  cutoff: string;
  /** Every row from here to `cutoff` is read. */
  since: string;
  /** Each video's last row with a view count from here to `since` is its starting row. */
  baseSince: string;
}

/**
 * The history read's bounds, anchored to the sweep's last measurement rather than to the job's
 * clock (#411): when the sweep has been off for days, a scan counted back from "now" would start
 * after the 30-day window opens, and the window would start from an older row than it should.
 * Without a measurement (nothing swept yet), `nowIso` is the cutoff.
 */
export function musicHistoryBounds(measuredAt: string | null, nowIso: string): MusicHistoryBounds {
  const measuredMs = measuredAt === null ? Number.NaN : Date.parse(measuredAt);
  const cutoffMs = Number.isFinite(measuredMs) ? measuredMs : Date.parse(nowIso);
  const sinceMs = cutoffMs - MUSIC_HISTORY_ACTIVE_DAYS * MS_PER_DAY;
  return {
    cutoff: new Date(cutoffMs).toISOString(),
    since: new Date(sinceMs).toISOString(),
    baseSince: new Date(sinceMs - MUSIC_HISTORY_BASE_DAYS * MS_PER_DAY).toISOString(),
  };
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

/** What every song's window growth reads besides its own samples. */
interface GrowthContext {
  samplesByVideo: ReadonlyMap<string, readonly GrowthSample[]>;
  /** The sweep days, plus the measurement's own day. */
  sweepDays: readonly string[] | undefined;
  measuredAt: string | null;
  /** `measuredAt` in ms; readings after it are ignored. NaN without one. */
  cutoffMs: number;
  sweepDaysOnlyFrom: string | null;
}

/**
 * The context every song shares. The measurement's day is a sweep day, so every series ends on
 * it; but from the run log's first day (#412), only when a complete run finished on it: a run
 * that stopped partway measures no one, so then every series ends on the last complete run's day.
 */
function growthContext(input: MusicRankingsInput): GrowthContext {
  const measuredAt = input.measuredAt ?? null;
  const cutoffMs = measuredAt === null ? Number.NaN : Date.parse(measuredAt);
  const sweepDaysOnlyFrom = input.sweepDaysOnlyFrom ?? null;
  let sweepDays = input.sweepDays;
  if (Number.isFinite(cutoffMs)) {
    const cutoffDay = new Date(cutoffMs).toISOString().slice(0, 10);
    if (sweepDaysOnlyFrom === null || cutoffDay < sweepDaysOnlyFrom) {
      sweepDays = [...(sweepDays ?? []), cutoffDay];
    }
  }
  return {
    samplesByVideo: input.samplesByVideo,
    sweepDays,
    measuredAt,
    cutoffMs,
    sweepDaysOnlyFrom,
  };
}

/** The window growth of one song's aggregate view series (carry-forward endpoints via growth.ts). */
function windowGrowth(
  song: MusicSong,
  context: GrowthContext,
  windowDays: number,
): MusicRankingEntry | null {
  const { samplesByVideo, sweepDays, measuredAt, cutoffMs, sweepDaysOnlyFrom } = context;
  const samples: GrowthSample[] = [];
  const publishedAt = new Map<string, string>();
  for (const ref of song.videos) {
    const videoSamples = samplesByVideo.get(ref.videoId);
    if (!videoSamples) continue;
    for (const sample of videoSamples) {
      // After the cutoff: a sweep still running when the job read (#411). Not this board's data.
      if (Number.isFinite(cutoffMs) && Date.parse(sample.capturedAt) > cutoffMs) continue;
      samples.push(sample);
    }
    publishedAt.set(ref.videoId, ref.startedAt);
  }
  if (samples.length === 0) return null;

  // Reuse the desktop growth geometry verbatim: per-(video, day) dedupe + carry-forward aggregate,
  // then `viewsGained` is the window's endpoint delta. A short/hidden history yields hasData:false
  // or a null/≤0 gain, which we drop — no fabricated momentum. With the publish times (#411), a
  // version read for the first time inside the window (ingested late, or its earlier rows outside
  // the job's scan) adds nothing. One published inside it counts every view it has only when the
  // song has an older version, whose readings give the series a day before it went up; a song's
  // only version has no such day, so its gain runs from its first reading.
  // With the sweep days and the board-wide `measuredAt`, every song's series runs to the same last
  // sweep day, and a version not read inside the window carries its count, so it adds 0. From the
  // run log's first day, a day with only a stopped run is no point for any song (#412).
  const series = buildGrowthSeries(samples, {
    windowDays,
    publishedAt,
    sweepDays,
    measuredAt,
    sweepDaysOnlyFrom,
  });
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
  context: GrowthContext,
  windowDays: number,
  topN: number,
): MusicRankingEntry[] {
  return songs
    .map((song) => windowGrowth(song, context, windowDays))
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
  const { songs, observationStart, nowIso } = input;
  const context = growthContext(input);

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
    rising7d: rankWindow(songs, context, 7, topN),
    rising30d: rankWindow(songs, context, 30, topN),
    newArrivals: newArrivals.slice(0, topN),
    topN,
    newArrivalWindowDays,
  };
}
