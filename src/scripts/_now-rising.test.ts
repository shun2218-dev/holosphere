import { describe, expect, it } from 'vitest';

import { buildNowRising, type NowRisingVideo } from './_now-rising';
import type { VelocitySample } from './_velocity';

/**
 * Build a video from `[capturedAt, viewCount]` pairs. Likes/comments are irrelevant to the
 * view-velocity ranking, so they default to `null` (hidden) — the ranking must not depend
 * on them.
 */
function video(
  videoId: string,
  talentId: string,
  samples: ReadonlyArray<[string, number | null]>,
  title = `title-${videoId}`,
): NowRisingVideo {
  const mapped: VelocitySample[] = samples.map(([capturedAt, viewCount]) => ({
    capturedAt,
    viewCount,
    likeCount: null,
    commentCount: null,
  }));
  return { videoId, talentId, title, samples: mapped };
}

/** A two-sample video one day apart, gaining `perDay` views — i.e. velocity = `perDay`. */
function mover(videoId: string, talentId: string, perDay: number): NowRisingVideo {
  return video(videoId, talentId, [
    ['2026-06-01T00:00:00Z', 1000],
    ['2026-06-02T00:00:00Z', 1000 + perDay],
  ]);
}

describe('buildNowRising (z-score vs. per-talent baseline)', () => {
  it('returns an empty board (with metadata) for no videos', () => {
    const payload = buildNowRising([]);
    expect(payload.entries).toEqual([]);
    expect(payload).toMatchObject({
      metric: 'now_rising',
      basis: 'views_per_day_zscore_vs_talent_baseline',
      minBaselineVideos: 3,
      topN: 20,
    });
  });

  it('ranks a stream accelerating above its talent baseline, excluding at/below it', () => {
    // Talent A: two routine 100/day streams + one 600/day breakout. mean=266.7, only the
    // breakout sits above the baseline (z>0); the routine pair are at/below it.
    const payload = buildNowRising([
      mover('a1', 'A', 100),
      mover('a2', 'A', 100),
      mover('a3', 'A', 600),
    ]);
    expect(payload.entries).toHaveLength(1);
    expect(payload.entries[0]).toMatchObject({ videoId: 'a3', talentId: 'A', viewsPerDay: 600 });
    expect(payload.entries[0].zScore).toBeGreaterThan(0);
    expect(payload.entries[0].baselineSize).toBe(3);
  });

  it('is no-shaming: a small channel breakout outranks a giant routine day', () => {
    // BIG: high but uniform velocities — its top stream barely beats its own norm.
    // SMALL: tiny velocities with one relative breakout — far above its own norm.
    const payload = buildNowRising([
      mover('big-lo', 'BIG', 9000),
      mover('big-mid', 'BIG', 10000),
      mover('big-hi', 'BIG', 11000),
      mover('small-a', 'SMALL', 5),
      mover('small-b', 'SMALL', 5),
      mover('small-breakout', 'SMALL', 50),
    ]);
    // Each talent contributes only its single above-baseline stream.
    expect(payload.entries.map((e) => e.videoId)).toEqual(['small-breakout', 'big-hi']);
    // The winner has a FAR smaller absolute rate — proof the ranking is baseline-relative.
    expect(payload.entries[0].viewsPerDay).toBe(50);
    expect(payload.entries[1].viewsPerDay).toBe(11000);
    expect(payload.entries[0].zScore).toBeGreaterThan(payload.entries[1].zScore);
  });

  it('excludes a talent below MIN_BASELINE_VIDEOS even with a huge mover', () => {
    // Only two qualifying videos — no trustworthy norm, so nothing ranks.
    const payload = buildNowRising([mover('a1', 'A', 50), mover('a2', 'A', 100000)]);
    expect(payload.entries).toEqual([]);
  });

  it('respects a custom minBaselineVideos threshold', () => {
    const videos = [mover('a1', 'A', 100), mover('a2', 'A', 600)];
    expect(buildNowRising(videos, { minBaselineVideos: 3 }).entries).toEqual([]);
    // Lowered to 2, the breakout now ranks.
    const lowered = buildNowRising(videos, { minBaselineVideos: 2 });
    expect(lowered.entries.map((e) => e.videoId)).toEqual(['a2']);
  });

  it('emits nothing when a talent baseline is flat (stddev = 0, no divide-by-zero)', () => {
    const payload = buildNowRising([
      mover('a1', 'A', 100),
      mover('a2', 'A', 100),
      mover('a3', 'A', 100),
    ]);
    expect(payload.entries).toEqual([]);
  });

  it('drops videos with no computable velocity from the baseline and the board', () => {
    // a4 has a decreasing view count (counter reset → null velocity) and a5 has a single
    // lone sample (null velocity). Neither should count toward the baseline of three, nor
    // appear. With them excluded, A has exactly 3 qualifying videos and one breakout.
    const payload = buildNowRising([
      mover('a1', 'A', 100),
      mover('a2', 'A', 100),
      mover('a3', 'A', 600),
      video('a4', 'A', [
        ['2026-06-01T00:00:00Z', 5000],
        ['2026-06-02T00:00:00Z', 4000], // decrease → clamped to null
      ]),
      video('a5', 'A', [['2026-06-01T00:00:00Z', 9999]]), // single sample → null
    ]);
    expect(payload.entries.map((e) => e.videoId)).toEqual(['a3']);
    expect(payload.entries[0].baselineSize).toBe(3); // a4/a5 did not inflate the baseline
  });

  it('caps the board at top-N, keeping the highest z-scores', () => {
    // Three talents, each with one breakout but a DIFFERENT baseline *shape* (the z-score
    // is scale-invariant, so the shape — not the magnitude — sets the score):
    //   B {100,100,1000}            → z ≈ 1.414
    //   A {100,100,100,700}         → z ≈ 1.732
    //   C {100,100,100,100,2000}    → z ≈ 2.000
    // topN=2 keeps C and A; B is dropped.
    const videos = [
      mover('b1', 'B', 100),
      mover('b2', 'B', 100),
      mover('b-break', 'B', 1000),
      mover('a1', 'A', 100),
      mover('a2', 'A', 100),
      mover('a3', 'A', 100),
      mover('a-break', 'A', 700),
      mover('c1', 'C', 100),
      mover('c2', 'C', 100),
      mover('c3', 'C', 100),
      mover('c4', 'C', 100),
      mover('c-break', 'C', 2000),
    ];
    const payload = buildNowRising(videos, { topN: 2 });
    expect(payload.entries).toHaveLength(2);
    expect(payload.entries.map((e) => e.videoId)).toEqual(['c-break', 'a-break']);
  });

  it('uses only the two most recent samples (an old spike does not inflate velocity)', () => {
    const payload = buildNowRising([
      // a-spike had a huge jump days ago but is flat recently → ~0/day, below baseline.
      video('a-spike', 'A', [
        ['2026-06-01T00:00:00Z', 1000],
        ['2026-06-02T00:00:00Z', 900000],
        ['2026-06-05T00:00:00Z', 900100],
        ['2026-06-06T00:00:00Z', 900110], // newest two: +10/day
      ]),
      mover('a2', 'A', 100),
      mover('a3', 'A', 800),
    ]);
    expect(payload.entries.map((e) => e.videoId)).toEqual(['a3']);
  });

  it('breaks ties deterministically by rate then videoId', () => {
    // Two talents with identical-shaped baselines → identical z and rate for their movers.
    const payload = buildNowRising([
      mover('z-second', 'A', 100),
      mover('a1', 'A', 100),
      mover('a-first', 'A', 600),
      mover('b1', 'B', 100),
      mover('b2', 'B', 100),
      mover('z-second-but-b', 'B', 600),
    ]);
    // Equal z and equal rate (600) → ordered by videoId asc.
    expect(payload.entries.map((e) => e.videoId)).toEqual(['a-first', 'z-second-but-b']);
  });

  it('attaches a bounded, ascending sparkline series and the latest timestamp', () => {
    const payload = buildNowRising(
      [
        mover('a1', 'A', 100),
        mover('a2', 'A', 100),
        video('a3', 'A', [
          ['2026-06-01T00:00:00Z', 100],
          ['2026-06-02T00:00:00Z', 200],
          ['2026-06-03T00:00:00Z', 400],
          ['2026-06-04T00:00:00Z', 900], // +500/day over the newest two
        ]),
      ],
      { maxSparkPoints: 3 },
    );
    const entry = payload.entries[0];
    expect(entry.videoId).toBe('a3');
    expect(entry.spark).toEqual([200, 400, 900]); // last 3, ascending by time
    expect(entry.latestCapturedAt).toBe('2026-06-04T00:00:00Z');
    expect(entry.viewsPerDay).toBe(500);
  });

  it('preserves a null reading in the sparkline as a gap (never coerced to 0)', () => {
    const payload = buildNowRising(
      [
        mover('a1', 'A', 100),
        mover('a2', 'A', 100),
        video('a3', 'A', [
          ['2026-06-01T00:00:00Z', null], // not yet swept
          ['2026-06-02T00:00:00Z', 100],
          ['2026-06-03T00:00:00Z', 700], // +600/day over the newest two
        ]),
      ],
      { maxSparkPoints: 8 },
    );
    expect(payload.entries[0].spark).toEqual([null, 100, 700]);
  });

  it('does not let likes/comments influence the view-velocity ranking', () => {
    const withEngagement: NowRisingVideo = {
      videoId: 'a3',
      talentId: 'A',
      title: 'breakout',
      samples: [
        { capturedAt: '2026-06-01T00:00:00Z', viewCount: 1000, likeCount: 10, commentCount: 1 },
        { capturedAt: '2026-06-02T00:00:00Z', viewCount: 1600, likeCount: 9, commentCount: 0 },
      ],
    };
    const payload = buildNowRising([mover('a1', 'A', 100), mover('a2', 'A', 100), withEngagement]);
    expect(payload.entries.map((e) => e.videoId)).toEqual(['a3']);
    expect(payload.entries[0].viewsPerDay).toBe(600); // declining likes/comments ignored
  });
});
