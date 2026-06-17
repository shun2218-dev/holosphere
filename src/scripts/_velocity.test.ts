import { describe, expect, it } from 'vitest';

import { computeVelocity, type VelocitySample } from './_velocity';

/** A full sample at `capturedAt` with every count visible; override per case. */
function sample(capturedAt: string, over: Partial<VelocitySample> = {}): VelocitySample {
  return { capturedAt, viewCount: 0, likeCount: 0, commentCount: 0, ...over };
}

describe('computeVelocity (per-video instantaneous per-day velocity)', () => {
  it('returns all-null for an empty series', () => {
    expect(computeVelocity([])).toEqual({
      viewsPerDay: null,
      likesPerDay: null,
      commentsPerDay: null,
      elapsedDays: null,
      latestCapturedAt: null,
      sampleCount: 0,
    });
  });

  it('returns all-null rates for a single lone reading but keeps its timestamp', () => {
    const v = computeVelocity([sample('2026-06-01T00:00:00Z', { viewCount: 100 })]);
    expect(v.viewsPerDay).toBeNull();
    expect(v.elapsedDays).toBeNull();
    expect(v.latestCapturedAt).toBe('2026-06-01T00:00:00Z');
    expect(v.sampleCount).toBe(1);
  });

  it('computes per-day rates between two samples', () => {
    const v = computeVelocity([
      sample('2026-06-01T00:00:00Z', { viewCount: 1000, likeCount: 100, commentCount: 10 }),
      sample('2026-06-03T00:00:00Z', { viewCount: 5000, likeCount: 300, commentCount: 70 }),
    ]);
    // +4000 views / +200 likes / +60 comments over 2 days.
    expect(v.viewsPerDay).toBe(2000);
    expect(v.likesPerDay).toBe(100);
    expect(v.commentsPerDay).toBe(30);
    expect(v.elapsedDays).toBe(2);
    expect(v.latestCapturedAt).toBe('2026-06-03T00:00:00Z');
    expect(v.sampleCount).toBe(2);
  });

  it('normalizes a sub-day (12h) gap to a per-day rate', () => {
    const v = computeVelocity([
      sample('2026-06-01T00:00:00Z', { viewCount: 1000 }),
      sample('2026-06-01T12:00:00Z', { viewCount: 1500 }),
    ]);
    // +500 views over 0.5 day → 1000/day.
    expect(v.elapsedDays).toBe(0.5);
    expect(v.viewsPerDay).toBe(1000);
  });

  it('uses only the two most recent samples, ignoring older history', () => {
    const v = computeVelocity([
      sample('2026-06-01T00:00:00Z', { viewCount: 0 }),
      sample('2026-06-02T00:00:00Z', { viewCount: 999999 }),
      sample('2026-06-04T00:00:00Z', { viewCount: 1000 }),
      sample('2026-06-05T00:00:00Z', { viewCount: 1100 }),
    ]);
    // Newest two: 1000 → 1100 over 1 day = 100/day; the older spike is irrelevant.
    expect(v.viewsPerDay).toBe(100);
    expect(v.sampleCount).toBe(4);
  });

  it('is order-independent (unsorted input still picks the newest two)', () => {
    const v = computeVelocity([
      sample('2026-06-05T00:00:00Z', { viewCount: 1100 }),
      sample('2026-06-01T00:00:00Z', { viewCount: 0 }),
      sample('2026-06-04T00:00:00Z', { viewCount: 1000 }),
    ]);
    expect(v.viewsPerDay).toBe(100);
    expect(v.latestCapturedAt).toBe('2026-06-05T00:00:00Z');
  });

  it('yields a null rate for a metric hidden on one endpoint (NULL-safe)', () => {
    const v = computeVelocity([
      sample('2026-06-01T00:00:00Z', { viewCount: 1000, likeCount: null, commentCount: 10 }),
      sample('2026-06-02T00:00:00Z', { viewCount: 2000, likeCount: 50, commentCount: 20 }),
    ]);
    expect(v.viewsPerDay).toBe(1000);
    expect(v.likesPerDay).toBeNull(); // hidden on the older endpoint → unknown, not a rate
    expect(v.commentsPerDay).toBe(10);
  });

  it('yields a null rate for a metric hidden on both endpoints', () => {
    const v = computeVelocity([
      sample('2026-06-01T00:00:00Z', { viewCount: 1000, likeCount: null }),
      sample('2026-06-02T00:00:00Z', { viewCount: 2000, likeCount: null }),
    ]);
    expect(v.likesPerDay).toBeNull();
  });

  it('does not confuse a real 0 with a hidden null', () => {
    const v = computeVelocity([
      sample('2026-06-01T00:00:00Z', { viewCount: 0, likeCount: 0, commentCount: 0 }),
      sample('2026-06-02T00:00:00Z', { viewCount: 10, likeCount: 4, commentCount: 0 }),
    ]);
    expect(v.viewsPerDay).toBe(10);
    expect(v.likesPerDay).toBe(4);
    expect(v.commentsPerDay).toBe(0); // a genuine flat 0, not null
  });

  it('guards equal timestamps (zero elapsed → null rates, elapsedDays 0)', () => {
    const v = computeVelocity([
      sample('2026-06-01T00:00:00Z', { viewCount: 1000 }),
      sample('2026-06-01T00:00:00Z', { viewCount: 2000 }),
    ]);
    expect(v.viewsPerDay).toBeNull();
    expect(v.elapsedDays).toBe(0);
    expect(v.sampleCount).toBe(2);
  });

  it('clamps a decreasing view count (counter reset/correction) to null', () => {
    const v = computeVelocity([
      sample('2026-06-01T00:00:00Z', { viewCount: 5000 }),
      sample('2026-06-02T00:00:00Z', { viewCount: 4000 }),
    ]);
    expect(v.viewsPerDay).toBeNull(); // views are monotonic; a drop is not real velocity
  });

  it('keeps a negative like velocity (un-likes are a real signal)', () => {
    const v = computeVelocity([
      sample('2026-06-01T00:00:00Z', { likeCount: 300, viewCount: 1000 }),
      sample('2026-06-02T00:00:00Z', { likeCount: 250, viewCount: 1000 }),
    ]);
    expect(v.likesPerDay).toBe(-50);
    expect(v.viewsPerDay).toBe(0); // views flat → genuine 0, not clamped
  });

  it('keeps a negative comment velocity (deleted comments are real)', () => {
    const v = computeVelocity([
      sample('2026-06-01T00:00:00Z', { commentCount: 70 }),
      sample('2026-06-02T00:00:00Z', { commentCount: 40 }),
    ]);
    expect(v.commentsPerDay).toBe(-30);
  });

  it('returns null rates and null elapsedDays for an unparseable timestamp', () => {
    const v = computeVelocity([
      sample('2026-06-01T00:00:00Z', { viewCount: 1000 }),
      sample('not-a-date', { viewCount: 2000 }),
    ]);
    expect(v.viewsPerDay).toBeNull();
    expect(v.elapsedDays).toBeNull();
  });
});
