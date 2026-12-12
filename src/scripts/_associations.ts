/**
 * Pure curated macro-association aggregation (YOUTUBE_ANALYTICS_SPEC §3.6 / §4.5).
 *
 * Extracted as pure functions — no database, no I/O — so the null/zero-safe density,
 * the median, the min-sample gating, and the timezone-aware bucketing are unit-tested
 * in isolation (see `_associations.test.ts`), exactly like `_milestones.ts` and
 * `_metrics-delta.ts`. The nightly analytics job
 * (`refresh-analytics.ts`) feeds each scanned stream through the accumulators during
 * its single keyset scan, then calls the `finalize*` functions once to build the
 * keyed JSONB payloads it UPSERTs into `analytics_snapshots`.
 *
 * Deliberately a **small, curated, defensible** set (spec R5) — never an open
 * correlation matrix — presented as *associations, never causation*. Two ship here:
 *
 *   - {@link finalizeTagEngagement} → `'tag_engagement'`: tag/game → **median**
 *     engagement density across that tag's qualifying streams. Robust to outliers
 *     (spec §3.6 says median) and gated by a minimum sample size so a tag carried by
 *     a couple of streams never publishes a noisy figure.
 *   - {@link finalizeActivityHeatmap} → `'activity_heatmap'`: day-of-week / hour →
 *     **stream activity volume** (count of streams), bucketed in a single documented
 *     reference timezone.
 *
 * Everything is **null-safe** (hidden like/comment counts) and **zero-safe** (no view
 * count is coerced to a real 0): a stream whose density is undefined is excluded from
 * both numerator and denominator, never read as 0 (spec §3.1).
 */

import { canonicalizeTag } from '@/ingestion/tags';

// --------------------------------------------------------------------------
// Engagement density (spec §3.1) + median
// --------------------------------------------------------------------------

/** A stream's engagement counts; any of the three may be `null` when hidden/absent. */
export interface EngagementCounts {
  /** Latest `video_stats.view_count`; `null` when absent (not yet swept). */
  viewCount: number | null;
  /** Latest `video_stats.like_count`; `null` when the uploader hid likes. */
  likeCount: number | null;
  /** Latest `video_stats.comment_count`; `null` when comments are disabled. */
  commentCount: number | null;
}

/**
 * Engagement density per spec §3.1: `(likeCount + commentCount) / viewCount` only
 * when `viewCount > 0` **and** both counts are present; `null` otherwise.
 *
 * Strictly null/zero-safe: a hidden like/comment count (`null`) or an absent/zero
 * view count yields `null`, never `0` — `0` is a real value that would lie. Callers
 * exclude `null` densities from aggregation entirely (not coerce them to 0).
 */
export function engagementDensity(counts: EngagementCounts): number | null {
  const { viewCount, likeCount, commentCount } = counts;
  if (viewCount === null || viewCount <= 0) return null;
  if (likeCount === null || commentCount === null) return null;
  return (likeCount + commentCount) / viewCount;
}

/**
 * Median of a numeric list — the lower-and-upper mean for an even count. Returns
 * `null` for an empty list (no data, not `0`). Does not mutate the input (sorts a
 * copy), so callers can reuse their accumulated arrays.
 */
export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

// --------------------------------------------------------------------------
// tag_engagement — tag/game → median engagement density
// --------------------------------------------------------------------------

/** One stream's inputs for the tag-engagement association. */
export interface AssociationStream extends EngagementCounts {
  /** Canonical tags (`streams.tags`). */
  tags: readonly string[];
}

/**
 * Running per-tag state: every qualifying stream's density, keyed by NFKC-normalized
 * tag. Exact median needs the full per-tag list; the totals are bounded (a few
 * hundred-thousand floats across the roster) and trivial for a nightly job.
 */
export interface TagEngagementAccumulator {
  densitiesByTag: Map<string, number[]>;
}

/** A fresh, empty tag-engagement accumulator. */
export function createTagEngagementAccumulator(): TagEngagementAccumulator {
  return { densitiesByTag: new Map() };
}

