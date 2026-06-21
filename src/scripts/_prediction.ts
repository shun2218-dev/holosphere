/**
 * "Crystal Ball" per-video milestone ETA countdowns (issue #124; planning
 * `docs/planning/dashboard_roadmap_phase3.md` §3 v1.10.0 "The Oracle", §5 "predictions are
 * ranges, suppressed for plateaus"). Given a video's recent `video_stats_history`, it estimates
 * **when** that video will cross its next round-number view milestone ("Road to 1M") and emits the
 * answer as an **honest range** ("≈ 7–10 days"), never a single false-precise date.
 *
 * The whole module is built around one non-negotiable priority — the **truthful-data** principle
 * (UI_SPEC R6 / the v1.10.0 honesty gate): a forward-looking estimate is far easier to over-sell
 * than a backward-looking fact, so every design choice below trades reach for honesty.
 *
 *   1. **A trend line, not two-point velocity.** Rather than `_velocity.ts`'s instantaneous
 *      newest-two rate (which a single noisy sweep can wildly distort), it fits an ordinary
 *      least-squares line over *all* recent samples. The slope is the views/day growth rate; the
 *      fit's residual scatter is what powers the confidence band.
 *   2. **A confidence band → a range, never a point** (the core guardrail). The slope's standard
 *      error widens into a band `slope ± margin`; the ETA is computed at *both* band edges, so the
 *      output is always an interval. A **relative floor** on the margin guarantees the band has
 *      width even for a perfectly-linear video — so we can never imply a single exact day.
 *   3. **Plateau / decline suppression.** A non-growing video must produce **no** prediction —
 *      never a misleading "ETA: 400 days" or "in 3 years". Three independent gates enforce this:
 *      a positive-slope floor ({@link MIN_VIEWS_PER_DAY}), a "the band must stay above zero"
 *      check (if the data can't even confirm the trend is upward we refuse to guess), and a
 *      horizon cap ({@link MAX_HORIZON_DAYS}) that drops anything whose *pessimistic* edge is
 *      beyond the honesty horizon — so only confidently-near milestones are shown.
 *   4. **NULL-safe throughout.** Hidden/absent view counts and unparseable timestamps are dropped
 *      from the fit (never coerced to 0); too few usable samples → no prediction.
 *
 * Pure and framework-free — no DB, no I/O, no wall-clock (it only reads the timestamps it is
 * given) — so the regression math, the band, the suppression gates, and above all the
 * never-false-precise behaviour are exhaustively unit-tested without a database (see
 * `_prediction.test.ts`), exactly like `_velocity.ts` / `_now-rising.ts` / `_comeback.ts`. The
 * nightly analytics job (`refresh-analytics.ts`) fetches each active video's recent history and
 * UPSERTs the curated top-N under the `predictions` `analytics_snapshots` key; the recency
 * windowing (which videos are even considered) is the job's DB concern, kept out of this module.
 * Only the curated, bounded board — id, talent, current/target, the ETA *range*, and the progress
 * fraction — is emitted; raw history rows never leave this module.
 */
import type { Counts } from './_metrics-delta';

/** Milliseconds in one day — the slope/ETA normalization unit (per-day). */
const MS_PER_DAY = 86_400_000;

/**
 * The round-number view milestones a "Road to ___" countdown can target, ascending. The nearest
 * one strictly above a video's current views is its goal; a video already past the top rung is
 * skipped (no milestone left to chase). These are the culturally-celebrated round numbers, not an
 * arbitrary grid — overridable for tests via {@link PredictionOptions.milestones}.
 */
export const DEFAULT_MILESTONES: readonly number[] = [
  100_000, 500_000, 1_000_000, 5_000_000, 10_000_000, 50_000_000, 100_000_000,
];

/**
 * Minimum usable history samples before a video can be predicted at all. A least-squares slope's
 * standard error needs residual degrees of freedom (`n − 2`); at `n = 4` that is 2, enough for a
 * non-degenerate band. Fewer than this — a freshly-ingested or long-plateaued video — yields no
 * prediction rather than a line fit through noise.
 */
export const MIN_SAMPLES = 4;

/**
 * Positive views/day floor the fitted slope must clear. The coarse "is it even growing" gate: a
 * flat or declining trend (slope ≤ 0, or a crawl below this) is a plateau and produces **no**
 * prediction — never a countdown measured in years.
 */
export const MIN_VIEWS_PER_DAY = 1;

/**
 * Confidence multiplier applied to the slope's standard error to form the band half-width
 * (`margin = z · SE`). `1.645` is the ≈90% two-sided normal quantile — a deliberately *wide*,
 * honesty-favouring band: we would rather show a roomy "2–6 weeks" than a confident-looking
 * "18–22 days" the data cannot support.
 */
