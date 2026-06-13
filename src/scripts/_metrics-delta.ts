/**
 * Delta-on-change predicate for the metrics history sweep (YOUTUBE_ANALYTICS_SPEC
 * §4.2). A `video_stats_history` row is appended only when the freshly fetched
 * counts differ from the latest persisted snapshot — the lever that keeps the
 * append-only table bounded (finished streams plateau and stop generating rows).
 *
 * Extracted as a pure function so the null-handling for hidden likes/comments is
 * unit-tested without a database (see `_metrics-delta.test.ts`).
 */

/** A video's view/like/comment counts; any may be `null` when hidden by the uploader. */
export interface Counts {
  viewCount: number | null;
  likeCount: number | null;
  commentCount: number | null;
}

/**
 * True when `next` should be appended to history: either there is no prior
 * snapshot (`prev` undefined → a new video) or any of view/like/comment differs.
 *
 * Null-safe via strict inequality. A hidden count is `null` on both sides, so
 * `null !== null` is `false` (unchanged — never a spurious history row); `null`
 * ↔ a number is `true` (a real change: the uploader toggled visibility). A real
 * `0` is distinct from `null` and compares as itself, so it is never mistaken for
 * a hidden count.
 */
export function statsChanged(prev: Counts | undefined, next: Counts): boolean {
  if (prev === undefined) return true;
  return (
    prev.viewCount !== next.viewCount ||
    prev.likeCount !== next.likeCount ||
    prev.commentCount !== next.commentCount
  );
}
