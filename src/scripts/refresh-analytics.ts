/**
 * Derived-analytics sweep — milestones + devotion + replay + growth + music + macro
 * associations (Phase 1–3).
 *
 * From a single keyset scan of `streams` (plus a few separate windowed `video_stats_history`
 * queries and a scoped scan of the music slice) it derives several rollups and writes them to seven
 * tables (`docs/YOUTUBE_ANALYTICS_SPEC.md` §3.5/§4.4, §3.6/§4.5, all §5.2; music: epic
 * #153 / issue #158):
 *
 *   - `talent_milestones`   — per talent, celebratory personal bests: the most-viewed
 *                             stream and the highest "Nth stream of a game".
 *   - `talent_devotion`     — per talent, the view-weighted warmth/conversation engagement
 *                             ratios + most-loved upload (#112).
 *   - `talent_replay`       — per talent, the bounded "Resonance Replay" story: downsampled
 *                             bar-chart-race frames + comment-velocity event chapters (#133),
 *                             read from a separate per-talent windowed `video_stats_history`
 *                             query, not the keyset scan.
 *   - `music_songs`         — per canonical song key, the `cover`/`original` slice grouped into the
 *                             per-song rollup the hub/rankings read (#158), from a separate scoped
 *                             scan of the music slice (streams ⋈ latest `video_stats` + participants),
 *                             rebuilt wholesale each run.
 *   - `music_video_gains`   — per music video, the views gained in its last 7 days (「この7日」,
 *                             #432), from `video_stats` + one newest-history-row lookup per video,
 *                             rebuilt wholesale each run.
 *   - `analytics_snapshots` — whole-dataset curated rollups, one keyed JSONB row each:
 *                             `'tag_engagement'` (tag/game → median engagement density),
 *                             `'activity_heatmap'` (day-of-week/hour → stream activity
 *                             volume), `'now_rising'` (top-N streams by per-talent
 *                             baseline-relative view velocity, #111), `'fandom_pulse'`
 *                             (roster-wide summed view velocity per sweep, #113),
 *                             `'comebacks'` (older dormant streams surging again, #123), and
 *                             `'music_rankings'` (songs — never talents — by 7-/30-day view growth +
 *                             newest arrivals, #158) — the velocity/growth ones read from separate
 *                             windowed `video_stats_history` queries, not the keyset scan —
 *                             plus the collab view's `'collab_suggestions'` (#491), `'collab_share'`
 *                             and `'collab_egos'` (#490), from the keyset scan.
 *
 *   1. SELECT talents             — the roster ids.
 *   2. scan streams in id-chunks  — keyset pagination keeps memory flat (LEFT JOIN
 *                                   `video_stats` for the view/like/comment counts);
 *                                   only the per-talent milestone/devotion *state* and
 *                                   the (bounded) association accumulators are
 *                                   retained, never the raw titles or whole list.
 *   3. accumulate                 — milestone state via `_milestones.ts`; tag-density
 *                                   and day/hour buckets via `_associations.ts`.
 *   4a. per talent: UPSERT        — its `talent_milestones` on the (talent_id, kind) PK.
 *   4b. UPSERT snapshots          — finalize the macro associations and UPSERT each on
 *                                   the `analytics_snapshots.key` PK. All writes are
 *                                   idempotent, so the job is safe to re-run/overlap.
 *   5. revalidate (best-effort)   — once every write lands, POST the deployed app's
 *                                   `/api/revalidate-analytics` so the dashboards bust
 *                                   `ANALYTICS_TAG` from the next visit on (#114); a local run
 *                                   or a failed ping is logged and skipped, never fatal.
 *
 * **Zero YouTube API calls** — titles, tags, and counts are already in the DB; this
 * job does no external I/O at all (so it needs no `YOUTUBE_API_KEY`, only
 * `POSTGRES_URL`). It runs nightly *after* the metrics sweep so it reads fresh counts.
 *
 * Like `src/scripts/refresh-metrics.ts`, this is a standalone Node script: it builds
 * its own node-postgres Drizzle client from `POSTGRES_URL` rather than importing the
 * `server-only` `@/db/client`, so it runs under tsx in CI. The pure derivation logic lives
 * in the unit-tested `./_milestones`, `./_associations`, `./_devotion`,
 * `./_now-rising`, `./_fandom-pulse`, `./_comeback`, `./_prediction`, `./_replay`, and `./_music`
 * modules.
 *
 * Usage:   npx tsx src/scripts/refresh-analytics.ts
 * Env:     POSTGRES_URL  (loaded from .env.local for local runs; provided directly
 *          by CI and the scheduled job: on AWS since 2026-12-02, from SSM via
 *          scripts/jobs/with-secrets.sh). Optional: MAX_DB_FAILED threshold.
 */
