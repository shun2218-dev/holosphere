/**
 * Per-talent "Devotion Index" (愛され度) rollup (issue #112; planning
 * `docs/planning/dashboard_roadmap_phase3.md` §4 issue #3). Views are vanity; likes and
 * comments are love. This pure module folds a talent's hosted videos' latest
 * `video_stats` counts into two **engagement-density** ratios:
 *
 *   - **warmth**       = `likes / views`    — how readily a view becomes a 💜.
 *   - **conversation** = `comments / views` — how readily a view becomes a comment.
 *
 * Both are computed **view-weighted (aggregate), per the spec's "per-talent aggregate"**:
 * `Σlikes / Σviews` rather than the mean of per-video ratios — so the number reflects the
 * channel as a whole and is not swung by a single low-view upload, and it is consistent
 * with the combined-density trend the read layer derives from the growth series. Each ratio
 * keeps its **own** denominator (only the views of the videos that contributed to *that*
 * numerator), which is what makes the hidden-count handling correct (see below).
 *
 * **NULL-safe (the load-bearing rule, spec §3.1 / acceptance criteria).** A hidden like or
 * comment count is `null`, never `0`. A `null` count excludes that video from that ratio
 * **entirely** — from both its numerator *and* its denominator — so a talent who hides
 * likes simply has `warmth = null` (the meter omits warmth), never a fabricated `0%`. The
 * two ratios are independent: a video with visible likes but hidden comments contributes to
 * warmth and not to conversation. A real `0` (e.g. an upload with genuinely zero likes) is a
 * distinct value and **is** counted — `0 / views = 0` — never mistaken for a hidden count. A
 * `null` or non-positive view count excludes the video from *both* ratios (no honest
 * denominator).
 *
 * It also tracks the talent's **most-loved upload** — the single video with the highest
 * combined density `(likes + comments) / views`, requiring both counts visible — surfaced
 * as the per-video meter on the talent page. `null` when no upload has both counts visible.
 *
 * Pure and framework-free — no DB, no I/O, no wall-clock — so the null/zero handling and the
 * view-weighting are exhaustively unit-tested without a database (see `_devotion.test.ts`),
 * exactly like `_velocity.ts` / `_associations.ts`. The nightly analytics job
 * (`refresh-analytics.ts`) feeds each scanned stream's latest counts through
 * {@link accumulateDevotion} during its single keyset scan, then calls
 * {@link finalizeDevotion} once per talent and UPSERTs the result into `talent_devotion`.
 * The historical **trend** is a separate, request-side concern derived from the growth
 * series (`src/domain/devotion.ts`), so this module stays a pure point-in-time aggregator.
 */
import type { Counts } from './_metrics-delta';

/** One hosted video's identity plus its latest `video_stats` counts. */
export interface DevotionVideo extends Counts {
  videoId: string;
  /** Stream title, denormalized into the rollup for the most-loved-upload caption. */
  title: string;
}

/** One video's two devotion ratios; either is `null` when its count is hidden/undefined. */
export interface VideoDevotion {
  /** `likes / views`; `null` when likes are hidden or views are absent / non-positive. */
  warmth: number | null;
  /** `comments / views`; `null` when comments are hidden or views are absent / non-positive. */
  conversation: number | null;
}

/**
 * The two ratios for a single video — the per-video surface's datum. NULL-safe: a hidden
 * count yields `null` for that ratio (never `0`), and a `null`/non-positive view count
 * yields `null` for both (no honest denominator). A real `0` count yields a real `0` ratio.
 */
export function videoDevotion(counts: Counts): VideoDevotion {
  const { viewCount, likeCount, commentCount } = counts;
  if (viewCount === null || viewCount <= 0) return { warmth: null, conversation: null };
  return {
    warmth: likeCount === null ? null : likeCount / viewCount,
    conversation: commentCount === null ? null : commentCount / viewCount,
  };
}

/** The most-loved upload carried in the rollup (the per-video surface). */
export interface DevotionTopVideo {
  videoId: string;
  title: string;
  /** `likes / views` for this upload (always defined — selection requires both counts). */
  warmth: number;
  /** `comments / views` for this upload (always defined — selection requires both counts). */
  conversation: number;
}

/**
 * Running per-talent state. View-weighting needs the raw sums (not a list of ratios), so the
 * accumulator is O(1) memory per talent — it never retains the per-video list. Each ratio
 * keeps its own view denominator so hidden counts are excluded from numerator *and*
 * denominator.
 */