/**
 * Fold a tag to its canonical spelling: NFKC (width/compatibility variants collapse) plus the
 * curated synonym seed, so rows written before an alias existed (`テトリス99`) count under the
 * canonical tag (`Tetris 99`) without rewriting them (#383). Matches `_milestones`.
 */
function normalizeTag(tag: string): string {
  return canonicalizeTag(tag);
}

/**
 * Fold one stream into the accumulator: if its density is defined (spec §3.1), push
 * it under each distinct tag the stream carries. A stream tagged with the same game
 * twice contributes once to that tag (deduplicated per stream). Streams with an
 * undefined density are skipped entirely — excluded, never counted as 0.
 */
export function accumulateTagEngagement(
  acc: TagEngagementAccumulator,
  stream: AssociationStream,
): void {
  const density = engagementDensity(stream);
  if (density === null) return;

  const seen = new Set<string>();
  for (const raw of stream.tags) {
    const tag = normalizeTag(raw);
    if (seen.has(tag)) continue;
    seen.add(tag);
    let list = acc.densitiesByTag.get(tag);
    if (!list) {
      list = [];
      acc.densitiesByTag.set(tag, list);
    }
    list.push(density);
  }
}

/** One tag's published association: its median density over `sampleSize` streams. */
export interface TagEngagement {
  tag: string;
  /** Median of the tag's qualifying streams' engagement densities. */
  medianDensity: number;
  /** How many qualifying (density-defined) streams the median is over. */
  sampleSize: number;
}

/**
 * The `'tag_engagement'` snapshot payload. A `type` (not an `interface`) so it carries
 * an implicit index signature and is assignable to the column's `Record<string, unknown>`
 * jsonb `$type` (an interface would not be — TS treats interfaces as open).
 */
export type TagEngagementPayload = {
  /** Self-describing metric id for consumers. */
  metric: 'median_engagement_density';
  /** The engagement-density definition, restated for downstream consumers. */
  formula: '(likeCount + commentCount) / viewCount';
  /** Minimum qualifying-stream count a tag needed to be published. */
  minSampleSize: number;
  /** Published tags, sorted by median density desc then tag asc (deterministic). */
  tags: TagEngagement[];
};

/**
 * Build the `'tag_engagement'` payload. A tag is published only when it has at least
 * `minSampleSize` qualifying streams — the small-sample guard that keeps a tag
 * carried by one or two streams from publishing a noisy median (spec §3.6's
 * tiny-sample concern). Output is sorted by median density descending, then tag
 * ascending, so re-runs produce an identical payload (idempotent UPSERT, stable diff).
 */
export function finalizeTagEngagement(
  acc: TagEngagementAccumulator,
  minSampleSize: number,
): TagEngagementPayload {
  const tags: TagEngagement[] = [];
  for (const [tag, densities] of acc.densitiesByTag) {
    if (densities.length < minSampleSize) continue;
    const med = median(densities);
    if (med === null) continue; // unreachable when length ≥ minSampleSize ≥ 1, but type-safe
    tags.push({ tag, medianDensity: med, sampleSize: densities.length });
  }
  tags.sort(
    (a, b) => b.medianDensity - a.medianDensity || (a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0),
  );
  return {
    metric: 'median_engagement_density',
    formula: '(likeCount + commentCount) / viewCount',
    minSampleSize,
    tags,
  };
}

// --------------------------------------------------------------------------
// activity_heatmap — day-of-week / hour → stream activity volume
// --------------------------------------------------------------------------

/**
 * Reference timezone for the activity heatmap. hololive is HQ'd in Japan and the
 * roster's prime-time clusters around JST, so a single JST reference makes the
 * day-of-week/hour buckets meaningful and comparable across the whole roster.
 *
 * A documented simplification: EN/ID branches stream in their own local times, so a
 * per-branch local-time heatmap is future work (it would need a talent→timezone map
 * we do not yet store). Surfacing the timezone in the payload keeps the data truthful.
 */
export const HEATMAP_TIME_ZONE = 'Asia/Tokyo';

/** Number of day-of-week buckets (0=Sunday … 6=Saturday, JS `Date.getDay()` order). */
export const DAYS_PER_WEEK = 7;
/** Number of hour-of-day buckets (0–23). */
export const HOURS_PER_DAY = 24;

