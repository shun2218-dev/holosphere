/**
 * Consumer-side contracts + geometry for the `analytics_snapshots` macro views
 * (UI_SPEC §3.4 / §3.5). Pure and deterministic, like the rest of `src/domain` —
 * no DB, no I/O — so the bar scaling and the day-of-week remap are unit-tested in
 * isolation and the components stay thin (`docs/visualizations.md`).
 *
 * The payload shapes here MIRROR the writer in `src/scripts/_associations.ts`
 * (`finalizeTagEngagement` / `finalizeActivityHeatmap`), which the nightly job
 * UPSERTs into `analytics_snapshots`. They are restated in the domain layer on
 * purpose: the app/request path must never import operator script code, so the
 * read side keeps its own copy of the contract. Keep the two in lock-step — a
 * change to a payload shape touches both.
 */
import type { BranchMatrixByYear } from './branch/branch-matrix';
import type { ActivityHeatmap, HeatmapCell } from './heatmap';
import type { CategoryTrends } from './tag/category-trends';
import type { AirtimeTotals } from './talent/leaderboard';

const DAYS_PER_WEEK = 7;
const HOURS_PER_DAY = 24;
/** Japan Standard Time (no DST); the snapshot buckets streams in `Asia/Tokyo`. */
const JST_OFFSET_MINUTES = 540;

// --------------------------------------------------------------------------
// tag_engagement (§3.5) — tag/game → median engagement density
// --------------------------------------------------------------------------

/** One published tag's association: its median density over `sampleSize` streams. */
export interface TagEngagementDatum {
  tag: string;
  /** Median of `(likes + comments) / views` across the tag's qualifying streams. */
  medianDensity: number;
  /** How many qualifying (density-defined) streams the median is over. */
  sampleSize: number;
}

/** The `'tag_engagement'` snapshot payload (mirrors `_associations.TagEngagementPayload`). */
export interface TagEngagementPayload {
  metric: 'median_engagement_density';
  formula: string;
  /** Minimum qualifying-stream count a tag needed to be published. */
  minSampleSize: number;
  /** Published tags, pre-sorted by median density desc then tag asc. */
  tags: TagEngagementDatum[];
}

/** One horizontal bar: the tag, its datum, and the width fraction for the SVG. */
export interface EngagementBar {
  tag: string;
  medianDensity: number;
  sampleSize: number;
  /** `medianDensity / maxDensity`, in [0, 1] — drives the bar width. */
  fraction: number;
}

/** Prebuilt engagement-bar geometry the component renders verbatim. */
export interface EngagementBarsLayout {
  /** Bars in descending density order (the payload's order, top-N capped). */
  bars: EngagementBar[];
  /** Largest median density among the shown bars (0 when empty). */
  maxDensity: number;
  /** The min-sample gate the snapshot applied, for the caveat (0 when unknown). */
  minSampleSize: number;
  /** Total published tags before the top-N cap, so the UI can say "top N of M". */
  totalTags: number;
}

export interface EngagementBarsOptions {
  /** Keep only the top-N densest tags (the payload is pre-sorted desc). Default 20. */
  limit?: number;
}

/**
 * Build the engagement-by-tag bar geometry from the snapshot payload.
 *
 * Accepts `null` (snapshot absent) and an empty `tags` array (the common case until
 * the YouTube metrics sweep populates `video_stats`, since density needs view
 * counts) — both yield an empty layout so the component renders its empty state,
 * never a fabricated bar. Widths are normalized to the densest shown tag; the
 * payload is already sorted by density desc then tag asc, so the output is
 * deterministic.
 */
export function buildEngagementBars(
  payload: TagEngagementPayload | null,
  options: EngagementBarsOptions = {},
): EngagementBarsLayout {
  const limit = Math.max(0, options.limit ?? 20);
  const all = payload?.tags ?? [];
  const shown = all.slice(0, limit);
  const maxDensity = shown.reduce((max, t) => Math.max(max, t.medianDensity), 0);
  const bars: EngagementBar[] = shown.map((t) => ({
    tag: t.tag,
    medianDensity: t.medianDensity,
    sampleSize: t.sampleSize,
    fraction: maxDensity > 0 ? t.medianDensity / maxDensity : 0,
  }));
  return { bars, maxDensity, minSampleSize: payload?.minSampleSize ?? 0, totalTags: all.length };
}

// --------------------------------------------------------------------------
// activity_heatmap (§3.4) — day-of-week / hour → stream volume
// --------------------------------------------------------------------------

