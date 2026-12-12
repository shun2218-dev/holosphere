/**
 * Growth-trend geometry (UI_SPEC §3.3 / §3.6) — the pure, deterministic builder
 * behind the desktop growth charts and (future) glanceable sparkline. Like every
 * other `src/domain/` builder (`computeOrbitalLayout`), it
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
 * Three opt-in corrections, off unless their option is given. The per-talent rollup
 * (#393) and the music rising boards (#411) both pass them:
 *
 *   - **Late first reading** (`publishedAt`). A video read for the first time partway
 *     through the series — ingested late, caught up, or cut short by the job's
 *     per-video row cap — would otherwise add its whole lifetime count on that day,
 *     which reads as a surge. With `publishedAt`, a video's first known count is also
 *     used on the days *before* its first reading, back to the UTC day it was
 *     published. So an old video adds nothing to the growth (its count is in the
 *     total from the start), while a video published inside the series counts from
 *     zero: it adds nothing before its publish day and its first count on that day,
 *     because every view it has was gained after it went up. A video missing from
 *     the map is treated as old.
 *   - **Measured days** (`sweepDays`). The sweep writes history only when a count
 *     changed, so a quiet catalogue has no rows on days it was measured. Each sweep
 *     day from the talent's first reading on gets a point (every count carried
 *     forward, which is what an unchanged count is). A day the sweep did not run
 *     still gets no point, so the weekly bars still show it as 記録なし.
 *   - **Only measured days** (`sweepDaysOnlyFrom`, #412/#415). With `sweepDays` from the
 *     sweep's run log, a day from this one on is a point only when it is a sweep day. A
 *     day with readings but no finished sweep that measured this talent (a sweep that
 *     stopped partway, or one that could not read their videos) is no point: its
 *     readings show on the next measured day, so the videos it did not read are not
 *     carried as unchanged, and a week without a measured day is 記録なし, not 0.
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
  /** Full-precision latest `captured_at` (the latest reading that changed a count). */
  latestCapturedAt: string | null;
  /**
   * When the talent's videos were last measured, changed or not: the later of the
   * `measuredAt` option and {@link latestCapturedAt} (#393). Absent on rows the job
   * wrote before #393; read it as `measuredAt ?? latestCapturedAt`.
   */
  measuredAt?: string | null;
}

export interface GrowthSeriesOptions {
  /** Lookback (days) for view velocity. Default 7. */
  velocityWindowDays?: number;
  /** Emit only points within this many days of the latest. Default 90. */
  windowDays?: number;
  /** Hard cap on emitted points; evenly downsampled past it. Default 365. */
  maxPoints?: number;
  /**
   * Publish time (ISO-8601) of each video, by id. When given, a video's first known
   * count is carried back to its publish day (see the module comment, #393). A video
   * missing here, or with an unparseable time, is treated as published before the series.
   */
  publishedAt?: ReadonlyMap<string, string>;
  /**
   * UTC days (`YYYY-MM-DD`) on which the metrics sweep ran, whether or not any count
   * changed (#393). Each one from the first reading on, up to the day of `measuredAt`
   * when given, gets a point.
   */
  sweepDays?: Iterable<string>;
  /** When the talent's videos were last measured (ISO-8601), e.g. `max(video_stats.fetched_at)`. */
  measuredAt?: string | null;
  /**
   * UTC day (`YYYY-MM-DD`) from which only `sweepDays` are points (#412, #415): a day with
   * readings that is not a sweep day is left out, and its readings count on the next point.
   * Before it (or without it), every day with a reading is a point, as before.
   */
  sweepDaysOnlyFrom?: string | null;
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
  measuredAt: null,
});

/** UTC day bucket of an ISO timestamp (`2024-03-04T17:00Z` → `2024-03-04`). */
function dayOf(iso: string): string {
  return iso.slice(0, 10);
}

/**
 * Whether the nightly job stores this series (#393): when it can draw a trend, and also when
 * it can't yet but the talent's videos were measured, so the page can still say when. The
 * gain stays empty with fewer than two points.
 */
export function shouldStoreGrowth(series: GrowthSeries): boolean {
  return series.hasData || series.measuredAt != null;
}