import { config } from 'dotenv';
import { arrayOverlaps, asc, eq, gt, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

import { channelHostOf, videoOwnerIds } from '@/data/shared-channel';
import { ownStreams } from '@/db/own-streams';
import {
  analyticsSnapshots,
  musicSongs,
  musicVideoGains,
  schema,
  streamParticipants,
  streams,
  talentDevotion,
  talentGrowth,
  talentMilestones,
  talentReplay,
  talents,
  videoStats,
} from '@/db/schema';
import { ANALYTICS_TAG } from '@/db/tags';
import {
  accumulateCollabSnapshot,
  COLLAB_EGOS_KEY,
  COLLAB_SHARE_KEY,
  COLLAB_SUGGESTIONS_KEY,
  createCollabSnapshotAccumulator,
  finalizeCollabSnapshot,
} from '@/domain/collab/collab-snapshot';
import { STREAM_CATEGORIES } from '@/domain/tag/tags';
import { buildGrowthSeries, type GrowthSample, shouldStoreGrowth } from '@/domain/talent/growth';
import type { StreamKind } from '@/domain/types';
import { buildSongTagStoplist, MUSIC_SLICE_CATEGORIES } from '@/domain/video/music';
import { canonicalTagForSongKey, KNOWN_SERIES } from '@/ingestion/tags';

import {
  accumulateActivityHeatmap,
  accumulateTagEngagement,
  createActivityHeatmapAccumulator,
  createTagEngagementAccumulator,
  finalizeActivityHeatmap,
  finalizeTagEngagement,
} from './_associations';
import { buildComebacks, type ComebackVideo } from './_comeback';
import {
  accumulateAirtime,
  accumulateBranchMatrix,
  accumulateCategoryTrends,
  type CategoryTrendsAccumulator,
  createAirtimeAccumulator,
  createBranchMatrixAccumulator,
  createCategoryTrendsAccumulator,
  type DashboardStream,
  finalizeAirtime,
  finalizeBranchMatrix,
  finalizeCategoryTrends,
} from './_dashboard';
import {
  accumulateDevotion,
  createDevotionAccumulator,
  type DevotionAccumulator,
  finalizeDevotion,
} from './_devotion';
import { buildFandomPulse, type FandomPulseVideo, MAX_PULSE_POINTS } from './_fandom-pulse';
import {
  accumulateMilestoneStream,
  createAccumulator,
  finalizeMilestones,
  type MilestoneAccumulator,
} from './_milestones';
import {
  buildMusicRankings,
  groupMusicSongs,
  MUSIC_HISTORY_ACTIVE_DAYS,
  MUSIC_HISTORY_BASE_DAYS,
  type MusicHistoryBounds,
  type MusicSongVideo,
  musicHistoryBounds,
} from './_music';
import { buildNowRising, MAX_SPARK_POINTS, type NowRisingVideo } from './_now-rising';
import { buildPredictions, type PredictionVideo } from './_prediction';
import { buildReplay, type ReplayVideo } from './_replay';
import { buildSongGains, GAIN_WINDOW_DAYS, type SongGainInput } from './_song-gains';
import { buildSweepDays, METRICS_SWEEPS_KEY, parseSweepRuns, type SweepDays } from './_sweep-log';
import type { VelocitySample } from './_velocity';

// Default to .env.local; set ENV_FILE=.env.production to target another DB.
config({ path: process.env.ENV_FILE ?? '.env.local' });

/** Rows per keyset page when scanning streams — bounds memory, table-size-agnostic. */
const SCAN_CHUNK = 1000;
/**
 * Minimum qualifying-stream count a tag needs before its median engagement density is
 * published into the `tag_engagement` snapshot. The small-sample guard (spec §3.6) that
 * keeps a tag carried by a handful of streams from publishing a noisy figure.
 */
const MIN_TAG_SAMPLE = 5;
/** `analytics_snapshots.key` for the tag/game → median engagement-density association. */
const TAG_ENGAGEMENT_KEY = 'tag_engagement';
/** `analytics_snapshots.key` for the day-of-week/hour → activity-volume association. */
const ACTIVITY_HEATMAP_KEY = 'activity_heatmap';
/** `analytics_snapshots.key` for the prebuilt stream-mix trends (#190, `/tags`). */
const CATEGORY_TRENDS_KEY = 'category_trends';
/** `analytics_snapshots.key` for the prebuilt cross-branch collaboration matrix (#190). */
const BRANCH_MATRIX_KEY = 'branch_matrix';
/** `analytics_snapshots.key` for the prebuilt per-talent hosted-airtime totals (#190). */
const AIRTIME_LEADERBOARD_KEY = 'airtime_leaderboard';
/** `analytics_snapshots.key` for the "Now Rising" baseline-relative velocity board (#111). */
const NOW_RISING_KEY = 'now_rising';
/**
 * Recency window (days) for "Now Rising": a video qualifies only if it has a
 * `video_stats_history` reading within this many days — a long-plateaued stream is not
 * "rising now". Bounds the history scan to the recently-active catalogue.
 */
const NOW_RISING_ACTIVE_DAYS = 3;
/**
 * Most-recent history rows fetched per active video — enough for the newest-two view
 * velocity ({@link buildNowRising} via `computeVelocity`) plus the bounded sparkline series.
 */
const NOW_RISING_HISTORY_ROWS = MAX_SPARK_POINTS;
/** `analytics_snapshots.key` for the "Fandom Pulse" roster heartbeat (#113). */
const FANDOM_PULSE_KEY = 'fandom_pulse';
/**
 * Recency window (days) for "Fandom Pulse": only videos with a `video_stats_history`
 * reading within this many days feed the heartbeat — long-dead videos add no recent sweeps
 * and would only bloat the scan. Sized a little wider than the window the points cover (≈ a
 * week at the twice-daily cadence) so cadence jitter still fills it.
 */
const FANDOM_PULSE_ACTIVE_DAYS = 10;
/**
 * Most-recent history rows fetched per active video for the pulse. `buildFandomPulse` keeps
 * the last {@link MAX_PULSE_POINTS} sweeps, so a couple extra readings cover the leading
 * delta and any cadence jitter; older readings fall outside the window and are dropped.
 */
const FANDOM_PULSE_HISTORY_ROWS = MAX_PULSE_POINTS + 2;
/** `analytics_snapshots.key` for "The Comeback" sleeper-hit board (#123). */
const COMEBACKS_KEY = 'comebacks';
/**
 * Recency window (days) for "The Comeback": a video is only considered if it has a
 * `video_stats_history` reading within this many days — a comeback must be surging *now*, and a
 * resurging video appends a fresh delta row every sweep, so a recent sample is guaranteed.
 */
const COMEBACK_ACTIVE_DAYS = 3;
/**
 * Most-recent history rows fetched per active video for the comeback detector. Larger than the
 * Now Rising window because the detector needs to *see the dormant gap*: with delta-on-change
 * history a long-quiet video has its pre-surge anchor row among its newest rows, and a wider
 * window keeps that anchor (hence the longest-gap baseline) in view for several surge sweeps
 * before it ages off. `buildComebacks` still caps its sparkline to its own `MAX_SPARK_POINTS`.
 */
const COMEBACK_HISTORY_ROWS = 12;
/** `analytics_snapshots.key` for the "Crystal Ball" per-video milestone ETA board (#124). */
const PREDICTIONS_KEY = 'predictions';
/**
 * Recency window (days) for "Crystal Ball": a video is only considered if it has a
 * `video_stats_history` reading within this many days — an ETA is only honest for a video that is
 * *still* gaining, and a growing video appends a fresh delta row every sweep. Bounds the scan to
 * the recently-active catalogue.
 */
const PREDICTION_ACTIVE_DAYS = 7;
/**
 * Most-recent history rows fetched per active video for the linear trend fit. Larger than the Now
 * Rising window (which only needs the newest two) because the regression wants several samples
 * spanning a few days to estimate a stable slope *and* its confidence band; `buildPredictions`
 * needs ≥ `MIN_SAMPLES` usable readings, and these ~16 rows span ≈ a week at the twice-daily cadence.
 */
const PREDICTION_HISTORY_ROWS = 16;
/**
 * Most-recent history rows fetched **per video** for the two per-talent rollups that read a
 * talent's whole catalogue: the Resonance Replay (#133) and the growth series (#190). The replay
 * downsamples to ≤ `MAX_FRAMES` keyframes and the growth series windows to its display range, so
 * this only bounds how far back each video's series can reach — and with delta-on-change history
 * that span is most of a video's tracked life (at daily sweeps, ~200 days). Capped per video (not
 * per talent) so one prolific catalogue can't blow up memory, mirroring the windowed boards'
 * per-video `row_number` cap. No recency filter: both rollups tell the *whole* journey, not just
 * what is active now.
 */
const TALENT_HISTORY_ROWS_PER_VIDEO = 200;
/**
 * How far back (days) the growth series reads every reading and every day the metrics sweep ran
 * (#393). Covers the series' 90-day window, the 7-day velocity look-back before it and slack.
 * Further back, the per-video row cap applies and a day only keeps the points it already has.
 */
const GROWTH_LOOKBACK_DAYS = 120;
/** `analytics_snapshots.key` for the music rising/new-arrivals boards (#158). */
const MUSIC_RANKINGS_KEY = 'music_rankings';
/** Rows per INSERT chunk when rebuilding `music_songs` — bounds the pg bind-parameter count. */
const MUSIC_SONGS_INSERT_CHUNK = 500;
/** Rows per INSERT chunk when rebuilding `music_video_gains` (4 columns each). */
const MUSIC_VIDEO_GAINS_INSERT_CHUNK = 1_000;
/** Abort the best-effort cache-revalidation ping after this long (it must never hang the job). */
const REVALIDATE_TIMEOUT_MS = 30_000;

const message = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set — add it to .env.local (or the job env)`);
  return value;
}

/** Read a positive-integer threshold from the env, falling back to `fallback`. */
function threshold(name: string, fallback: number): number {
  const parsed = Number.parseInt(process.env[name] ?? '', 10);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : fallback;
}

type Db = ReturnType<typeof drizzle<typeof schema>>;

interface Counts {
  /** Talents in the roster. */
  talents: number;
  /** Stream rows scanned. */
  streamsScanned: number;
  /** Talents that ended up with ≥1 milestone. */
  talentsWithMilestones: number;
  /** Total `talent_milestones` rows UPSERTed. */
  milestonesWritten: number;
  /** `talent_devotion` rows UPSERTed (talents with ≥1 view-counted upload). */
  devotionWritten: number;
  /** `talent_replay` rows UPSERTed (talents with enough history to animate). */
  replayWritten: number;
  /** Talents whose growth series had enough points to store (#190). */
  growthWritten: number;
  /** `analytics_snapshots` rows UPSERTed (the curated macro associations + Now Rising). */
  snapshotsWritten: number;
  /** Streams ranked onto the curated Now Rising board (the top-N kept). */
  nowRisingRanked: number;
  /** Sweep points kept on the curated Fandom Pulse heartbeat (the windowed series). */
  fandomPulsePoints: number;
  /** Streams flagged onto the curated Comeback board (the top-N kept). */
  comebacksFlagged: number;
  /** Streams with a Crystal Ball milestone ETA on the curated board (the top-N kept). */
  predictionsRanked: number;
  /** `music_songs` rows rebuilt (one per canonical song key, #158). */
  musicSongsWritten: number;
  /** `music_video_gains` rows rebuilt: music videos with a known 「この7日」 (#432). */
  musicVideoGainsWritten: number;
  /** Songs on the curated 7-day music rising board (the top-N kept). */
  musicRising7d: number;
  /** Songs on the curated 30-day music rising board (the top-N kept). */
  musicRising30d: number;
  /** Songs on the curated music new-arrivals board (the top-N kept). */
  musicNewArrivals: number;
  /** Per-talent term rebuild / milestone UPSERT, or a snapshot UPSERT, that rejected. */
  dbFailed: number;
}

/** One scanned stream: the columns the term, milestone, association, and dashboard passes consume. */
interface ScanRow {
  id: string;
  title: string;
  hostId: string;
  startedAt: Date;
  tags: string[];
  /** Live minutes — airtime and the trends' "minutes" metric (#190). */
  durationMin: number;
  /** `solo` | `collab` — only collabs count into the branch matrix (#190). */
  kind: StreamKind;
  /** Everyone on the stream, including the host; `[]` when the join table has no rows (#190). */
  participantIds: string[];
  /** Latest `video_stats.view_count`; `null` when hidden/absent or not yet swept. */
  viewCount: number | null;
  /** Latest `video_stats.like_count`; `null` when the uploader hid likes. */
  likeCount: number | null;
  /** Latest `video_stats.comment_count`; `null` when comments are disabled. */
  commentCount: number | null;
}

/**
 * Walk every stream in ascending-id chunks, invoking `onChunk` per batch. Keyset
 * pagination (`id > cursor`) keeps memory flat regardless of table size (mirrors
 * `normalize-tags.ts`); ids never move, so the scan is stable. The LEFT JOIN to
 * `video_stats` carries each stream's latest view/like/comment counts for the
 * milestone and engagement-density passes — left, not inner, so a stream not yet
 * swept (no stats row) is still scanned with `null` counts rather than dropped.
 *
 * The participant ids come from a correlated `array_agg` rather than a join, so one row
 * per stream comes back regardless of collaborator count (a join would multiply every
 * other pass's rows). It reads `stream_participants` through its `(stream_id, talent_id)`
 * primary key, and `coalesce` turns "no rows" into `[]` instead of `NULL` (#190).
 */
async function scanStreams(db: Db, onChunk: (rows: ScanRow[]) => void): Promise<number> {
  let cursor = '';
  let total = 0;
  for (;;) {
    const rows = await db
      .select({
        id: streams.id,
        title: streams.title,
        hostId: streams.hostId,
        startedAt: streams.startedAt,
        tags: streams.tags,
        durationMin: streams.durationMin,
        kind: streams.kind,
        participantIds: sql<string[]>`coalesce((
          select array_agg(sp.talent_id)
          from stream_participants sp
          where sp.stream_id = ${streams.id}
        ), '{}')`.as('participant_ids'),
        viewCount: videoStats.viewCount,
        likeCount: videoStats.likeCount,
        commentCount: videoStats.commentCount,
      })
      .from(streams)
      .leftJoin(videoStats, eq(videoStats.videoId, streams.id))
      .where(gt(streams.id, cursor))
      .orderBy(asc(streams.id))
      .limit(SCAN_CHUNK);
    if (rows.length === 0) break;
    onChunk(rows);
    total += rows.length;
    cursor = rows[rows.length - 1].id;
    if (rows.length < SCAN_CHUNK) break;
  }
  return total;
}

/**
 * One raw `db.execute` row from the Now Rising history query (pg returns int8 as text). A
 * `type` (not an `interface`) so it carries an implicit index signature and satisfies
 * `db.execute`'s `Record<string, unknown>` row constraint.
 */
type RawHistoryRow = {
  video_id: string;
  captured_at: Date | string;
  view_count: string | null;
  like_count: string | null;
  comment_count: string | null;
  host_id: string;
  title: string;
};

/** Coerce a pg int8 column (returned as a string, or null when hidden/absent) to a number. */
function toNumber(value: string | null): number | null {
  return value === null ? null : Number(value);
}

/**
 * Fetch the recently-active catalogue's last {@link NOW_RISING_HISTORY_ROWS} history rows
 * per video, grouped into {@link NowRisingVideo}s for the Now Rising ranking.
 *
 * A window function (`row_number() OVER (PARTITION BY video_id ORDER BY captured_at DESC)`)
 * keeps only each video's newest readings; the `active` CTE first restricts to videos with
 * a sample inside {@link NOW_RISING_ACTIVE_DAYS} so a long-finished stream — which would
 * have no recent rows — never enters the scan. Both use the `(video_id, captured_at)` PK
 * index. The recency filter is the job's wall-clock concern (`now()`), kept out of the pure
 * `_now-rising.ts` so the ranking stays deterministic. Counts arrive as int8 text and are
 * coerced; a hidden like/comment stays `null`.
 */
async function fetchNowRisingInputs(db: Db): Promise<NowRisingVideo[]> {
  const result = await db.execute<RawHistoryRow>(sql`
    WITH active AS (
      SELECT DISTINCT video_id
      FROM video_stats_history
      WHERE captured_at >= now() - (${NOW_RISING_ACTIVE_DAYS}::int * interval '1 day')
    ),
    ranked AS (
      SELECT
        h.video_id, h.captured_at, h.view_count, h.like_count, h.comment_count,
        row_number() OVER (PARTITION BY h.video_id ORDER BY h.captured_at DESC) AS rn
      FROM video_stats_history h
      JOIN active a ON a.video_id = h.video_id
    )
    SELECT
      r.video_id, r.captured_at, r.view_count, r.like_count, r.comment_count,
      s.host_id, s.title
    FROM ranked r
    JOIN streams s ON s.id = r.video_id
    WHERE r.rn <= ${NOW_RISING_HISTORY_ROWS}
    ORDER BY r.video_id, r.captured_at ASC
  `);

  // Rows arrive grouped by video_id (ORDER BY video_id, captured_at), so fold consecutive
  // rows into one video's ascending sample list.
  const byVideo = new Map<string, NowRisingVideo & { samples: VelocitySample[] }>();
  for (const row of result.rows) {
    let video = byVideo.get(row.video_id);
    if (!video) {
      video = { videoId: row.video_id, talentId: row.host_id, title: row.title, samples: [] };
      byVideo.set(row.video_id, video);
    }
    video.samples.push({
      capturedAt: new Date(row.captured_at).toISOString(),
      viewCount: toNumber(row.view_count),
      likeCount: toNumber(row.like_count),
      commentCount: toNumber(row.comment_count),
    });
  }
  return [...byVideo.values()];
}

/**
 * One raw `db.execute` row from the Comeback history query — {@link RawHistoryRow} plus the
 * stream's `started_at`, which the detector needs to compute each video's age (the dormancy gate).
 */
type RawComebackRow = RawHistoryRow & { started_at: Date | string };

/**
 * Fetch the recently-active catalogue's last {@link COMEBACK_HISTORY_ROWS} history rows per video,
 * grouped into {@link ComebackVideo}s (with each stream's publish time) for "The Comeback" detector.
 *
 * Same bounded shape as {@link fetchNowRisingInputs} — an `active` CTE inside
 * {@link COMEBACK_ACTIVE_DAYS} + a per-video `row_number` cap, both on the `(video_id, captured_at)`
 * PK index — but it keeps a few more rows per video (the dormant-gap baseline needs to see beyond the
 * surge) and additionally joins `streams.started_at` as `publishedAt` for the age gate. Counts arrive
 * as int8 text and are coerced; a hidden like/comment stays `null`.
 */
async function fetchComebackInputs(db: Db): Promise<ComebackVideo[]> {
  const result = await db.execute<RawComebackRow>(sql`
    WITH active AS (
      SELECT DISTINCT video_id
      FROM video_stats_history
      WHERE captured_at >= now() - (${COMEBACK_ACTIVE_DAYS}::int * interval '1 day')
    ),
    ranked AS (
      SELECT
        h.video_id, h.captured_at, h.view_count, h.like_count, h.comment_count,
        row_number() OVER (PARTITION BY h.video_id ORDER BY h.captured_at DESC) AS rn
      FROM video_stats_history h
      JOIN active a ON a.video_id = h.video_id
    )
    SELECT
      r.video_id, r.captured_at, r.view_count, r.like_count, r.comment_count,
      s.host_id, s.title, s.started_at
    FROM ranked r
    JOIN streams s ON s.id = r.video_id
    WHERE r.rn <= ${COMEBACK_HISTORY_ROWS}
    ORDER BY r.video_id, r.captured_at ASC
  `);

  // Rows arrive grouped by video_id (ORDER BY video_id, captured_at), so fold consecutive rows
  // into one video's ascending sample list.
  const byVideo = new Map<string, ComebackVideo & { samples: VelocitySample[] }>();
  for (const row of result.rows) {
    let video = byVideo.get(row.video_id);
    if (!video) {
      video = {
        videoId: row.video_id,
        talentId: row.host_id,
        title: row.title,
        publishedAt: new Date(row.started_at).toISOString(),
        samples: [],
      };
      byVideo.set(row.video_id, video);
    }
    video.samples.push({
      capturedAt: new Date(row.captured_at).toISOString(),
      viewCount: toNumber(row.view_count),
      likeCount: toNumber(row.like_count),
      commentCount: toNumber(row.comment_count),
    });
  }
  return [...byVideo.values()];
}

/**
 * Fetch the recently-active catalogue's last {@link PREDICTION_HISTORY_ROWS} history rows per video,
 * grouped into {@link PredictionVideo}s for "Crystal Ball" milestone-ETA estimation.
 *
 * Same bounded shape as {@link fetchNowRisingInputs} — an `active` CTE inside
 * {@link PREDICTION_ACTIVE_DAYS} + a per-video `row_number` cap, both on the `(video_id, captured_at)`
 * PK index — but it keeps more rows per video because the linear fit wants several samples spanning a
 * few days to estimate a stable slope and its confidence band (not just the newest two). Counts
 * arrive as int8 text and are coerced; only `view_count` feeds the fit, but the shared
 * {@link RawHistoryRow} carries like/comment too (a hidden view stays `null` and is dropped upstream).
 */
async function fetchPredictionInputs(db: Db): Promise<PredictionVideo[]> {
  const result = await db.execute<RawHistoryRow>(sql`
    WITH active AS (
      SELECT DISTINCT video_id
      FROM video_stats_history
      WHERE captured_at >= now() - (${PREDICTION_ACTIVE_DAYS}::int * interval '1 day')
    ),
    ranked AS (
      SELECT
        h.video_id, h.captured_at, h.view_count, h.like_count, h.comment_count,
        row_number() OVER (PARTITION BY h.video_id ORDER BY h.captured_at DESC) AS rn
      FROM video_stats_history h
      JOIN active a ON a.video_id = h.video_id
    )
    SELECT
      r.video_id, r.captured_at, r.view_count, r.like_count, r.comment_count,
      s.host_id, s.title
    FROM ranked r
    JOIN streams s ON s.id = r.video_id
    WHERE r.rn <= ${PREDICTION_HISTORY_ROWS}
    ORDER BY r.video_id, r.captured_at ASC
  `);

  // Rows arrive grouped by video_id (ORDER BY video_id, captured_at), so fold consecutive rows
  // into one video's ascending sample list.
  const byVideo = new Map<string, PredictionVideo & { samples: VelocitySample[] }>();
  for (const row of result.rows) {
    let video = byVideo.get(row.video_id);
    if (!video) {
      video = { videoId: row.video_id, talentId: row.host_id, title: row.title, samples: [] };
      byVideo.set(row.video_id, video);
    }
    video.samples.push({
      capturedAt: new Date(row.captured_at).toISOString(),
      viewCount: toNumber(row.view_count),
      likeCount: toNumber(row.like_count),
      commentCount: toNumber(row.comment_count),
    });
  }
  return [...byVideo.values()];
}

/**
 * One raw `db.execute` row from the per-talent Replay history query — the counts plus the stream
 * title for the racer label / chapter caption (pg returns int8 as text). No host column: the query
 * is already scoped to one talent.
 */
type RawReplayRow = {
  video_id: string;
  captured_at: Date | string;
  view_count: string | null;
  like_count: string | null;
  comment_count: string | null;
  title: string;
  started_at: Date | string;
};

/**
 * One talent's history, as the two per-talent rollups read it. Replay gets each video's newest
 * {@link TALENT_HISTORY_ROWS_PER_VIDEO} rows, as before. Growth also gets every reading in the last
 * {@link GROWTH_LOOKBACK_DAYS} days and the last one before them (#393), and each publish time.
 */
interface TalentHistory {
  replay: ReplayVideo[];
  growth: GrowthSample[];
  publishedAt: Map<string, string>;
}

/**
 * Fetch one talent's hosted videos' history for the Resonance Replay ({@link buildReplay}) and the
 * growth series ({@link buildGrowthSeries}, #190) in one read, so the job's heaviest query is not
 * run twice.
 *
 * A row is kept when any of these hold:
 * - it is among the video's newest {@link TALENT_HISTORY_ROWS_PER_VIDEO} rows — the whole-journey
 *   cap the replay has always used, so one prolific catalogue can't blow up memory;
 * - it is inside the last {@link GROWTH_LOOKBACK_DAYS} days (#393). The cap alone could drop
 *   in-window readings of a busy video, and the growth series would then carry the oldest kept
 *   reading back over them and lose real gains. The days bound it: at two sweeps a day, at most
 *   ~240 rows a video, and only for videos that changed on every sweep;
 * - it is the video's last reading before those days, so the window starts from a real total.
 *
 * Only the capped rows go to the replay, so its frames are unchanged. Counts arrive as int8 text
 * and are coerced; a hidden like/comment stays `null`. Rows arrive grouped by `video_id`
 * (ORDER BY `video_id, captured_at`), so consecutive rows fold into one video's ascending list.
 *
 * Each of the three is its own range scan of the `(video_id, captured_at)` PK index per video
 * (#415): the newest rows (`LIMIT`), the rows since the bound, and the one row before it. So a
 * video's rows older than all three are never read, and the read does not grow with the whole
 * history (before #415, two window functions ran over every row of every video first). A row
 * picked by more than one is returned once, kept for the replay when the cap picked it.
 */
async function fetchTalentHistory(db: Db, talentId: string): Promise<TalentHistory> {
  const result = await db.execute<RawReplayRow & { in_cap: boolean }>(sql`
    WITH videos AS (
      SELECT id, title, started_at FROM streams WHERE ${ownStreams(talentId)}
    ),
    bound AS (
      SELECT now() - (${GROWTH_LOOKBACK_DAYS}::int * interval '1 day') AS since
    ),
    picked AS (
      SELECT c.video_id, c.captured_at, c.view_count, c.like_count, c.comment_count,
             true AS in_cap
      FROM videos v
      CROSS JOIN LATERAL (
        SELECT h.video_id, h.captured_at, h.view_count, h.like_count, h.comment_count
        FROM video_stats_history h
        WHERE h.video_id = v.id
        ORDER BY h.captured_at DESC
        LIMIT ${TALENT_HISTORY_ROWS_PER_VIDEO}
      ) c
      UNION ALL
      SELECT h.video_id, h.captured_at, h.view_count, h.like_count, h.comment_count,
             false AS in_cap
      FROM videos v
      CROSS JOIN bound b
      JOIN video_stats_history h ON h.video_id = v.id AND h.captured_at >= b.since
      UNION ALL
      SELECT p.video_id, p.captured_at, p.view_count, p.like_count, p.comment_count,
             false AS in_cap
      FROM videos v
      CROSS JOIN bound b
      CROSS JOIN LATERAL (
        SELECT h.video_id, h.captured_at, h.view_count, h.like_count, h.comment_count
        FROM video_stats_history h
        WHERE h.video_id = v.id AND h.captured_at < b.since
        ORDER BY h.captured_at DESC
        LIMIT 1
      ) p
    )
    SELECT
      r.video_id, r.captured_at, r.view_count, r.like_count, r.comment_count, v.title,
      v.started_at, bool_or(r.in_cap) AS in_cap
    FROM picked r
    JOIN videos v ON v.id = r.video_id
    GROUP BY
      r.video_id, r.captured_at, r.view_count, r.like_count, r.comment_count, v.title,
      v.started_at
    ORDER BY r.video_id, r.captured_at ASC
  `);

  const replay = new Map<string, ReplayVideo & { samples: VelocitySample[] }>();
  const growth: GrowthSample[] = [];
  const publishedAt = new Map<string, string>();
  for (const row of result.rows) {
    const sample: VelocitySample = {
      capturedAt: new Date(row.captured_at).toISOString(),
      viewCount: toNumber(row.view_count),
      likeCount: toNumber(row.like_count),
      commentCount: toNumber(row.comment_count),
    };
    growth.push({ videoId: row.video_id, ...sample });
    if (!publishedAt.has(row.video_id)) {
      publishedAt.set(row.video_id, new Date(row.started_at).toISOString());
    }
    if (!row.in_cap) continue;
    let video = replay.get(row.video_id);
    if (!video) {
      video = {
        videoId: row.video_id,
        title: row.title,
        samples: [],
        publishedAt: publishedAt.get(row.video_id) ?? null,
      };
      replay.set(row.video_id, video);
    }
    video.samples.push(sample);
  }
  return { replay: [...replay.values()], growth, publishedAt };
}

/**
 * The days the metrics sweep measured (#393, #412, #415), from its run log (`_sweep-log.ts`): a
 * day counts when a run that reached every video finished on it, and for a talent only when that
 * run also read their videos. One small row.
 *
 * Before the log starts (runs from before #412 have no record), the days come from the older
 * evidence: a day with any `channel_stats_history` row in the last {@link GROWTH_LOOKBACK_DAYS}
 * days. Every run sweeps the channels first and their totals change on every run, so it is the
 * same "the sweep ran" signal the days with any `video_stats_history` row gave before (#393), and
 * it cannot tell a run stopped partway from a full one either; but that table holds ~50 rows a
 * run, so this read stays small, unlike a scan of the video history (no index starts with
 * `captured_at`). It is skipped once the log covers the whole look-back.
 */
async function fetchSweepDays(db: Db): Promise<SweepDays> {
  const [logRow] = await db
    .select({ payload: analyticsSnapshots.payload })
    .from(analyticsSnapshots)
    .where(eq(analyticsSnapshots.key, METRICS_SWEEPS_KEY));
  const runs = parseSweepRuns(logRow?.payload);
  const since = new Date(Date.now() - GROWTH_LOOKBACK_DAYS * 86_400_000).toISOString().slice(0, 10);
  const logged = buildSweepDays(runs, []);
  if (logged.loggedFrom !== null && logged.loggedFrom <= since) return logged;
  const legacy = await db.execute<{ day: string }>(sql`
    SELECT DISTINCT to_char(captured_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day
    FROM channel_stats_history
    WHERE captured_at >= now() - (${GROWTH_LOOKBACK_DAYS}::int * interval '1 day')
  `);
  return buildSweepDays(
    runs,
    legacy.rows.map((row) => row.day),
  );
}

/**
 * When each talent's hosted videos were last measured: `max(video_stats.fetched_at)` per host
 * (#393). Every sweep stamps `fetched_at` on the videos it read, changed or not, so this is the
 * talent page's "views updated" date — the latest history row is only the latest *change*.
 * Keyed by `channelHostOf`: a shared channel is measured as one.
 */
async function fetchMeasuredAtByTalent(db: Db): Promise<Map<string, string>> {
  const result = await db.execute<{ host_id: string; measured_at: Date | string | null }>(sql`
    SELECT s.host_id, max(vs.fetched_at) AS measured_at
    FROM video_stats vs
    JOIN streams s ON s.id = vs.video_id
    GROUP BY s.host_id
  `);
  const byTalent = new Map<string, string>();
  for (const row of result.rows) {
    if (row.measured_at === null) continue;
    const host = channelHostOf(row.host_id);
    const measuredAt = new Date(row.measured_at).toISOString();
    if (measuredAt > (byTalent.get(host) ?? '')) byTalent.set(host, measuredAt);
  }
  return byTalent;
}

/**
 * One raw `db.execute` row from the Fandom Pulse history query. Leaner than
 * {@link RawHistoryRow} — the pulse is roster-wide, so it needs no per-video title/host.
 */
type RawPulseRow = {
  video_id: string;
  captured_at: Date | string;
  view_count: string | null;
  like_count: string | null;
  comment_count: string | null;
};

/**
 * Fetch the recently-active catalogue's last {@link FANDOM_PULSE_HISTORY_ROWS} history rows
 * per video, grouped into per-video {@link FandomPulseVideo} sample lists for the Fandom
 * Pulse heartbeat.
 *
 * Same bounded shape as {@link fetchNowRisingInputs} (an `active` CTE + a per-video
 * `row_number` cap, both on the `(video_id, captured_at)` PK index) so the nightly scan stays
 * table-size-agnostic — but it keeps a few more rows per video because the pulse needs the
 * *series* of consecutive pairs, not just the newest two, and joins no `streams` row because
 * the heartbeat carries no per-video display fields. Counts arrive as int8 text and are
 * coerced; a hidden like/comment stays `null`.
 */
async function fetchFandomPulseInputs(db: Db): Promise<FandomPulseVideo[]> {
  const result = await db.execute<RawPulseRow>(sql`
    WITH active AS (
      SELECT DISTINCT video_id
      FROM video_stats_history
      WHERE captured_at >= now() - (${FANDOM_PULSE_ACTIVE_DAYS}::int * interval '1 day')
    ),
    ranked AS (
      SELECT
        h.video_id, h.captured_at, h.view_count, h.like_count, h.comment_count,
        row_number() OVER (PARTITION BY h.video_id ORDER BY h.captured_at DESC) AS rn
      FROM video_stats_history h
      JOIN active a ON a.video_id = h.video_id
    )
    SELECT r.video_id, r.captured_at, r.view_count, r.like_count, r.comment_count
    FROM ranked r
    WHERE r.rn <= ${FANDOM_PULSE_HISTORY_ROWS}
    ORDER BY r.video_id, r.captured_at ASC
  `);

  // Rows arrive grouped by video_id (ORDER BY video_id, captured_at), so fold consecutive
  // rows into one video's ascending sample list.
  const byVideo = new Map<string, VelocitySample[]>();
  for (const row of result.rows) {
    let samples = byVideo.get(row.video_id);
    if (!samples) {
      samples = [];
      byVideo.set(row.video_id, samples);
    }
    samples.push({
      capturedAt: new Date(row.captured_at).toISOString(),
      viewCount: toNumber(row.view_count),
      likeCount: toNumber(row.like_count),
      commentCount: toNumber(row.comment_count),
    });
  }
  return [...byVideo.values()].map((samples) => ({ samples }));
}

/**
 * Fetch the whole `cover`/`original` slice (streams ⋈ latest `video_stats`) plus each video's
 * participant edges, grouped into {@link MusicSongVideo}s for the per-song rollup ({@link
 * groupMusicSongs}). The direct analogue of the request-path `getMusicCatalog` read, but run here in
 * the nightly job so the pages never re-group the slice per request (ARCHITECTURE §3). Reads only the
 * latest stats (never history) — the rising boards' time-series is a separate scoped query. A hidden
 * view count stays `null`. Participants are unioned with the host so the talent count spans everyone.
 */
async function fetchMusicInputs(db: Db): Promise<MusicSongVideo[]> {
  const isMusic = arrayOverlaps(streams.tags, [...MUSIC_SLICE_CATEGORIES]);
  const [rows, participantRows] = await Promise.all([
    db
      .select({
        id: streams.id,
        title: streams.title,
        hostId: streams.hostId,
        startedAt: streams.startedAt,
        tags: streams.tags,
        viewCount: videoStats.viewCount,
        fetchedAt: videoStats.fetchedAt,
      })
      .from(streams)
      .leftJoin(videoStats, eq(videoStats.videoId, streams.id))
      .where(isMusic),
    db
      .select({ streamId: streamParticipants.streamId, talentId: streamParticipants.talentId })
      .from(streamParticipants)
      .innerJoin(streams, eq(streams.id, streamParticipants.streamId))
      .where(isMusic),
  ]);

  const participantsByStream = new Map<string, string[]>();
  for (const row of participantRows) {
    const list = participantsByStream.get(row.streamId);
    if (list) list.push(row.talentId);
    else participantsByStream.set(row.streamId, [row.talentId]);
  }

  return rows.map((row) => ({
    videoId: row.id,
    title: row.title,
    hostId: row.hostId,
    // Union the host in defensively so the talent count is honest even if an edge is missing.
    participantIds: [...new Set([row.hostId, ...(participantsByStream.get(row.id) ?? [])])],
    startedAt: row.startedAt.toISOString(),
    tags: row.tags,
    viewCount: row.viewCount,
    fetchedAt: row.fetchedAt === null ? null : row.fetchedAt.toISOString(),
  }));
}

/**
 * One raw `db.execute` row from the music history query (pg returns int8 as text). No host/title —
 * the growth builder only needs the per-video counts + capture time.
 */
type RawMusicHistoryRow = {
  video_id: string;
  captured_at: Date | string;
  view_count: string | null;
  like_count: string | null;
  comment_count: string | null;
};

/**
 * Fetch every history row of the music slice within {@link MUSIC_HISTORY_ACTIVE_DAYS}, grouped per
 * video into {@link GrowthSample} lists for the rising boards ({@link buildMusicRankings} →
 * `buildGrowthSeries`). No per-video row cap (#411): a cap could drop the reading that opens a
 * window, and the series would then carry an older row over it and count too much. The days bound
 * it instead: a row is written only when a count changed, at most once per sweep, so at two sweeps a
 * day a video has at most ~70 rows here. Counts arrive as int8 text and are coerced; a hidden like/comment stays `null`. The
 * literal predicate below must mirror {@link MUSIC_SLICE_CATEGORIES} and the partial index (migration
 * 0018, widened for `dance` in 0020) — the three are one definition expressed in three places.
 *
 * Each video also gets its last row with a view count from the {@link MUSIC_HISTORY_BASE_DAYS} days
 * before those (#411, as the talent growth's #393 read), so a video whose count did not change for a
 * while still starts from a real total. Both ranges count back from `bounds.cutoff`, the sweep's
 * last measurement, not from now ({@link musicHistoryBounds}), and no row after it is read: a
 * sweep still running cannot add a day only some songs have. One `LATERAL … LIMIT 1` per music video: a backward range
 * scan of the `(video_id, captured_at)` PK index between the two bounds, which stops at the first
 * row with a view count — normally the first row it reads (a hidden view count is rare). At most it
 * reads that video's rows of those 90 days (~180 at two sweeps a day), and it returns one row.
 */
async function fetchMusicHistoryInputs(
  db: Db,
  bounds: MusicHistoryBounds,
): Promise<Map<string, GrowthSample[]>> {
  const result = await db.execute<RawMusicHistoryRow>(sql`
    WITH music AS (
      SELECT id FROM streams WHERE tags && ARRAY['cover','original','dance']::text[]
    ),
    bound AS (
      SELECT ${bounds.cutoff}::timestamptz AS cutoff, ${bounds.since}::timestamptz AS since,
             ${bounds.baseSince}::timestamptz AS base_since
    ),
    recent AS (
      SELECT h.video_id, h.captured_at, h.view_count, h.like_count, h.comment_count
      FROM video_stats_history h
      JOIN music m ON m.id = h.video_id
      CROSS JOIN bound b
      WHERE h.captured_at >= b.since AND h.captured_at <= b.cutoff
    ),
    base AS (
      SELECT p.video_id, p.captured_at, p.view_count, p.like_count, p.comment_count
      FROM music m
      CROSS JOIN bound b
      CROSS JOIN LATERAL (
        SELECT h.video_id, h.captured_at, h.view_count, h.like_count, h.comment_count
        FROM video_stats_history h
        WHERE h.video_id = m.id
          AND h.captured_at < b.since
          AND h.captured_at >= b.base_since
          AND h.view_count IS NOT NULL
        ORDER BY h.captured_at DESC
        LIMIT 1
      ) p
    )
    SELECT video_id, captured_at, view_count, like_count, comment_count FROM (
      SELECT video_id, captured_at, view_count, like_count, comment_count FROM recent
      UNION ALL
      SELECT video_id, captured_at, view_count, like_count, comment_count FROM base
    ) rows
    ORDER BY video_id, captured_at ASC
  `);

  const byVideo = new Map<string, GrowthSample[]>();
  for (const row of result.rows) {
    let samples = byVideo.get(row.video_id);
    if (!samples) {
      samples = [];
      byVideo.set(row.video_id, samples);
    }
    samples.push({
      videoId: row.video_id,
      capturedAt: new Date(row.captured_at).toISOString(),
      viewCount: toNumber(row.view_count),
      likeCount: toNumber(row.like_count),
      commentCount: toNumber(row.comment_count),
    });
  }
  return byVideo;
}

/** One raw `db.execute` row from {@link fetchSongGainInputs} (pg returns int8 as text). */
type RawSongGainRow = {
  video_id: string;
  started_at: Date | string;
  view_count: string | null;
  fetched_at: Date | string;
  base_at: Date | string | null;
  base_views: string | null;
};

/**
 * Each music video's latest reading and the newest history row from before its 7 days (#432):
 * the inputs of {@link buildSongGains}. The window starts at the end of the UTC day
 * {@link GAIN_WINDOW_DAYS} days before the reading, i.e. at the start of its day minus 6 days.
 *
 * One `LATERAL … ORDER BY captured_at DESC LIMIT 1` per video, a backward scan of the
 * `(video_id, captured_at)` PK index, so the cost grows with the music videos, not with the
 * history table. The predicate is the music slice ({@link MUSIC_SLICE_CATEGORIES}) plus
 * `singing_stream`, so the talent music page's 歌枠 tab gets its 「この7日」 too.
 */
async function fetchSongGainInputs(db: Db): Promise<SongGainInput[]> {
  const result = await db.execute<RawSongGainRow>(sql`
    SELECT s.id AS video_id, s.started_at, vs.view_count, vs.fetched_at,
           b.captured_at AS base_at, b.view_count AS base_views
    FROM streams s
    JOIN video_stats vs ON vs.video_id = s.id
    LEFT JOIN LATERAL (
      SELECT h.captured_at, h.view_count
      FROM video_stats_history h
      WHERE h.video_id = s.id
        AND h.view_count IS NOT NULL
        -- Day arithmetic on the UTC wall clock, then back to an instant, so the session's
        -- time zone (and any DST change in it) never moves the cutoff.
        AND h.captured_at < (
          date_trunc('day', vs.fetched_at AT TIME ZONE 'UTC')
            - (${GAIN_WINDOW_DAYS - 1}::int * interval '1 day')
        ) AT TIME ZONE 'UTC'
      ORDER BY h.captured_at DESC
      LIMIT 1
    ) b ON true
    WHERE s.tags && ARRAY['cover','original','dance','singing_stream']::text[]
  `);
  const iso = (value: Date | string) => new Date(value).toISOString();
  return result.rows.map((row) => ({
    videoId: row.video_id,
    startedAt: iso(row.started_at),
    viewCount: toNumber(row.view_count),
    fetchedAt: iso(row.fetched_at),
    baseAt: row.base_at === null ? null : iso(row.base_at),
    baseViews: toNumber(row.base_views),
  }));
}

/**
 * The earliest `video_stats_history` capture across the whole music slice — the "since tracking
 * began" date the rising boards annotate themselves with. Unwindowed (unlike {@link
 * fetchMusicHistoryInputs}) because it marks when observation *started*, not recent activity.
 * Returns `null` before any music history exists.
 */
async function fetchMusicObservationStart(db: Db): Promise<string | null> {
  const result = await db.execute<{ observation_start: Date | string | null }>(sql`
    SELECT min(h.captured_at) AS observation_start
    FROM video_stats_history h
    JOIN streams s ON s.id = h.video_id
    WHERE s.tags && ARRAY['cover','original','dance']::text[]
  `);
  const value = result.rows[0]?.observation_start ?? null;
  return value === null ? null : new Date(value).toISOString();
}

/**
 * Best-effort cache bust (#114): ping the deployed app's revalidation Route Handler so the
 * dashboard reflects tonight's rollups from the next visit on rather than waiting out the full
 * `cacheLife('hours')` ISR window. `revalidateTag` is a Next.js server primitive that
 * cannot run from this bare Node script (no request context — see
 * `docs/.../revalidateTag.md`), so we POST to a Bearer-authed route that calls it
 * server-side.
 *
 * Graceful by design (the #114 rule): a local run with no `APP_URL` / `INGEST_API_KEY` logs
 * a skip and returns, and a network/HTTP failure logs a warning but **never throws** — the
 * ISR window is the fallback, so a missed bust must not fail a job whose DB writes already
 * landed. It only ever busts {@link ANALYTICS_TAG}, never an unrelated cache.
 */
async function revalidateAnalyticsCache(): Promise<void> {
  const appUrl = process.env.APP_URL?.replace(/\/+$/, '');
  const apiKey = process.env.INGEST_API_KEY;
  if (!appUrl || !apiKey) {
    console.log('Skipping cache revalidation — APP_URL / INGEST_API_KEY not set (local run?).');
    return;
  }

  const endpoint = `${appUrl}/api/revalidate-analytics`;
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(REVALIDATE_TIMEOUT_MS),
    });
    if (!res.ok) {
      console.warn(
        `! cache revalidation returned ${res.status} — dashboards refresh on the next ISR window`,
      );
      return;
    }
    console.log(`Cache marked stale (${ANALYTICS_TAG}) — the next visit starts the refresh.`);
  } catch (error) {
    console.warn(
      `! cache revalidation request failed — ${message(error)} (ISR window is the fallback)`,
    );
  }
}

async function main(): Promise<void> {
  const connectionString = requireEnv('POSTGRES_URL');
  const maxDbFailed = threshold('MAX_DB_FAILED', 1);

  const pool = new Pool({ connectionString, max: 5 });
  const db = drizzle(pool, { schema });

  const counts: Counts = {
    talents: 0,
    streamsScanned: 0,
    talentsWithMilestones: 0,
    milestonesWritten: 0,
    devotionWritten: 0,
    replayWritten: 0,
    growthWritten: 0,
    snapshotsWritten: 0,
    nowRisingRanked: 0,
    fandomPulsePoints: 0,
    comebacksFlagged: 0,
    predictionsRanked: 0,
    musicSongsWritten: 0,
    musicVideoGainsWritten: 0,
    musicRising7d: 0,
    musicRising30d: 0,
    musicNewArrivals: 0,
    dbFailed: 0,
  };

  try {
    // Preload the roster. The per-talent stages below visit every roster talent, and
    // the scan skips streams whose host is not on it.
    const roster = await db
      .select({
        id: talents.id,
        name: talents.name,
        nameJp: talents.nameJp,
        generation: talents.generation,
      })
      .from(talents);
    counts.talents = roster.length;
    if (roster.length === 0) {
      console.log('No talents in the DB — nothing to refresh.');
      return;
    }
    const rosterIds = new Set(roster.map((t) => t.id));

    // Single scan, several derivations: per-talent milestone state (only the running
    // best-viewed stream + the major-game stream refs, never the whole stream list) and
    // devotion state, plus the whole-dataset macro associations (per-tag densities + a
    // 7×24 grid — both bounded, never the whole stream list).
    const milestonesByTalent = new Map<string, MilestoneAccumulator>();
    const devotionByTalent = new Map<string, DevotionAccumulator>();
    const tagEngagement = createTagEngagementAccumulator();
    const activityHeatmap = createActivityHeatmapAccumulator();
    // Dashboard rollups (#190): the three boards that used to re-derive themselves from
    // the whole `streams` table on every request. All three fold per stream, so they ride
    // along on this same scan and their state stays small (a bucket table
    // per granularity, the collab videos the branch matrix groups into sessions (#426),
    // two integers per talent).
    const categoryTrends: CategoryTrendsAccumulator[] = [
      createCategoryTrendsAccumulator('week'),
      createCategoryTrendsAccumulator('month'),
      createCategoryTrendsAccumulator('year'),
    ];
    const branchMatrix = createBranchMatrixAccumulator(roster);
    const airtime = createAirtimeAccumulator();
    // The collab view's numbers (#490): the share folds per stream; the suggestions (#491)
    // and the partners keep only the streams with two or more people on them.
    const collab = createCollabSnapshotAccumulator();
    counts.streamsScanned = await scanStreams(db, (rows) => {
      for (const row of rows) {
        // Dashboard rollups first, and outside the roster guard below: the request-time
        // builders they replace count every stream (the airtime one drops unknown hosts
        // when it ranks, not when it counts), so folding them here keeps the precomputed
        // numbers identical to what the page used to derive.
        const dashboardStream: DashboardStream = {
          id: row.id,
          title: row.title,
          hostId: row.hostId,
          startedAt: row.startedAt,
          durationMin: row.durationMin,
          kind: row.kind,
          tags: row.tags,
          participantIds: row.participantIds,
        };
        for (const acc of categoryTrends) accumulateCategoryTrends(acc, dashboardStream);
        accumulateBranchMatrix(branchMatrix, dashboardStream);
        accumulateAirtime(airtime, dashboardStream);
        accumulateCollabSnapshot(collab, {
          id: row.id,
          title: row.title,
          hostId: row.hostId,
          startedAt: row.startedAt.toISOString(),
          durationMin: row.durationMin,
          kind: row.kind,
          participantIds: row.participantIds,
          tags: row.tags,
        });

        if (!rosterIds.has(row.hostId)) continue; // host not in roster (shouldn't happen via FK)

        // The host, or both owners of a shared channel (#532). Only these two folds are
        // per talent: everything else in this loop counts the video once.
        for (const ownerId of videoOwnerIds(row)) {
          let milestoneAcc = milestonesByTalent.get(ownerId);
          if (!milestoneAcc) {
            milestoneAcc = createAccumulator();
            milestonesByTalent.set(ownerId, milestoneAcc);
          }
          accumulateMilestoneStream(milestoneAcc, {
            id: row.id,
            startedAt: row.startedAt,
            tags: row.tags,
            viewCount: row.viewCount,
          });

          // Per-talent Devotion Index (#112): fold this upload's latest counts into the
          // talent's view-weighted warmth/conversation ratios. Null-safe — a hidden count is
          // excluded from its ratio (never coerced to 0) inside the pure accumulator.
          let devotionAcc = devotionByTalent.get(ownerId);
          if (!devotionAcc) {
            devotionAcc = createDevotionAccumulator();
            devotionByTalent.set(ownerId, devotionAcc);
          }
          accumulateDevotion(devotionAcc, {
            videoId: row.id,
            title: row.title,
            viewCount: row.viewCount,
            likeCount: row.likeCount,
            commentCount: row.commentCount,
          });
        }

        // Macro associations (cross-talent, whole-dataset): tag → engagement density
        // (null-safe per §3.1, so hidden/zero-view streams are excluded) and the
        // day-of-week/hour activity grid. Both fold over every stream regardless of host.
        accumulateTagEngagement(tagEngagement, {
          tags: row.tags,
          viewCount: row.viewCount,
          likeCount: row.likeCount,
          commentCount: row.commentCount,
        });
        accumulateActivityHeatmap(activityHeatmap, row.startedAt);
      }
    });

    console.log(`Scanned ${counts.streamsScanned} stream(s) across ${counts.talents} talent(s).`);
    // The suggestions look back 30 days from the newest stream scanned (not after now).
    const collabSnapshots = finalizeCollabSnapshot(collab, roster, new Date());

    console.log('Refreshing talent_milestones (most-viewed + Nth-game per talent)…');

    // UPSERT each talent's milestones on the (talent_id, kind) PK. Only talents that
    // hosted ≥1 stream are visited — one with none has no milestone to write. A
    // personal best is monotonic (once earned it is never lost; counts only grow), so
    // an in-place UPSERT keeps "one current row per kind" fresh without a stale sweep.
    // Per talent (not one giant statement) so one rejected row never abandons the rest.
    for (const [talentId, milestoneAcc] of milestonesByTalent) {
      const rows = finalizeMilestones(milestoneAcc).map((m) => ({ talentId, ...m }));
      if (rows.length === 0) continue;

      try {
        await db
          .insert(talentMilestones)
          .values(rows)
          .onConflictDoUpdate({
            target: [talentMilestones.talentId, talentMilestones.kind],
            set: {
              label: sql`excluded.label`,
              streamId: sql`excluded.stream_id`,
              value: sql`excluded.value`,
              achievedAt: sql`excluded.achieved_at`,
              computedAt: sql`now()`,
            },
          });
        counts.talentsWithMilestones += 1;
        counts.milestonesWritten += rows.length;
      } catch (error) {
        counts.dbFailed += 1;
        console.warn(`! milestone upsert failed for talent ${talentId} — ${message(error)}`);
      }
    }

    console.log('Refreshing talent_devotion (warmth + conversation per talent)…');

    // UPSERT each talent's Devotion Index on the `talent_id` PK. Only talents with ≥1
    // view-counted upload are written — a talent whose uploads have no view count yet
    // (the reality until the metrics sweep lands) has nothing to show, so it is skipped
    // and `getDevotionIndex` returns the empty view (encouraging empty state). The rollup
    // is recomputed wholesale each run, so an in-place UPSERT keeps one current row fresh.
    for (const [talentId, devotionAcc] of devotionByTalent) {
      const rollup = finalizeDevotion(devotionAcc);
      if (rollup.videoCount === 0) continue;

      try {
        await db
          .insert(talentDevotion)
          .values({ talentId, ...rollup })
          .onConflictDoUpdate({
            target: talentDevotion.talentId,
            set: {
              warmth: sql`excluded.warmth`,
              conversation: sql`excluded.conversation`,
              warmthSampleSize: sql`excluded.warmth_sample_size`,
              conversationSampleSize: sql`excluded.conversation_sample_size`,
              videoCount: sql`excluded.video_count`,
              topVideo: sql`excluded.top_video`,
              computedAt: sql`now()`,
            },
          });
        counts.devotionWritten += 1;
      } catch (error) {
        counts.dbFailed += 1;
        console.warn(`! devotion upsert failed for talent ${talentId} — ${message(error)}`);
      }
    }

    console.log(
      'Building per-talent history rollups (Resonance Replay frames/chapters + growth series)…',
    );

    // Two per-talent rollups over the same scoped history read (the keyset scan above carries only
    // the latest counts, not the time-series):
    //
    //   1. Resonance Replay (#133, epic #131) — downsample the hosted catalogue's history into
    //      bounded animation frames and detect comment-velocity event chapters. A talent without
    //      enough history to animate yields a `null` payload and is skipped.
    //   2. Growth series (#190) — the aggregate views/likes/comments trend the talent page's chart
    //      and sparkline draw, using the SAME pure `buildGrowthSeries` the request path used to
    //      call. It moved here because the request-time query could not stay bounded: an `IN`
    //      list over a talent's videos cannot yield `captured_at` order from the
    //      `(video_id, captured_at)` PK, so Postgres sorted every matching row and the 5,000-row
    //      cap then truncated a prolific talent's 90-day window down to a few days. A series
    //      without enough points to draw (`hasData: false`) is still written when the talent's
    //      videos were measured (#393), so the page can say when; with neither, no row.
    //
    // Both UPSERT on the `talent_id` PK, per talent (not one statement) so one rejected rollup never
    // abandons the rest, and idempotent on re-run. The per-video row cap is the job's DB concern;
    // the engines stay pure (`_replay.ts`, `src/domain/talent/growth.ts`).
    //
    // The growth series also gets (#393): each video's publish time, so a video read for the first
    // time partway through (late ingest, catch-up, the per-video row cap) adds no jump while a new
    // video still counts from zero; the days the sweep ran, so a quiet but measured day is a
    // reading rather than a gap; and when the talent's videos were last measured. The days are
    // the talent's own (#415): a finished sweep that could not read their videos is no day for
    // them. From the day the sweep log starts, a day with readings but no such sweep (one that
    // stopped partway, #412) is no point either.
    const sweep = await fetchSweepDays(db);
    // Not per talent: the music boards and the song gains (#411, #432).
    const sweepDays = sweep.siteDays;
    const measuredAtByTalent = await fetchMeasuredAtByTalent(db);
    for (const talentId of rosterIds) {
      try {
        const history = await fetchTalentHistory(db, talentId);

        const replay = buildReplay(talentId, history.replay);
        if (replay !== null) {
          await db
            .insert(talentReplay)
            .values({ talentId, payload: replay })
            .onConflictDoUpdate({
              target: talentReplay.talentId,
              set: { payload: sql`excluded.payload`, computedAt: sql`now()` },
            });
          counts.replayWritten += 1;
        }

        const series = buildGrowthSeries(history.growth, {
          publishedAt: history.publishedAt,
          sweepDays: sweep.daysFor(talentId),
          sweepDaysOnlyFrom: sweep.loggedFrom,
          measuredAt: measuredAtByTalent.get(channelHostOf(talentId)) ?? null,
        });
        // Written with fewer than two points too, when their videos were measured: the page
        // shows the "updated" date, and the gain stays empty (#393).
        if (shouldStoreGrowth(series)) {
          await db
            .insert(talentGrowth)
            .values({ talentId, payload: { metric: 'talent_growth', series } })
            .onConflictDoUpdate({
              target: talentGrowth.talentId,
              set: { payload: sql`excluded.payload`, computedAt: sql`now()` },
            });
          counts.growthWritten += 1;
        }
      } catch (error) {
        counts.dbFailed += 1;
        console.warn(
          `! per-talent history rollup failed for talent ${talentId} — ${message(error)}`,
        );
      }
    }

    console.log('Building Now Rising board from recent video_stats_history…');

    // Now Rising reads its own recent-history slice (a separate windowed query — the
    // single keyset scan above carries only the *latest* counts, not the time-series),
    // ranks streams by baseline-relative view velocity, and emits the curated top-N.
    const nowRising = buildNowRising(await fetchNowRisingInputs(db));
    counts.nowRisingRanked = nowRising.entries.length;

    console.log('Building Fandom Pulse heartbeat from recent video_stats_history…');

    // Fandom Pulse reads its own bounded recent-history slice (like Now Rising — the keyset
    // scan carries only the latest counts, not the series), then sums the roster's per-day
    // view velocity per sweep into a short windowed heartbeat. An aggregate of velocities,
    // bounded by a time window — never raw history.
    const fandomPulse = buildFandomPulse(await fetchFandomPulseInputs(db));
    counts.fandomPulsePoints = fandomPulse.points.length;

    console.log('Detecting comebacks from recent video_stats_history…');

    // The Comeback reads its own bounded recent-history slice (with each video's publish time for
    // the age gate — the keyset scan above carries neither the time-series nor started_at), then
    // flags older dormant videos that are surging again (dual relative+absolute view-velocity
    // threshold + a confirming comment velocity) and emits the curated top-N. Pure detector; the
    // recency window is the job's wall-clock concern, kept out of `_comeback.ts`.
    const comebacks = buildComebacks(await fetchComebackInputs(db));
    counts.comebacksFlagged = comebacks.entries.length;

    console.log('Estimating Crystal Ball milestone ETAs from recent video_stats_history…');

    // Crystal Ball reads its own bounded recent-history slice (like Now Rising — the keyset scan
    // above carries only the latest counts, not the time-series), fits a linear trend per video, and
    // emits the curated top-N ETA *ranges* to each video's next round-number milestone. Plateaued,
    // declining, and too-distant videos are suppressed inside the pure `_prediction.ts` (the honesty
    // gate); the recency window is the job's wall-clock concern, kept out of that module.
    const predictions = buildPredictions(await fetchPredictionInputs(db));
    counts.predictionsRanked = predictions.entries.length;

    console.log('Rebuilding music_songs (per-song rollup over the cover/original slice)…');

    // Music derivation basis (#158, epic #153): group the whole music slice by canonical song key
    // using the SAME #01 stoplist predicate the catalog uses (composed here — the domain never
    // imports ingestion), then rebuild `music_songs`. The rebuild is a wholesale DELETE+INSERT in one
    // transaction (song keys are a dynamic set, unlike the fixed talent roster, so a plain UPSERT
    // would leave rows for songs that vanished); it writes only this derived table (the safe path on
    // the PROD-restored local DB). Zero YouTube API — reads `streams` + `video_stats` only.
    const stoplist = buildSongTagStoplist({
      categories: STREAM_CATEGORIES,
      roster,
      seriesTags: KNOWN_SERIES.map((series) => series.canonical),
    });
    const musicVideos = await fetchMusicInputs(db);
    const songs = groupMusicSongs(musicVideos, stoplist, canonicalTagForSongKey);
    const songRows = songs.map((song) => ({
      songKey: song.songKey,
      displayName: song.displayName,
      videoCount: song.videoCount,
      talentCount: song.talentCount,
      totalViews: song.totalViews,
      originalCount: song.originalCount,
      coverCount: song.coverCount,
      videos: song.videos,
    }));
    try {
      await db.transaction(async (tx) => {
        await tx.delete(musicSongs);
        for (let i = 0; i < songRows.length; i += MUSIC_SONGS_INSERT_CHUNK) {
          const chunk = songRows.slice(i, i + MUSIC_SONGS_INSERT_CHUNK);
          if (chunk.length > 0) await tx.insert(musicSongs).values(chunk);
        }
      });
      counts.musicSongsWritten = songRows.length;
    } catch (error) {
      counts.dbFailed += 1;
      console.warn(`! music_songs rebuild failed — ${message(error)}`);
    }

    console.log('Rebuilding music_video_gains (「この7日」 per music video, #432)…');

    // 「この7日」 per music video (#432): the latest reading against the newest history row from
    // before the 7 days, kept only when that row is a real record of the day (`_song-gains.ts`,
    // with the site-wide sweep days: complete runs, not per talent). A wholesale DELETE+INSERT in one transaction,
    // like `music_songs`: a video that lost its gain must not keep last night's. Derived only from
    // `video_stats` + `video_stats_history` — zero YouTube API.
    try {
      // Inside the try: a failed read counts one dbFailed and the run goes on.
      const gainRows = buildSongGains(await fetchSongGainInputs(db), sweepDays);
      await db.transaction(async (tx) => {
        await tx.delete(musicVideoGains);
        for (let i = 0; i < gainRows.length; i += MUSIC_VIDEO_GAINS_INSERT_CHUNK) {
          const chunk = gainRows.slice(i, i + MUSIC_VIDEO_GAINS_INSERT_CHUNK);
          if (chunk.length > 0) {
            await tx.insert(musicVideoGains).values(
              chunk.map((row) => ({
                videoId: row.videoId,
                viewsGained: row.viewsGained,
                fromAt: new Date(row.fromAt),
                toAt: new Date(row.toAt),
              })),
            );
          }
        }
      });
      counts.musicVideoGainsWritten = gainRows.length;
    } catch (error) {
      counts.dbFailed += 1;
      console.warn(`! music_video_gains rebuild failed — ${message(error)}`);
    }

    console.log('Building music rising boards from recent video_stats_history…');

    // Music rankings (#158): rank SONGS (never talents — no-shaming G3) by 7-/30-day view growth
    // (carry-forward endpoints, reusing the desktop growth geometry) plus the newest arrivals, with
    // the observation-start metadata for the "since tracking began" note. Its own scoped history
    // slice — the per-song reads, not the keyset scan — mirrored on the windowed boards above.
    // The talent growth's corrections (#411, #412): each version's publish time (on the song's
    // refs) and the site-wide days a complete run finished on (not a talent's own), up to when it last measured the music slice — the
    // boards' "today", the same for every song. That measurement is read once, before the
    // history, and is the history's cutoff too: a sweep running meanwhile can't add a day.
    let musicMeasuredAt: string | null = null;
    for (const video of musicVideos) {
      if (video.fetchedAt && (musicMeasuredAt === null || video.fetchedAt > musicMeasuredAt)) {
        musicMeasuredAt = video.fetchedAt;
      }
    }
    const musicNowIso = new Date().toISOString();
    const [musicSamplesByVideo, musicObservationStart] = await Promise.all([
      fetchMusicHistoryInputs(db, musicHistoryBounds(musicMeasuredAt, musicNowIso)),
      fetchMusicObservationStart(db),
    ]);
    const musicRankings = buildMusicRankings({
      songs,
      samplesByVideo: musicSamplesByVideo,
      observationStart: musicObservationStart,
      nowIso: musicNowIso,
      sweepDays,
      measuredAt: musicMeasuredAt,
      // From the run log's first day, only complete runs' days are points (#412).
      sweepDaysOnlyFrom: sweep.loggedFrom,
    });
    counts.musicRising7d = musicRankings.rising7d.length;
    counts.musicRising30d = musicRankings.rising30d.length;
    counts.musicNewArrivals = musicRankings.newArrivals.length;

    console.log(
      'Refreshing analytics_snapshots (tag engagement + activity heatmap + category trends + branch matrix + airtime + now rising + fandom pulse + comebacks + predictions + music rankings + collab view)…',
    );

    // UPSERT each curated snapshot on the `key` PK — one current row per key, so a
    // re-run/overlap overwrites in place (idempotent). The payloads are built from the
    // deterministic finalizers, so an unchanged dataset yields an identical payload.
    // Per key (not one statement) so one rejected snapshot never abandons the others.
    const snapshots: { key: string; payload: Record<string, unknown> }[] = [
      { key: TAG_ENGAGEMENT_KEY, payload: finalizeTagEngagement(tagEngagement, MIN_TAG_SAMPLE) },
      { key: ACTIVITY_HEATMAP_KEY, payload: finalizeActivityHeatmap(activityHeatmap) },
      {
        key: CATEGORY_TRENDS_KEY,
        payload: {
          metric: 'category_trends',
          week: finalizeCategoryTrends(categoryTrends[0]),
          month: finalizeCategoryTrends(categoryTrends[1]),
          year: finalizeCategoryTrends(categoryTrends[2]),
        },
      },
      {
        key: BRANCH_MATRIX_KEY,
        payload: {
          metric: 'branch_matrix',
          countedBy: 'session',
          matrixByYear: finalizeBranchMatrix(branchMatrix),
        },
      },
      {
        key: AIRTIME_LEADERBOARD_KEY,
        payload: { metric: 'airtime_leaderboard', entries: finalizeAirtime(airtime) },
      },
      { key: NOW_RISING_KEY, payload: nowRising },
      { key: FANDOM_PULSE_KEY, payload: fandomPulse },
      { key: COMEBACKS_KEY, payload: comebacks },
      { key: PREDICTIONS_KEY, payload: predictions },
      { key: MUSIC_RANKINGS_KEY, payload: musicRankings },
    ];
    for (const snapshot of snapshots) {
      try {
        await db
          .insert(analyticsSnapshots)
          .values(snapshot)
          .onConflictDoUpdate({
            target: analyticsSnapshots.key,
            set: { payload: sql`excluded.payload`, computedAt: sql`now()` },
          });
        counts.snapshotsWritten += 1;
      } catch (error) {
        counts.dbFailed += 1;
        console.warn(`! snapshot upsert failed for key ${snapshot.key} — ${message(error)}`);
      }
    }

    // The collab view's three rows (#490), read only by it. In one transaction, so the page
    // never reads tonight's suggestions beside last night's partners: all three land, or none
    // do and it keeps last night's (or builds from the whole dataset).
    const collabRows = [
      { key: COLLAB_SUGGESTIONS_KEY, payload: { ...collabSnapshots.suggestions } },
      { key: COLLAB_SHARE_KEY, payload: { ...collabSnapshots.share } },
      { key: COLLAB_EGOS_KEY, payload: { ...collabSnapshots.egos } },
    ];
    try {
      await db.transaction(async (tx) => {
        for (const row of collabRows) {
          await tx
            .insert(analyticsSnapshots)
            .values(row)
            .onConflictDoUpdate({
              target: analyticsSnapshots.key,
              set: { payload: sql`excluded.payload`, computedAt: sql`now()` },
            });
        }
      });
      counts.snapshotsWritten += collabRows.length;
    } catch (error) {
      counts.dbFailed += 1;
      console.warn(
        `! collab snapshot upsert failed (all three kept as before) — ${message(error)}`,
      );
    }
  } finally {
    await pool.end();
  }

  // After every UPSERT has landed, ask the deployed app to bust the analytics cache so the
  // dashboards reflect tonight's rollups from the next visit on (#114). Best-effort: it never
  // throws, so it cannot fail a job whose writes already succeeded.
  await revalidateAnalyticsCache();

  console.log(
    `\nDone. talents=${counts.talents} streamsScanned=${counts.streamsScanned} ` +
      `talentsWithMilestones=${counts.talentsWithMilestones} ` +
      `milestonesWritten=${counts.milestonesWritten} devotionWritten=${counts.devotionWritten} ` +
      `replayWritten=${counts.replayWritten} growthWritten=${counts.growthWritten} ` +
      `snapshotsWritten=${counts.snapshotsWritten} ` +
      `nowRisingRanked=${counts.nowRisingRanked} fandomPulsePoints=${counts.fandomPulsePoints} ` +
      `comebacksFlagged=${counts.comebacksFlagged} predictionsRanked=${counts.predictionsRanked} ` +
      `musicSongsWritten=${counts.musicSongsWritten} ` +
      `musicVideoGainsWritten=${counts.musicVideoGainsWritten} musicRising7d=${counts.musicRising7d} ` +
      `musicRising30d=${counts.musicRising30d} musicNewArrivals=${counts.musicNewArrivals} ` +
      `dbFailed=${counts.dbFailed}`,
  );

  // Fail the job (and so notify) on a threshold breach — mirrors refresh-metrics.ts.
  if (counts.dbFailed >= maxDbFailed) {
    throw new Error(`Threshold breach: dbFailed=${counts.dbFailed} (≥ ${maxDbFailed})`);
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('Analytics refresh failed:', message(error));
    process.exit(1);
  });