/** The `'activity_heatmap'` snapshot payload (mirrors `_associations.ActivityHeatmapPayload`). */
export interface ActivityHeatmapPayload {
  metric: 'stream_activity_volume';
  /** IANA timezone the buckets are computed in (truthful-data provenance). */
  timeZone: string;
  dayOfWeekConvention: string;
  total: number;
  /** Marginal counts per day of week (length 7, index 0 = Sunday). */
  byDayOfWeek: number[];
  /** Marginal counts per hour of day (length 24, index 0 = midnight). */
  byHour: number[];
  /** The full `grid[dayOfWeek][hour]` (7×24) of stream counts, Sunday-indexed. */
  grid: number[][];
}

// --------------------------------------------------------------------------
// category_trends / branch_matrix / airtime_leaderboard (#190) — the boards that
// used to re-derive themselves from the whole `streams` table on every request
// --------------------------------------------------------------------------

/**
 * The `'category_trends'` snapshot payload (mirrors `_dashboard.CategoryTrendsPayload`) —
 * all three granularities the chart offers, prebuilt nightly. The bucket shape is the
 * *same* `CategoryTrends` the pure builder returns, so the component renders the snapshot
 * verbatim and a granularity toggle costs nothing.
 */
export interface CategoryTrendsPayload {
  metric: 'category_trends';
  week: CategoryTrends;
  month: CategoryTrends;
  year: CategoryTrends;
}

/**
 * The `'branch_matrix'` snapshot payload (mirrors `_dashboard.BranchMatrixPayload`) — the
 * all-time matrix plus one per observed year. Cell counts only: no talent is named, which
 * is what keeps this a *branch* view rather than a per-talent ranking.
 */
export interface BranchMatrixPayload {
  metric: 'branch_matrix';
  matrixByYear: BranchMatrixByYear;
}

/**
 * The `'airtime_leaderboard'` snapshot payload (mirrors `_dashboard.AirtimeLeaderboardPayload`).
 * Stores hosted totals keyed by **talent id only** — names are localized per request and
 * colors live on the roster, so the page re-ranks these against the live roster
 * (`airtimeLeaderboardFromTotals`) instead of rendering a nightly-frozen order.
 */
export interface AirtimeLeaderboardPayload {
  metric: 'airtime_leaderboard';
  entries: AirtimeTotals[];
}

// --------------------------------------------------------------------------
// now_rising (#111) — top-N streams by per-talent baseline-relative velocity
// --------------------------------------------------------------------------

/**
 * One ranked "Now Rising" stream (mirrors `_now-rising.NowRisingEntry`). The score is a
 * z-score against the talent's OWN recent baseline, so order reflects relative momentum,
 * never raw size — surfaced to the UI as rank + rate + sparkline, not as a stat to compare
 * across talents (no-shaming, UI_SPEC principle 1).
 */
export interface NowRisingEntry {
  videoId: string;
  /** Hosting talent id — the page resolves the display name/color from the roster. */
  talentId: string;
  title: string;
  /** Views gained per day between the two most recent samples (the headline rate). */
  viewsPerDay: number;
  /** Standardized score vs. the talent's own baseline (> 0); drives order, not displayed. */
  zScore: number;
  /** Newest sample's `capturedAt` — "rising as of …" provenance. */
  latestCapturedAt: string | null;
  /** Bounded recent view-count series for the sparkline; a `null` reading is a gap. */
  spark: (number | null)[];
  /** How many of the talent's videos formed the baseline. */
  baselineSize: number;
}

/** The `'now_rising'` snapshot payload (mirrors `_now-rising.NowRisingPayload`). */
export interface NowRisingPayload {
  metric: 'now_rising';
  /** The ranking basis, restated (associations, not size). */
  basis: string;
  minBaselineVideos: number;
  topN: number;
  /** Ranked streams, z-score descending. */
  entries: NowRisingEntry[];
}

// --------------------------------------------------------------------------
// fandom_pulse (#113) — roster-wide summed view velocity, one point per sweep
// --------------------------------------------------------------------------

/**
 * One sweep's heartbeat (mirrors `_fandom-pulse.FandomPulsePoint`). `viewsPerDay` is the
 * roster's summed per-day view velocity at that sweep — an aggregate of velocities, not a
 * raw count, surfaced to the UI as an ambient line. `likes/commentsPerDay` are `null` when
 * no video exposed that delta this sweep (a gap, never a fabricated `0`).
 */
