/**
 * Growth-trend geometry (UI_SPEC §3.3 / §3.6) — the pure, deterministic builder
 * behind the desktop growth charts and (future) glanceable sparkline. Like every
 * other `src/domain/` builder (`computeOrbitalLayout`, `buildWordCloudLayout`), it
 * is **framework-free**: no DOM, no I/O. It *does* read the timestamps it is given
 * (parsing `capturedAt` is input-derived, not wall-clock), so the same samples
 * always produce the same series — exhaustively unit-testable, with the component
 * left a thin renderer.
 *
 * It turns a talent's raw `video_stats_history` rows — one row per (video, sweep)
 * *only when a count changed* (schema §4.2), so each video's series is sparse and
 * plateaus once the video stops moving — into a single **talent-aggregate**
 * time-series:
 *
 *   1. **Per-(video, day) dedupe** — keep the latest sweep of each UTC day, so up
 *      to four 6-hourly captures collapse to one daily reading.
 *   2. **Carry-forward** — within each video, the last-known count is carried
 *      forward across days it wasn't re-captured (a plateaued video keeps its last
 *      value), so the aggregate doesn't dip on days only some videos were swept.
 *   3. **Aggregate** — at each day, sum the last-known count across the videos
 *      seen so far. A metric that is *never* known (an always-hidden like/comment
 *      count) stays `null` — never coerced to `0`, which would be a real value that
 *      lies (UI_SPEC principle 3 / R6).
 *   4. **View velocity** — `(views[t] − views[t − window]) / days(window)`
 *      (`YOUTUBE_ANALYTICS_SPEC §3.2`): how many views/day the catalogue is gaining.
 *      Null when either endpoint is unknown, so gaps break the line rather than
 *      reading as a cliff to zero.
 *
 * The series is framed **only against the talent's own history** — never compared
 * across talents (no-shaming guardrail, principle 1). Days are bucketed in **UTC**
 * for determinism (the sweep writes UTC `captured_at`); the velocity window is in
 * whole days.
 */

/** One raw `video_stats_history` reading for one of a talent's videos. */
export interface GrowthSample {
  videoId: string;
  /** ISO-8601 sweep time (`captured_at`). */
  capturedAt: string;
  /** Cumulative counts at capture time; nullable when hidden by the uploader. */
  viewCount: number | null;
  likeCount: number | null;
  commentCount: number | null;
}

/** One point on the aggregate trend line. `null` metrics render as "—" / a gap. */
export interface GrowthPoint {
  /** UTC day bucket, ISO `YYYY-MM-DD`. */
  date: string;
  views: number | null;
  likes: number | null;
  comments: number | null;
  /** Views gained per day over the velocity window ending at `date`; `null` if undefined. */
  viewVelocity: number | null;
}

/** The serializable series the read layer caches and the chart renders verbatim. */
export interface GrowthSeries {
  /** Aggregate points, ascending by date, trimmed to the display window. */
  points: GrowthPoint[];
  /** True only with ≥ 2 points — enough to draw a trend (else the empty state). */
  hasData: boolean;
  /** Distinct videos that contributed at least one reading. */
  videoCount: number;
  /** Latest aggregate view total (`null` if unknown). */
  latestViews: number | null;
  /** Net views gained across the windowed series (`last − first`); null-safe. */
  viewsGained: number | null;
  /** The velocity window (days) used, for the legend/copy. */
  velocityWindowDays: number;
  /** Days actually spanned (first → last point). */
  spanDays: number;
  /** Full-precision latest `captured_at`, surfaced as "data as of …". */
  latestCapturedAt: string | null;
}

export interface GrowthSeriesOptions {
  /** Lookback (days) for view velocity. Default 7. */
  velocityWindowDays?: number;
  /** Emit only points within this many days of the latest. Default 90. */
  windowDays?: number;
  /** Hard cap on emitted points; evenly downsampled past it. Default 365. */
  maxPoints?: number;
}

const DEFAULT_VELOCITY_WINDOW_DAYS = 7;
const DEFAULT_WINDOW_DAYS = 90;
const DEFAULT_MAX_POINTS = 365;
const MIN_POINTS = 2;
const MS_PER_DAY = 86_400_000;

/** A fresh empty series (never a shared instance, so callers can't alias it). */
const emptySeries = (velocityWindowDays: number): GrowthSeries => ({
  points: [],
  hasData: false,
  videoCount: 0,
  latestViews: null,
  viewsGained: null,
  velocityWindowDays,
  spanDays: 0,
  latestCapturedAt: null,
});

/** UTC day bucket of an ISO timestamp (`2024-03-04T17:00Z` → `2024-03-04`). */
function dayOf(iso: string): string {
  return iso.slice(0, 10);
}

/** Integer day number of a `YYYY-MM-DD` day (days since epoch), for date arithmetic. */
function dayIndex(day: string): number {
  return Math.round(Date.parse(`${day}T00:00:00Z`) / MS_PER_DAY);
}

interface DayRecord {
  day: string;
  view: number | null;
  like: number | null;
  comment: number | null;
}

interface DayAgg {
  day: string;
  views: number | null;
  likes: number | null;
  comments: number | null;
}