/** Short weekday name (`'en-US'`, the formatter's locale) → 0=Sunday … 6=Saturday. */
const WEEKDAY_INDEX: Readonly<Record<string, number>> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

/**
 * Bucket parts in {@link HEATMAP_TIME_ZONE} via the built-in `Intl.DateTimeFormat`
 * (ICU, ships with Node) — no dependency, and **independent of the process TZ**, so a
 * CI runner on UTC and a laptop on JST bucket identically. `hourCycle: 'h23'`
 * guarantees `00`–`23` (avoids the locale-dependent `24:00` midnight rendering).
 * Reused across calls; constructing a formatter is comparatively expensive.
 */
const zonedFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: HEATMAP_TIME_ZONE,
  weekday: 'short',
  hour: '2-digit',
  hourCycle: 'h23',
});

/** The (dayOfWeek, hour) bucket a timestamp falls in, in {@link HEATMAP_TIME_ZONE}. */
export function zonedDayHour(date: Date): { dayOfWeek: number; hour: number } {
  let dayOfWeek = 0;
  let hour = 0;
  for (const part of zonedFormatter.formatToParts(date)) {
    if (part.type === 'weekday') dayOfWeek = WEEKDAY_INDEX[part.value] ?? 0;
    else if (part.type === 'hour') hour = Number.parseInt(part.value, 10) % HOURS_PER_DAY;
  }
  return { dayOfWeek, hour };
}

/** Running heatmap state: a 7×24 grid of stream counts plus the running total. */
export interface ActivityHeatmapAccumulator {
  /** `grid[dayOfWeek][hour]` — stream count in that bucket. */
  grid: number[][];
  total: number;
}

/** A fresh heatmap accumulator with every bucket zeroed. */
export function createActivityHeatmapAccumulator(): ActivityHeatmapAccumulator {
  return {
    grid: Array.from({ length: DAYS_PER_WEEK }, () => new Array<number>(HOURS_PER_DAY).fill(0)),
    total: 0,
  };
}

/** Increment the bucket the stream's start time falls in (in {@link HEATMAP_TIME_ZONE}). */
export function accumulateActivityHeatmap(acc: ActivityHeatmapAccumulator, startedAt: Date): void {
  const { dayOfWeek, hour } = zonedDayHour(startedAt);
  acc.grid[dayOfWeek][hour] += 1;
  acc.total += 1;
}

/** The `'activity_heatmap'` snapshot payload. A `type` (not an `interface`) so it is
 *  assignable to the column's `Record<string, unknown>` jsonb `$type` — see
 *  {@link TagEngagementPayload}. */
export type ActivityHeatmapPayload = {
  /** Self-describing metric id for consumers. */
  metric: 'stream_activity_volume';
  /** IANA timezone the buckets are computed in (truthful-data provenance). */
  timeZone: string;
  /** How the day-of-week index maps, so consumers need not guess. */
  dayOfWeekConvention: '0=Sunday … 6=Saturday';
  /** Total streams bucketed (equals the sum of every grid cell). */
  total: number;
  /** Marginal counts per day of week (length 7, index 0=Sunday). */
  byDayOfWeek: number[];
  /** Marginal counts per hour of day (length 24, index 0=midnight). */
  byHour: number[];
  /** The full `grid[dayOfWeek][hour]` (7×24) of stream counts. */
  grid: number[][];
};

/** Build the `'activity_heatmap'` payload, including the day-of-week/hour marginals. */
export function finalizeActivityHeatmap(acc: ActivityHeatmapAccumulator): ActivityHeatmapPayload {
  const byDayOfWeek = acc.grid.map((row) => row.reduce((sum, n) => sum + n, 0));
  const byHour = new Array<number>(HOURS_PER_DAY).fill(0);
  for (const row of acc.grid) {
    for (let hour = 0; hour < HOURS_PER_DAY; hour += 1) byHour[hour] += row[hour];
  }
  return {
    metric: 'stream_activity_volume',
    timeZone: HEATMAP_TIME_ZONE,
    dayOfWeekConvention: '0=Sunday … 6=Saturday',
    total: acc.total,
    byDayOfWeek,
    byHour,
    grid: acc.grid,
  };
}