export interface FandomPulsePoint {
  /** ISO-8601 sweep time the gains were observed at — "fandom activity as of …". */
  capturedAt: string;
  /** Σ views/day across the roster at this sweep (the heartbeat value). */
  viewsPerDay: number;
  likesPerDay: number | null;
  commentsPerDay: number | null;
  /** How many videos contributed a velocity to this sweep (provenance / confidence). */
  contributors: number;
}

/** The `'fandom_pulse'` snapshot payload (mirrors `_fandom-pulse.FandomPulsePayload`). */
export interface FandomPulsePayload {
  metric: 'fandom_pulse';
  /** The basis, restated (a summed velocity, not raw counts). */
  basis: string;
  sweepGapHours: number;
  windowSize: number;
  /** Heartbeat points, ascending by time, bounded to the last `windowSize` sweeps. */
  points: FandomPulsePoint[];
}

// --------------------------------------------------------------------------
// comebacks (#123) — older dormant streams that are surging again
// --------------------------------------------------------------------------

/**
 * One flagged "Comeback" stream (mirrors `_comeback.ComebackEntry`). An *old* upload (≥ `minAgeDays`)
 * whose current view velocity surged past both a relative (× its dormant baseline) and an absolute
 * floor, confirmed by a positive comment velocity. Surfaced to the UI as rank + the current/baseline
 * rates + the surge ratio + a flat-then-spike sparkline — a *notable resurrection*, complementary to
 * Now Rising's no-shaming relative momentum.
 */
export interface ComebackEntry {
  videoId: string;
  /** Hosting talent id — the page resolves the display name/color from the roster. */
  talentId: string;
  title: string;
  /** Current view velocity (views/day, newest two samples) — the headline "back at" rate. */
  viewsPerDay: number;
  /** The dormant baseline pace (longest-gap prior pair, views/day) it surged above. */
  baselineViewsPerDay: number;
  /** `viewsPerDay / max(baselineViewsPerDay, floor)` — how many times its dormant pace; drives order. */
  surgeRatio: number;
  /** Comment velocity (comments/day) confirming the resurgence is a real fandom event. */
  commentsPerDay: number;
  /** Age in days at the latest reading — "resurfacing after …" provenance. */
  ageDays: number;
  /** Newest sample's `capturedAt` — "trending again as of …". */
  latestCapturedAt: string | null;
  /** Bounded recent view-count series for the sparkline (flat-then-spike); a `null` reading is a gap. */
  spark: (number | null)[];
}

/** The `'comebacks'` snapshot payload (mirrors `_comeback.ComebackPayload`). */
export interface ComebackPayload {
  metric: 'comebacks';
  /** The detection basis, restated for downstream consumers. */
  basis: string;
  minAgeDays: number;
  relativeMultiplier: number;
  minAbsoluteViewsPerDay: number;
  topN: number;
  /** Flagged streams, surge-ratio descending. */
  entries: ComebackEntry[];
}

// --------------------------------------------------------------------------
// predictions (#124) — "Crystal Ball" per-video ETA to the next milestone
// --------------------------------------------------------------------------

/**
 * One "Crystal Ball" countdown (mirrors `_prediction.PredictionEntry`). A linear trend fit over the
 * video's recent history, extrapolated to its next round-number view milestone. The ETA is an
 * **honest range** (`etaDaysSoonest`–`etaDaysLatest`, the two confidence-band edges), never a single
 * exact day — the v1.10.0 truthful-data guardrail. Plateaued / declining / too-distant videos are
 * suppressed upstream, so every entry here is a confidently-near, growing milestone.
 */
export interface PredictionEntry {
  videoId: string;
  /** Hosting talent id — the page resolves the display name/color from the roster. */
  talentId: string;
  title: string;
  /** Current view count (latest usable sample) — the "you are here" anchor the ring fills to. */
  currentViews: number;
  /** The next round-number milestone being chased (`> currentViews`). */
  targetMilestone: number;
  /** `currentViews / targetMilestone`, in (0, 1) — drives the progress ring fill. */
  progress: number;
  /** Fitted trend rate (views/day) — the central pace, shown as context, not a promise. */
  viewsPerDay: number;
  /** Soonest honest ETA (days), the optimistic band edge — the low end of the displayed range. */
  etaDaysSoonest: number;
  /** Latest honest ETA (days), the pessimistic band edge — the high end of the displayed range. */
  etaDaysLatest: number;
  /** Newest usable sample's `capturedAt` — "estimated as of …" provenance. */
  latestCapturedAt: string;
}