export const CONFIDENCE_Z = 1.645;

/**
 * Floor on the band half-width as a fraction of the slope (`margin ≥ this · slope`). The
 * anti-false-precision guardrail: even a *perfectly* linear video (near-zero residuals, tiny SE)
 * is widened to ±15% of its rate, so the emitted ETA is **always** a real range and the UI can
 * never render a single exact day. For noisier videos the SE term dominates and widens it further
 * — which is exactly why "the band widens with noisier history".
 */
export const MIN_RELATIVE_MARGIN = 0.15;

/**
 * Honesty horizon (days). A prediction is shown only when its **latest** (pessimistic) ETA edge is
 * within this window. Linear extrapolation degrades over long horizons, and a year-out countdown is
 * neither honest nor engaging, so anything whose upper bound falls past ~6 months is suppressed.
 * This single gate also absorbs the plateau tail: a barely-growing video's upper edge blows past
 * the horizon and drops out.
 */
export const MAX_HORIZON_DAYS = 180;

/** How many countdowns the curated board keeps (soonest-crossing first). */
export const TOP_N = 12;

/** One `video_stats_history` reading — the counts plus the sweep time, reused from `_velocity.ts`. */
export interface PredictionSample extends Counts {
  /** ISO-8601 sweep time (`captured_at`). ISO strings sort lexicographically by time. */
  capturedAt: string;
}

/** One candidate video: its identity plus the recent history the trend is fit over. */
export interface PredictionVideo {
  videoId: string;
  /** The hosting talent — the page resolves the display name/color from the roster. */
  talentId: string;
  /** Stream title, for display (curated into the snapshot). */
  title: string;
  /** Recent `video_stats_history` readings (any order); the predictor sorts and fits them. */
  samples: readonly PredictionSample[];
}

/** One emitted countdown — the curated entry persisted in the snapshot. NULL-free by construction. */
export interface PredictionEntry {
  videoId: string;
  talentId: string;
  title: string;
  /** Current view count (the latest usable sample) — the "you are here" anchor the ring fills to. */
  currentViews: number;
  /** The next round-number milestone being chased (`> currentViews`). */
  targetMilestone: number;
  /** `currentViews / targetMilestone`, in (0, 1) — drives the progress ring fill. */
  progress: number;
  /** The fitted trend rate (views/day, slope of the OLS line) — the central pace, for context. */
  viewsPerDay: number;
  /**
   * **Soonest** honest ETA (days), at the optimistic band edge (`(target − current) / slopeHigh`).
   * The lower end of the displayed range; always ≤ {@link etaDaysLatest}.
   */
  etaDaysSoonest: number;
  /**
   * **Latest** honest ETA (days), at the pessimistic band edge (`(target − current) / slopeLow`).
   * The upper end of the displayed range; guaranteed ≤ {@link MAX_HORIZON_DAYS} (suppressed past it).
   */
  etaDaysLatest: number;
  /** Newest usable sample's `capturedAt` ("estimated as of …") — the prediction's reference time. */
  latestCapturedAt: string;
}

/**
 * The `'predictions'` snapshot payload. A `type` (not an `interface`) so it carries an implicit
 * index signature and is assignable to the `analytics_snapshots.payload` `Record<string, unknown>`
 * `$type` — mirrors `_comeback.ComebackPayload`.
 */
export type PredictionPayload = {
  /** Self-describing metric id for consumers. */
  metric: 'predictions';
  /** The estimation basis, restated for downstream consumers. */
  basis: 'linear_trend_extrapolation_to_next_milestone_with_confidence_band';
  /** The horizon (days) past which predictions were suppressed (truthful-data provenance). */
  maxHorizonDays: number;
  /** The confidence multiplier applied to the slope SE (band width provenance). */
  confidenceZ: number;
  /** The top-N cap applied. */
  topN: number;
  /** Countdowns, soonest expected crossing first (deterministic; see {@link buildPredictions}). */
  entries: PredictionEntry[];
};

export interface PredictionOptions {
  /** Override the milestone ladder (tests / tuning). */
  milestones?: readonly number[];
  /** Override {@link MIN_SAMPLES}. */
  minSamples?: number;
  /** Override {@link MIN_VIEWS_PER_DAY}. */
  minViewsPerDay?: number;
  /** Override {@link CONFIDENCE_Z}. */
  confidenceZ?: number;
  /** Override {@link MIN_RELATIVE_MARGIN}. */
  minRelativeMargin?: number;
  /** Override {@link MAX_HORIZON_DAYS}. */
  maxHorizonDays?: number;
  /** Override {@link TOP_N}. */
  topN?: number;
}