/** The later of two ISO times; an unparseable or missing one loses. */
function laterOf(a: string | null, b: string | null): string | null {
  const ta = a === null ? NaN : Date.parse(a);
  const tb = b === null ? NaN : Date.parse(b);
  if (!Number.isFinite(ta)) return Number.isFinite(tb) ? b : null;
  if (!Number.isFinite(tb)) return a;
  return ta >= tb ? a : b;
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
 * the component shows its encouraging empty state rather than a degenerate line. A lone
 * reading followed by sweep days (`sweepDays`) does have data: it was measured again
 * and did not change, which is a gain of 0.
 */
export function buildGrowthSeries(
  samples: readonly GrowthSample[],
  options: GrowthSeriesOptions = {},
): GrowthSeries {
  const velocityWindowDays = options.velocityWindowDays ?? DEFAULT_VELOCITY_WINDOW_DAYS;
  const windowDays = options.windowDays ?? DEFAULT_WINDOW_DAYS;
  const maxPoints = options.maxPoints ?? DEFAULT_MAX_POINTS;

  if (samples.length === 0) {
    return {
      ...emptySeries(velocityWindowDays),
      measuredAt: laterOf(options.measuredAt ?? null, null),
    };
  }
  const publishedAt = options.publishedAt;

  // 1. Per (video, day): keep the latest sweep of that day. Track the global latest
  //    capture time for provenance.
  const perVideo = new Map<string, Map<string, { capturedAt: string } & DayRecord>>();
  let latestCapturedAt = '';
  // Each video's earliest non-null reading of each count, before the per-day merge keeps
  // only a day's last reading: the baseline for the days before it was first read (#393),
  // so a gain between two readings on that first day still counts.
  const earliest = new Map<
    string,
    Record<'view' | 'like' | 'comment', { at: string; value: number } | null>
  >();
  for (const s of samples) {
    const day = dayOf(s.capturedAt);
    let first = earliest.get(s.videoId);
    if (!first) {
      first = { view: null, like: null, comment: null };
      earliest.set(s.videoId, first);
    }
    for (const [key, value] of [
      ['view', s.viewCount],
      ['like', s.likeCount],
      ['comment', s.commentCount],
    ] as const) {
      const known = first[key];
      if (value != null && (!known || s.capturedAt < known.at)) {
        first[key] = { at: s.capturedAt, value };
      }
    }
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
  // With `publishedAt` (#393): each video's first known counts, and the first day they
  // stand for — its publish day, or '' (every day) for a video treated as old.
  const firstKnown: {
    view: number | null;
    like: number | null;
    comment: number | null;
  }[] = [];
  const backFrom: string[] = [];
  const allDays = new Set<string>();
  for (const [videoId, days] of perVideo) {
    const records = [...days.values()]
      .map(({ day, view, like, comment }) => ({ day, view, like, comment }))
      .sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
    videoRecords.push(records);
    for (const r of records) allDays.add(r.day);
    const first = earliest.get(videoId);
    firstKnown.push({
      view: first?.view?.value ?? null,
      like: first?.like?.value ?? null,
      comment: first?.comment?.value ?? null,
    });
    const published = publishedAt?.get(videoId);
    backFrom.push(
      published !== undefined && Number.isFinite(Date.parse(published))
        ? new Date(published).toISOString().slice(0, 10)
        : '',
    );
  }
  // Days the sweep measured without changing any of this talent's counts (#393): from
  // the first reading on, they are days with a reading too. Not after the day their
  // videos were last measured: a sweep still running (or stopped) may not have read
  // them yet, and a flat point there would hide that day's gain.
  const firstDay = [...allDays].sort()[0];
  const measuredDay =
    options.measuredAt != null && Number.isFinite(Date.parse(options.measuredAt))
      ? new Date(options.measuredAt).toISOString().slice(0, 10)
      : null;
  const measured = new Set<string>();
  for (const day of options.sweepDays ?? []) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < firstDay) continue;
    if (measuredDay !== null && day > measuredDay) continue;
    measured.add(day);
    allDays.add(day);
  }
  // From `sweepDaysOnlyFrom` on, a day with readings but no sweep that measured this talent is
  // no point (#412, #415). The pointer below still reads its records on the next point.
  const onlyFrom = options.sweepDaysOnlyFrom;
  if (onlyFrom != null && /^\d{4}-\d{2}-\d{2}$/.test(onlyFrom)) {
    for (const day of [...allDays]) {
      if (day >= onlyFrom && !measured.has(day)) allDays.delete(day);
    }
  }
  const sortedDays = [...allDays].sort();
  if (sortedDays.length === 0) {
    // Every reading is on a day no finished sweep measured: nothing to draw yet.
    return {
      ...emptySeries(velocityWindowDays),
      videoCount: perVideo.size,
      latestCapturedAt: latestCapturedAt || null,
      measuredAt: laterOf(options.measuredAt ?? null, latestCapturedAt || null),
    };
  }

  // 4. Carry-forward aggregation. A per-video pointer advances as the global day
  //    grows; each metric keeps its last *known* (non-null) value, so an
  //    always-hidden count contributes `null` and a once-visible-then-hidden count
  //    holds its last reading rather than fabricating a drop to 0.
  const pointer = new Array(videoRecords.length).fill(0);
  const lastKnown = videoRecords.map(() => ({
    view: null as number | null,
    like: null as number | null,
    comment: null as number | null,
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
        pointer[v] += 1;
      }
    }
    let views: number | null = null;
    let likes: number | null = null;
    let comments: number | null = null;
    for (let v = 0; v < lastKnown.length; v += 1) {
      const lk = lastKnown[v];
      // Before a count is first known, use the first known count back to the publish
      // day (only with `publishedAt`, #393), so a late first reading is no jump.
      const back = publishedAt !== undefined && day >= backFrom[v] ? firstKnown[v] : null;
      const view = lk.view ?? back?.view ?? null;
      const like = lk.like ?? back?.like ?? null;
      const comment = lk.comment ?? back?.comment ?? null;
      if (view != null) views = (views ?? 0) + view;
      if (like != null) likes = (likes ?? 0) + like;
      if (comment != null) comments = (comments ?? 0) + comment;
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
  // One known total says nothing about growth: no gain, not 0 (the row may still be
  // stored for `measuredAt`, #393).
  const viewsGained =
    windowed.length >= MIN_POINTS && last.views != null && first.views != null
      ? last.views - first.views
      : null;

  return {
    points: windowed,
    hasData: windowed.length >= MIN_POINTS,
    videoCount: perVideo.size,
    latestViews: last.views,
    viewsGained,
    velocityWindowDays,
    spanDays: dayIndex(last.date) - dayIndex(first.date),
    latestCapturedAt: latestCapturedAt || null,
    measuredAt: laterOf(options.measuredAt ?? null, latestCapturedAt || null),
  };
}