/** The `'predictions'` snapshot payload (mirrors `_prediction.PredictionPayload`). */
export interface PredictionPayload {
  metric: 'predictions';
  /** The estimation basis, restated for downstream consumers. */
  basis: string;
  /** The horizon (days) past which predictions were suppressed (truthful-data provenance). */
  maxHorizonDays: number;
  /** The confidence multiplier applied to the slope SE (band-width provenance). */
  confidenceZ: number;
  topN: number;
  /** Countdowns, soonest expected crossing first. */
  entries: PredictionEntry[];
}

// --------------------------------------------------------------------------
// music_rankings (#158) — songs (never talents) by view growth + new arrivals
// --------------------------------------------------------------------------

/**
 * One song ranked by windowed view growth (mirrors `_music.MusicRankingEntry`). Growth is the
 * carry-forward endpoint delta of the song's aggregate view series over the window — a *song*
 * momentum figure, never a per-talent comparison (no-shaming, G3). `spanDays` may be shorter than the
 * nominal window when history is young (see `observationStart`).
 */
export interface MusicRankingEntry {
  songKey: string;
  displayName: string;
  /** Views the song's aggregate gained across the window (> 0). */
  viewsGained: number;
  /** Latest aggregate view total for the song (context); `null` when unknown. */
  latestViews: number | null;
  /** Distinct videos that contributed a reading (provenance). */
  videoCount: number;
  /** Days the series actually spanned — may be < the window when history is short. */
  spanDays: number;
}

/** One newly-debuted song (mirrors `_music.MusicNewArrivalEntry`) — recency by first upload. */
export interface MusicNewArrivalEntry {
  songKey: string;
  displayName: string;
  /** The song's earliest video start — the "new" moment. */
  startedAt: string;
  videoCount: number;
  /** Latest aggregate view total for the song (context); `null` when unknown. */
  latestViews: number | null;
}

/** The `'music_rankings'` snapshot payload (mirrors `_music.MusicRankingsPayload`). */
export interface MusicRankingsPayload {
  metric: 'music_rankings';
  /** Earliest music history capture — the "since tracking began" note; `null` before any history. */
  observationStart: string | null;
  /** Songs by 7-day view growth, descending; top-N. */
  rising7d: MusicRankingEntry[];
  /** Songs by 30-day view growth, descending; top-N. */
  rising30d: MusicRankingEntry[];
  /** Newest-debuted songs, most recent first; top-N. */
  newArrivals: MusicNewArrivalEntry[];
  topN: number;
  newArrivalWindowDays: number;
}

/**
 * Adapt the snapshot payload to the existing `ActivityHeatmap` view-model so the
 * dashboard heatmap renders from the curated snapshot instead of deriving over the
 * whole dataset on render (UI_SPEC §3.4, "extend/point it at the snapshot").
 *
 * Two shape differences are reconciled here:
 *   - **Day index.** The snapshot is `0=Sunday … 6=Saturday` (JS `getDay()`); the
 *     component is `0=Monday … 6=Sunday`. `snapshotDay = (weekday + 1) % 7`.
 *   - **Metric.** The snapshot is stream *volume* only — it carries no live-minutes
 *     — so `liveMinutes` is 0 and `maxLiveMinutes` is 0. The component reads the
 *     latter to hide the minutes metric, so no "0 minutes" is ever shown (the
 *     dashboard's airtime view lives in the Airtime Leaderboard).
 */
export function activityHeatmapFromSnapshot(payload: ActivityHeatmapPayload): ActivityHeatmap {
  const cells: HeatmapCell[] = [];
  let maxStreamCount = 0;
  for (let weekday = 0; weekday < DAYS_PER_WEEK; weekday += 1) {
    const snapshotDay = (weekday + 1) % DAYS_PER_WEEK; // Mon=0..Sun=6 → Sun=0..Sat=6
    const row = payload.grid[snapshotDay] ?? [];
    for (let hour = 0; hour < HOURS_PER_DAY; hour += 1) {
      const streamCount = row[hour] ?? 0;
      if (streamCount > maxStreamCount) maxStreamCount = streamCount;
      cells.push({ weekday, hour, streamCount, liveMinutes: 0 });
    }
  }
  return { cells, maxStreamCount, maxLiveMinutes: 0, utcOffsetMinutes: JST_OFFSET_MINUTES };
}
