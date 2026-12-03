import { describe, expect, it } from 'vitest';

import { buildFandomPulse, type FandomPulseVideo } from './_fandom-pulse';
import type { VelocitySample } from './_velocity';

/**
 * Build a video from `[capturedAt, viewCount, likeCount?, commentCount?]` tuples. Likes and
 * comments default to `null` (hidden) so a view-only test never accidentally depends on them.
 */
function video(
  samples: ReadonlyArray<[string, number | null, (number | null)?, (number | null)?]>,
): FandomPulseVideo {
  const mapped: VelocitySample[] = samples.map(
    ([capturedAt, viewCount, likeCount = null, commentCount = null]) => ({
      capturedAt,
      viewCount,
      likeCount,
      commentCount,
    }),
  );
  return { samples: mapped };
}

// Two sweeps exactly 12h apart so every pair spans 0.5 day → velocity = delta × 2/day.
const S0 = '2026-06-01T00:00:00Z';
const S1 = '2026-06-01T12:00:00Z';
const S2 = '2026-06-02T00:00:00Z';

describe('buildFandomPulse (roster-wide summed velocity by sweep)', () => {
  it('returns an empty heartbeat (with metadata) for no videos', () => {
    const payload = buildFandomPulse([]);
    expect(payload.points).toEqual([]);
    expect(payload).toMatchObject({
      metric: 'fandom_pulse',
      basis: 'sum_views_per_day_across_roster_by_sweep',
      sweepGapHours: 6,
      windowSize: 15,
    });
  });

  it('returns no points when every video has fewer than two samples', () => {
    const payload = buildFandomPulse([video([[S0, 1000]]), video([[S1, 5000]])]);
    expect(payload.points).toEqual([]);
  });

  it('sums per-day view velocities across all videos within one sweep', () => {
    // v1: +100 over 0.5d = 200/day; v2: +300 over 0.5d = 600/day. Both observed at S1.
    const payload = buildFandomPulse([
      video([
        [S0, 1000],
        [S1, 1100],
      ]),
      video([
        [S0, 5000],
        [S1, 5300],
      ]),
    ]);
    expect(payload.points).toHaveLength(1);
    expect(payload.points[0]).toMatchObject({
      capturedAt: S1,
      viewsPerDay: 800,
      contributors: 2,
      likesPerDay: null,
      commentsPerDay: null,
    });
  });

  it('uses EVERY consecutive pair, not just the newest two (one point per sweep)', () => {
    // A single video spanning three sweeps must light up both S1 and S2 — the distinction
    // from Now Rising, which only scores the most recent pair.
    const payload = buildFandomPulse([
      video([
        [S0, 1000],
        [S1, 1100], // +100 over 0.5d → 200/day at S1
        [S2, 1400], // +300 over 0.5d → 600/day at S2
      ]),
    ]);
    expect(payload.points.map((p) => p.capturedAt)).toEqual([S1, S2]);
    expect(payload.points.map((p) => p.viewsPerDay)).toEqual([200, 600]);
  });

  it('clusters drifting intra-sweep timestamps into a single point (rep = latest)', () => {
    // Three videos swept ~minutes apart all belong to one sweep; the point carries the
    // cluster's LATEST timestamp and counts all three contributors.
    const drift1 = '2026-06-01T12:00:00Z';
    const drift2 = '2026-06-01T12:02:00Z';
    const drift3 = '2026-06-01T12:05:00Z';
    const payload = buildFandomPulse([
      video([
        [S0, 100],
        [drift1, 200],
      ]),
      video([
        [S0, 100],
        [drift2, 200],
      ]),
      video([
        [S0, 100],
        [drift3, 200],
      ]),
    ]);
    expect(payload.points).toHaveLength(1);
    expect(payload.points[0].capturedAt).toBe(drift3); // latest of the cluster
    expect(payload.points[0].contributors).toBe(3);
    expect(payload.points[0].viewsPerDay).toBeGreaterThan(0);
  });

  it('keeps two sweeps ~12h apart as two distinct points', () => {
    const payload = buildFandomPulse([
      video([
        [S0, 1000],
        [S1, 1100],
        [S2, 1250],
      ]),
    ]);
    expect(payload.points.map((p) => p.capturedAt)).toEqual([S1, S2]);
  });

  it('bounds the window to the most-recent N sweeps', () => {
    // Six daily readings → five sweep points; windowSize 3 keeps the last three.
    const payload = buildFandomPulse(
      [
        video([
          ['2026-06-01T00:00:00Z', 1000],
          ['2026-06-02T00:00:00Z', 1100], // +100/day
          ['2026-06-03T00:00:00Z', 1300], // +200/day
          ['2026-06-04T00:00:00Z', 1600], // +300/day
          ['2026-06-05T00:00:00Z', 2000], // +400/day
          ['2026-06-06T00:00:00Z', 2500], // +500/day
        ]),
      ],
      { windowSize: 3 },
    );
    expect(payload.points.map((p) => p.capturedAt)).toEqual([
      '2026-06-04T00:00:00Z',
      '2026-06-05T00:00:00Z',
      '2026-06-06T00:00:00Z',
    ]);
    expect(payload.points.map((p) => p.viewsPerDay)).toEqual([300, 400, 500]);
  });

  it('drops view-decrease (counter reset) and single-sample videos from the sums', () => {
    const payload = buildFandomPulse([
      video([
        [S0, 5000],
        [S1, 4000], // decrease → null velocity, excluded
      ]),
      video([[S0, 999]]), // single sample → no pair, excluded
      video([
        [S0, 1000],
        [S1, 1100], // the only honest mover: +100 over 0.5d = 200/day
      ]),
    ]);
    expect(payload.points).toHaveLength(1);
    expect(payload.points[0]).toMatchObject({ capturedAt: S1, viewsPerDay: 200, contributors: 1 });
  });

  it('sums likes/comments NULL-safe — only videos that exposed the delta contribute', () => {
    const payload = buildFandomPulse([
      // Exposes likes (10→30 ⇒ +40/day), comments hidden.
      video([
        [S0, 1000, 10, null],
        [S1, 1100, 30, null],
      ]),
      // Exposes comments (5→9 ⇒ +8/day), likes hidden.
      video([
        [S0, 2000, null, 5],
        [S1, 2200, null, 9],
      ]),
    ]);
    expect(payload.points).toHaveLength(1);
    expect(payload.points[0]).toMatchObject({
      viewsPerDay: 600, // (100 + 200) × 2/day
      likesPerDay: 40, // only the first video's +20/0.5d
      commentsPerDay: 8, // only the second video's +4/0.5d
      contributors: 2,
    });
  });

  it('leaves likes/comments null (never 0) when no video exposed the delta this sweep', () => {
    const payload = buildFandomPulse([
      video([
        [S0, 1000, null, null],
        [S1, 1100, null, null],
      ]),
    ]);
    expect(payload.points[0].viewsPerDay).toBe(200);
    expect(payload.points[0].likesPerDay).toBeNull();
    expect(payload.points[0].commentsPerDay).toBeNull();
  });

  it('respects a custom sweepGapHours (a tighter gap splits a clustered sweep)', () => {
    const videos = [
      video([
        ['2026-06-01T00:00:00Z', 1000],
        ['2026-06-01T12:00:00Z', 1100],
      ]),
      video([
        ['2026-06-01T00:03:00Z', 2000],
        ['2026-06-01T12:05:00Z', 2200],
      ]),
    ];
    // Default 6h gap → the 12:00/12:05 sweeps merge into one point.
    expect(buildFandomPulse(videos).points).toHaveLength(1);
    // A 36-second gap is tighter than the 5-minute drift → two separate points.
    expect(buildFandomPulse(videos, { sweepGapHours: 0.01 }).points).toHaveLength(2);
  });
});
