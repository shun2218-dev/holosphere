/**
 * Delta-on-change predicate for the channel-level metrics sweep (issue #125, epic
 * #122 "The Oracle"). A `channel_stats_history` row is appended only when the freshly
 * fetched counts differ from the channel's most-recent persisted row — the lever that
 * keeps the append-only table bounded (a dormant channel stops generating rows). The
 * one-level-up analogue of `statsChanged` in `./_metrics-delta`.
 *
 * Extracted as a pure function so the null-handling for a hidden subscriber count is
 * unit-tested without a database (see `_channel-metrics-delta.test.ts`).
 */

/** A channel's view/subscriber/video counts; any may be `null` when hidden/absent. */
export interface ChannelCounts {
  viewCount: number | null;
  subscriberCount: number | null;
  videoCount: number | null;
}

/**
 * True when `next` should be appended to history: either there is no prior row
 * (`prev` undefined → a channel we've never swept) or any of view/subscriber/video
 * differs.
 *
 * Null-safe via strict inequality. A hidden subscriber count is `null` on both
 * sides, so `null !== null` is `false` (unchanged — never a spurious history row);
 * `null` ↔ a number is `true` (a real change: the channel toggled visibility). A
 * real `0` is distinct from `null` and compares as itself, so a brand-new channel
 * with 0 uploads is never mistaken for a hidden count.
 */
export function channelStatsChanged(prev: ChannelCounts | undefined, next: ChannelCounts): boolean {
  if (prev === undefined) return true;
  return (
    prev.viewCount !== next.viewCount ||
    prev.subscriberCount !== next.subscriberCount ||
    prev.videoCount !== next.videoCount
  );
}