/**
 * Aggregate a talent's raw history samples into a deterministic growth series.
 *
 * Accepts an empty array (the common case until the YouTube metrics sweep populates
 * `video_stats_history`) and a single lone reading — both yield `hasData: false` so
 * the component shows its encouraging empty state rather than a degenerate line.
 */
export function buildGrowthSeries(
  samples: readonly GrowthSample[],
  options: GrowthSeriesOptions = {},
): GrowthSeries {
  const velocityWindowDays = options.velocityWindowDays ?? DEFAULT_VELOCITY_WINDOW_DAYS;
  const windowDays = options.windowDays ?? DEFAULT_WINDOW_DAYS;
  const maxPoints = options.maxPoints ?? DEFAULT_MAX_POINTS;

  if (samples.length === 0) return emptySeries(velocityWindowDays);

  // 1. Per (video, day): keep the latest sweep of that day. Track the global latest
  //    capture time for provenance.
  const perVideo = new Map<string, Map<string, { capturedAt: string } & DayRecord>>();
  let latestCapturedAt = '';
  for (const s of samples) {
    const day = dayOf(s.capturedAt);
    let days = perVideo.get(s.videoId);
    if (!days) {
      days = new Map();
      perVideo.set(s.videoId, days);
    }
    const existing = days.get(day);
    if (!existing || s.capturedAt > existing.capturedAt) {
      days.set(day, {
        capturedAt: s.capturedAt,
        day,
        view: s.viewCount,
        like: s.likeCount,
        comment: s.commentCount,
      });
    }
    if (s.capturedAt > latestCapturedAt) latestCapturedAt = s.capturedAt;
  }

  // 2. Per video: a day-ascending list of records. 3. The global day axis.
  const videoRecords: DayRecord[][] = [];
  const allDays = new Set<string>();
  for (const days of perVideo.values()) {
    const records = [...days.values()]
      .map(({ day, view, like, comment }) => ({ day, view, like, comment }))
      .sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
    videoRecords.push(records);
    for (const r of records) allDays.add(r.day);
  }
  const sortedDays = [...allDays].sort();

  // 4. Carry-forward aggregation. A per-video pointer advances as the global day
  //    grows; each metric keeps its last *known* (non-null) value, so an
  //    always-hidden count contributes `null` and a once-visible-then-hidden count
  //    holds its last reading rather than fabricating a drop to 0.
  const pointer = new Array(videoRecords.length).fill(0);
  const lastKnown = videoRecords.map(() => ({
    view: null as number | null,
    like: null as number | null,
    comment: null as number | null,
    seen: false,
  }));

  const aggregated: DayAgg[] = [];
  for (const day of sortedDays) {
    for (let v = 0; v < videoRecords.length; v += 1) {
      const records = videoRecords[v];
      while (pointer[v] < records.length && records[pointer[v]].day <= day) {
        const r = records[pointer[v]];
        if (r.view != null) lastKnown[v].view = r.view;
        if (r.like != null) lastKnown[v].like = r.like;
        if (r.comment != null) lastKnown[v].comment = r.comment;
        lastKnown[v].seen = true;
        pointer[v] += 1;
      }
    }
    let views: number | null = null;
    let likes: number | null = null;
    let comments: number | null = null;
    for (const lk of lastKnown) {
      if (!lk.seen) continue;
      if (lk.view != null) views = (views ?? 0) + lk.view;
      if (lk.like != null) likes = (likes ?? 0) + lk.like;
      if (lk.comment != null) comments = (comments ?? 0) + lk.comment;
    }
    aggregated.push({ day, views, likes, comments });
  }

  // Velocity over the *full* aggregate (so window-edge points can still look back
  // into pre-window history), then trim to the display window.
  const points: GrowthPoint[] = aggregated.map((a, i) => {
    let viewVelocity: number | null = null;
    if (a.views != null) {
      const idx = dayIndex(a.day);
      for (let j = i - 1; j >= 0; j -= 1) {
        const jIdx = dayIndex(aggregated[j].day);
        if (jIdx <= idx - velocityWindowDays) {
          const prev = aggregated[j];
          const elapsed = idx - jIdx;
          if (prev.views != null && elapsed > 0) {
            viewVelocity = (a.views - prev.views) / elapsed;
          }
          break;
        }
      }
    }
    return {
      date: a.day,
      views: a.views,
      likes: a.likes,
      comments: a.comments,
      viewVelocity,
    };
  });

  const latestIdx = dayIndex(points[points.length - 1].date);
  let windowed = points.filter((p) => dayIndex(p.date) >= latestIdx - windowDays);

  // Even-stride downsample for very long windows, always keeping the last point.
  if (windowed.length > maxPoints) {
    const stride = Math.ceil(windowed.length / maxPoints);
    const sampled = windowed.filter((_, i) => i % stride === 0);
    const last = windowed[windowed.length - 1];
    if (sampled[sampled.length - 1] !== last) sampled.push(last);
    windowed = sampled;
  }

  const first = windowed[0];
  const last = windowed[windowed.length - 1];
  const viewsGained = last.views != null && first.views != null ? last.views - first.views : null;

  return {
    points: windowed,
    hasData: windowed.length >= MIN_POINTS,
    videoCount: perVideo.size,
    latestViews: last.views,
    viewsGained,
    velocityWindowDays,
    spanDays: dayIndex(last.date) - dayIndex(first.date),
    latestCapturedAt: latestCapturedAt || null,
  };
}
