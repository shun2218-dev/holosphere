/**
 * Compact wire format for shipping the timeline's stream data to the client.
 *
 * The stream activity timeline is the one visualization whose interactivity
 * (arbitrary multi-tag OR filtering × four granularities) genuinely needs
 * per-stream data on the client — every other chart receives a small prebuilt
 * aggregate. But serializing even a minimal `{startedAt, kind, tags}` object per
 * stream costs ~100 bytes each; at ~70k streams that is multiple megabytes of
 * page payload. This format packs the same information into a shared tag table
 * plus one small numeric tuple per stream (~15–20 bytes), an ~80% reduction,
 * and—unlike raw rows—doesn't repeat tag strings tens of thousands of times.
 *
 * Pure and dependency-free; pack on the server, unpack once on the client.
 */
import type { TimelineStream } from './timeline';

export interface TimelineWire {
  /**
   * Distinct tags, code-point sorted (deterministic across runtimes — see
   * `collectTags` for why `localeCompare` is forbidden here); `rows` reference
   * them by index.
   */
  tags: string[];
  /**
   * One tuple per stream: `[epochMinutes, kindBit, ...tagIndices]` where
   * `epochMinutes` is `startedAt` in whole minutes since the Unix epoch (minute
   * precision — the finest timeline granularity is a day) and `kindBit` is 1
   * for a collab, 0 for a solo.
   */
  rows: number[][];
}

/** Pack streams for the wire. Rows with an unparseable `startedAt` are dropped. */
export function packTimelineStreams(streams: readonly TimelineStream[]): TimelineWire {
  const tagSet = new Set<string>();
  for (const s of streams) for (const t of s.tags) tagSet.add(t);
  const tags = Array.from(tagSet).sort();
  const indexOf = new Map(tags.map((tag, i) => [tag, i]));

  const rows: number[][] = [];
  for (const s of streams) {
    const ms = Date.parse(s.startedAt);
    if (Number.isNaN(ms)) continue;
    const row = [Math.round(ms / 60_000), s.kind === 'collab' ? 1 : 0];
    for (const t of s.tags) {
      const idx = indexOf.get(t);
      if (idx !== undefined) row.push(idx);
    }
    rows.push(row);
  }

  return { tags, rows };
}

/** Inverse of `packTimelineStreams` (modulo sub-minute precision). */
export function unpackTimelineStreams(wire: TimelineWire): TimelineStream[] {
  return wire.rows.map(([epochMinutes, kindBit, ...tagIdxs]) => ({
    startedAt: new Date(epochMinutes * 60_000).toISOString(),
    kind: kindBit === 1 ? 'collab' : 'solo',
    tags: tagIdxs.map((i) => wire.tags[i]).filter((t): t is string => t !== undefined),
  }));
}