/** Round to 2 dp — keeps the persisted progress fraction tidy and stable. */
const round2 = (n: number): number => Math.round(n * 100) / 100;
/** Round to 3 dp — keeps the persisted progress fraction tidy and stable. */
const round3 = (n: number): number => Math.round(n * 1000) / 1000;

/** One sample reduced to a usable `(t = days since first, views)` point for the regression. */
interface FitPoint {
  t: number;
  views: number;
}

/** The ordinary-least-squares result over the usable points. */
interface LinearFit {
  /** Slope — views per day. */
  slope: number;
  /** Standard error of the slope (`sqrt(residualVariance / Sxx)`); 0 for a perfect/degenerate fit. */
  slopeStdError: number;
}

/**
 * Fit `views = slope · t + intercept` by ordinary least squares over `points`, returning the slope
 * (views/day) and its standard error. Returns `null` when the fit is undefined: the time axis has
 * no spread (`Sxx = 0`, every sample at one instant) — there is no honest rate to extract.
 *
 * `points` must have length ≥ 2; the caller guarantees ≥ {@link MIN_SAMPLES}. With exactly the
 * minimum the residual degrees of freedom (`n − 2`) keep the SE finite and meaningful.
 */
function linearFit(points: readonly FitPoint[]): LinearFit | null {
  const n = points.length;
  let sumT = 0;
  let sumV = 0;
  for (const p of points) {
    sumT += p.t;
    sumV += p.views;
  }
  const meanT = sumT / n;
  const meanV = sumV / n;

  let sxx = 0; // Σ(t − t̄)²
  let sxy = 0; // Σ(t − t̄)(v − v̄)
  for (const p of points) {
    const dt = p.t - meanT;
    sxx += dt * dt;
    sxy += dt * (p.views - meanV);
  }
  if (sxx <= 0) return null; // no time spread — slope is undefined

  const slope = sxy / sxx;
  const intercept = meanV - slope * meanT;

  // Residual variance s² = Σ(v − v̂)² / (n − 2); SE(slope) = sqrt(s² / Sxx). With n − 2 ≥ 2 this is
  // a stable estimate of how much the trend could honestly differ from the fitted line.
  let sse = 0;
  for (const p of points) {
    const residual = p.views - (slope * p.t + intercept);
    sse += residual * residual;
  }
  const residualVariance = sse / (n - 2);
  const slopeStdError = Math.sqrt(Math.max(0, residualVariance) / sxx);

  return { slope, slopeStdError };
}

/** The nearest milestone strictly greater than `views`, or `null` when already past the top rung. */
function nextMilestone(views: number, milestones: readonly number[]): number | null {
  for (const m of milestones) {
    if (m > views) return m;
  }
  return null;
}

/**
 * Reduce a video's raw samples to the regression's usable `(t, views)` points: drop any reading
 * with a hidden/absent view count or an unparseable timestamp (never coerced to 0), sort ascending
 * by time, and rebase `t` to days since the earliest usable sample. Returns the points plus the
 * latest sample's view count and timestamp (the "you are here" anchor) — or `null` when fewer than
 * `minSamples` usable points survive.
 */
function usablePoints(
  samples: readonly PredictionSample[],
  minSamples: number,
): { points: FitPoint[]; currentViews: number; latestCapturedAt: string } | null {
  const parsed: { ms: number; views: number; iso: string }[] = [];
  for (const s of samples) {
    if (s.viewCount == null) continue; // hidden/absent — unknown, not zero
    const ms = Date.parse(s.capturedAt);
    if (!Number.isFinite(ms)) continue; // unparseable sweep time
    parsed.push({ ms, views: s.viewCount, iso: s.capturedAt });
  }
  if (parsed.length < minSamples) return null;

  parsed.sort((a, b) => a.ms - b.ms);
  const t0 = parsed[0].ms;
  const latest = parsed[parsed.length - 1];
  const points = parsed.map((p) => ({ t: (p.ms - t0) / MS_PER_DAY, views: p.views }));
  return { points, currentViews: latest.views, latestCapturedAt: latest.iso };
}

/** A candidate with the full-precision ETA retained for a stable sort before rounding. */
interface Candidate extends PredictionEntry {
  rawEtaCentral: number;
}

/**
 * Estimate each video's ETA to its next round-number view milestone and return the curated top-N
 * `predictions` payload, **soonest expected crossing first**.
 *
 * A video yields a countdown only when ALL honesty gates pass: ≥ `minSamples` usable readings, a
 * time axis with spread, a fitted slope above {@link MIN_VIEWS_PER_DAY}, an unreached milestone
 * left to chase, a confidence band that stays strictly above zero (the data can *confirm* upward
 * growth), and a pessimistic ETA edge within {@link MAX_HORIZON_DAYS}. Anything that fails — a
 * plateau, a decline, a too-noisy or too-sparse history, a video already past the top milestone —
 * is silently skipped, never shown as a false-precise or implausibly-distant guess.
 *
 * The emitted ETA is always the **range** `[etaDaysSoonest, etaDaysLatest]`, computed at the two
 * band edges; the central rate is used only to order the board. Accepts an empty list and a roster
 * where nothing qualifies, both yielding `entries: []` so the dashboard shows its empty state.
 */