export interface DevotionAccumulator {
  /** Σ likes over videos with a visible like count and a positive view count. */
  likesSum: number;
  /** Σ views over those same videos (warmth's denominator). */
  warmthViews: number;
  /** How many videos contributed to warmth (provenance / confidence). */
  warmthVideos: number;
  /** Σ comments over videos with a visible comment count and a positive view count. */
  commentsSum: number;
  /** Σ views over those same videos (conversation's denominator). */
  conversationViews: number;
  /** How many videos contributed to conversation. */
  conversationVideos: number;
  /** Videos with a positive view count considered at all (the eligible pool). */
  videoCount: number;
  /** Running most-loved upload (highest combined density, both counts visible). */
  top: (DevotionTopVideo & { density: number }) | null;
}

/** A fresh, empty devotion accumulator. */
export function createDevotionAccumulator(): DevotionAccumulator {
  return {
    likesSum: 0,
    warmthViews: 0,
    warmthVideos: 0,
    commentsSum: 0,
    conversationViews: 0,
    conversationVideos: 0,
    videoCount: 0,
    top: null,
  };
}

/**
 * Fold one video's latest counts into the accumulator.
 *
 * A `null`/non-positive view count means there is no honest denominator, so the video is
 * skipped entirely (it joins neither ratio nor the pool). Otherwise it enters the pool, and
 * each ratio it has a visible count for (likes → warmth, comments → conversation). When both
 * counts are visible it is a candidate for the most-loved upload, ranked by combined density
 * (tie-break: higher density, then lexicographically smaller `videoId`, for determinism).
 */
export function accumulateDevotion(acc: DevotionAccumulator, video: DevotionVideo): void {
  const { viewCount, likeCount, commentCount } = video;
  if (viewCount === null || viewCount <= 0) return;

  acc.videoCount += 1;

  if (likeCount !== null) {
    acc.likesSum += likeCount;
    acc.warmthViews += viewCount;
    acc.warmthVideos += 1;
  }
  if (commentCount !== null) {
    acc.commentsSum += commentCount;
    acc.conversationViews += viewCount;
    acc.conversationVideos += 1;
  }

  // Most-loved upload requires both counts (the per-video meter shows both textures).
  if (likeCount !== null && commentCount !== null) {
    const warmth = likeCount / viewCount;
    const conversation = commentCount / viewCount;
    const density = warmth + conversation;
    if (
      acc.top === null ||
      density > acc.top.density ||
      (density === acc.top.density && video.videoId < acc.top.videoId)
    ) {
      acc.top = { videoId: video.videoId, title: video.title, warmth, conversation, density };
    }
  }
}

/** The finalized per-talent devotion rollup the nightly job UPSERTs into `talent_devotion`. */
export interface DevotionRollup {
  /** Aggregate `Σlikes / Σviews`; `null` when no upload has a visible like count. */
  warmth: number | null;
  /** Aggregate `Σcomments / Σviews`; `null` when no upload has a visible comment count. */
  conversation: number | null;
  /** Videos that fed the warmth ratio (visible likes + positive views). */
  warmthSampleSize: number;
  /** Videos that fed the conversation ratio (visible comments + positive views). */
  conversationSampleSize: number;
  /** Videos with a positive view count considered (the eligible pool). */
  videoCount: number;
  /** The most-loved upload, or `null` when no upload has both counts visible. */
  topVideo: DevotionTopVideo | null;
}

/** Decimal places kept for the persisted ratios — tidy, stable, and float-noise-free. */
const RATIO_PRECISION = 6;

/** Round to {@link RATIO_PRECISION} dp so the persisted ratios are deterministic. */
function roundRatio(n: number): number {
  const f = 10 ** RATIO_PRECISION;
  return Math.round(n * f) / f;
}

/**
 * Finalize the accumulator into the rollup. A ratio is `null` (not `0`) when no video fed it
 * — the meter then omits that texture rather than showing a fabricated `0%`. Ratios are
 * rounded so re-runs over an unchanged dataset yield an identical payload (idempotent UPSERT,
 * stable diff).
 */
export function finalizeDevotion(acc: DevotionAccumulator): DevotionRollup {
  return {
    warmth: acc.warmthViews > 0 ? roundRatio(acc.likesSum / acc.warmthViews) : null,
    conversation:
      acc.conversationViews > 0 ? roundRatio(acc.commentsSum / acc.conversationViews) : null,
    warmthSampleSize: acc.warmthVideos,
    conversationSampleSize: acc.conversationVideos,
    videoCount: acc.videoCount,
    topVideo: acc.top
      ? {
          videoId: acc.top.videoId,
          title: acc.top.title,
          warmth: roundRatio(acc.top.warmth),
          conversation: roundRatio(acc.top.conversation),
        }
      : null,
  };
}