export function buildPredictions(
  videos: readonly PredictionVideo[],
  options: PredictionOptions = {},
): PredictionPayload {
  const milestones = options.milestones ?? DEFAULT_MILESTONES;
  const minSamples = options.minSamples ?? MIN_SAMPLES;
  const minViewsPerDay = options.minViewsPerDay ?? MIN_VIEWS_PER_DAY;
  const confidenceZ = options.confidenceZ ?? CONFIDENCE_Z;
  const minRelativeMargin = options.minRelativeMargin ?? MIN_RELATIVE_MARGIN;
  const maxHorizonDays = options.maxHorizonDays ?? MAX_HORIZON_DAYS;
  const topN = options.topN ?? TOP_N;

  const candidates: Candidate[] = [];

  for (const video of videos) {
    const usable = usablePoints(video.samples, minSamples);
    if (usable === null) continue; // too few usable readings — no honest fit

    const fit = linearFit(usable.points);
    if (fit === null) continue; // no time spread — undefined rate

    // Plateau / decline gate: a non-growing (or crawling) trend is suppressed outright.
    if (fit.slope < minViewsPerDay) continue;

    // Next round-number milestone to chase; skip videos already past the top rung.
    const target = nextMilestone(usable.currentViews, milestones);
    if (target === null) continue;

    // Confidence band on the slope. Floor the half-width at a fraction of the slope so a perfectly
    // linear fit still yields a *range* (never a false-precise point); the SE term widens it for
    // noisier history. If the band reaches ≤ 0 the data cannot even confirm upward growth — refuse
    // to guess rather than emit an unbounded "could be forever" upper edge.
    const margin = Math.max(confidenceZ * fit.slopeStdError, minRelativeMargin * fit.slope);
    const slopeLow = fit.slope - margin;
    const slopeHigh = fit.slope + margin;
    if (slopeLow <= 0) continue;

    const remaining = target - usable.currentViews;
    const etaDaysSoonest = remaining / slopeHigh; // optimistic edge → sooner
    const etaDaysLatest = remaining / slopeLow; // pessimistic edge → later
    const etaDaysCentral = remaining / fit.slope;

    // Horizon gate: only show countdowns whose *pessimistic* edge is within the honesty window.
    // This drops both the long plateau tail and bands so wide they cannot honestly promise a date.
    if (etaDaysLatest > maxHorizonDays) continue;

    candidates.push({
      videoId: video.videoId,
      talentId: video.talentId,
      title: video.title,
      currentViews: usable.currentViews,
      targetMilestone: target,
      progress: usable.currentViews / target, // rounded below
      viewsPerDay: fit.slope, // rounded below
      etaDaysSoonest, // rounded below
      etaDaysLatest, // rounded below
      latestCapturedAt: usable.latestCapturedAt,
      rawEtaCentral: etaDaysCentral,
    });
  }

  // Rank by soonest expected crossing (central ETA asc — the "almost there!" hook), tie-break by
  // progress desc then id asc, on full precision; cap to top-N; then round the displayed figures so
  // rounding never perturbs the order.
  candidates.sort(
    (a, b) =>
      a.rawEtaCentral - b.rawEtaCentral ||
      b.progress - a.progress ||
      (a.videoId < b.videoId ? -1 : a.videoId > b.videoId ? 1 : 0),
  );

  const entries: PredictionEntry[] = candidates.slice(0, topN).map((c) => ({
    videoId: c.videoId,
    talentId: c.talentId,
    title: c.title,
    currentViews: c.currentViews,
    targetMilestone: c.targetMilestone,
    progress: round3(c.progress),
    viewsPerDay: round2(c.viewsPerDay),
    // Floor the soonest / ceil the latest to whole days: the displayed integer range is never
    // *narrower* than the true confidence interval (honest rounding — widen, don't tighten).
    etaDaysSoonest: Math.max(0, Math.floor(c.etaDaysSoonest)),
    etaDaysLatest: Math.ceil(c.etaDaysLatest),
    latestCapturedAt: c.latestCapturedAt,
  }));

  return {
    metric: 'predictions',
    basis: 'linear_trend_extrapolation_to_next_milestone_with_confidence_band',
    maxHorizonDays,
    confidenceZ,
    topN,
    entries,
  };
}
