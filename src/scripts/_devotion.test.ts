import { describe, expect, it } from 'vitest';

import {
  accumulateDevotion,
  createDevotionAccumulator,
  type DevotionVideo,
  finalizeDevotion,
  videoDevotion,
} from './_devotion';

/** Build a `DevotionVideo` from positional counts (any may be `null` = hidden). */
function video(
  videoId: string,
  viewCount: number | null,
  likeCount: number | null,
  commentCount: number | null,
  title = `title-${videoId}`,
): DevotionVideo {
  return { videoId, title, viewCount, likeCount, commentCount };
}

/** Fold a list of videos through a fresh accumulator and finalize. */
function rollup(videos: DevotionVideo[]) {
  const acc = createDevotionAccumulator();
  for (const v of videos) accumulateDevotion(acc, v);
  return finalizeDevotion(acc);
}

describe('videoDevotion (per-video ratios)', () => {
  it('computes both ratios when every count is present', () => {
    expect(videoDevotion({ viewCount: 1000, likeCount: 50, commentCount: 10 })).toEqual({
      warmth: 0.05,
      conversation: 0.01,
    });
  });

  it('omits warmth (null, never 0) when likes are hidden, keeping conversation', () => {
    expect(videoDevotion({ viewCount: 1000, likeCount: null, commentCount: 10 })).toEqual({
      warmth: null,
      conversation: 0.01,
    });
  });

  it('omits conversation (null, never 0) when comments are hidden, keeping warmth', () => {
    expect(videoDevotion({ viewCount: 1000, likeCount: 50, commentCount: null })).toEqual({
      warmth: 0.05,
      conversation: null,
    });
  });

  it('keeps a real 0 count as a real 0 ratio (distinct from a hidden null)', () => {
    expect(videoDevotion({ viewCount: 1000, likeCount: 0, commentCount: 0 })).toEqual({
      warmth: 0,
      conversation: 0,
    });
  });

  it('yields null for both ratios when the view count is absent or non-positive', () => {
    expect(videoDevotion({ viewCount: null, likeCount: 50, commentCount: 10 })).toEqual({
      warmth: null,
      conversation: null,
    });
    expect(videoDevotion({ viewCount: 0, likeCount: 50, commentCount: 10 })).toEqual({
      warmth: null,
      conversation: null,
    });
  });
});

describe('Devotion rollup — empty / degenerate inputs', () => {
  it('returns all-null ratios and an absent top video for no videos', () => {
    expect(rollup([])).toEqual({
      warmth: null,
      conversation: null,
      warmthSampleSize: 0,
      conversationSampleSize: 0,
      videoCount: 0,
      topVideo: null,
    });
  });

  it('excludes videos with a null or non-positive view count from every tally', () => {
    const result = rollup([
      video('a', null, 100, 20), // no view count → no honest denominator
      video('b', 0, 100, 20), // zero views → excluded
    ]);
    expect(result).toEqual({
      warmth: null,
      conversation: null,
      warmthSampleSize: 0,
      conversationSampleSize: 0,
      videoCount: 0,
      topVideo: null,
    });
  });
});

describe('Devotion rollup — NULL-safe ratios (the load-bearing rule)', () => {
  it('omits warmth entirely when likes are hidden, with no crash and no 0%', () => {
    const result = rollup([video('a', 1000, null, 10), video('b', 2000, null, 40)]);
    // Likes hidden everywhere → warmth null (omitted), never 0.
    expect(result.warmth).toBeNull();
    expect(result.warmthSampleSize).toBe(0);
    // Conversation still aggregates: (10 + 40) / (1000 + 2000).
    expect(result.conversation).toBeCloseTo(50 / 3000, 6);
    expect(result.conversationSampleSize).toBe(2);
    expect(result.videoCount).toBe(2);
    // Most-loved upload needs both counts → none qualifies.
    expect(result.topVideo).toBeNull();
  });

  it('omits conversation entirely when comments are hidden, keeping warmth', () => {
    const result = rollup([video('a', 1000, 80, null), video('b', 1000, 120, null)]);
    expect(result.conversation).toBeNull();
    expect(result.conversationSampleSize).toBe(0);
    expect(result.warmth).toBeCloseTo(200 / 2000, 6);
    expect(result.warmthSampleSize).toBe(2);
    expect(result.topVideo).toBeNull();
  });

  it('keeps each ratio on its own denominator when visibility differs per video', () => {
    const result = rollup([
      video('a', 1000, 50, null), // warmth only
      video('b', 4000, null, 80), // conversation only
    ]);
    // warmth = 50 / 1000 (only video a's views), NOT 50 / 5000.
    expect(result.warmth).toBeCloseTo(50 / 1000, 6);
    expect(result.warmthSampleSize).toBe(1);
    // conversation = 80 / 4000 (only video b's views), NOT 80 / 5000.
    expect(result.conversation).toBeCloseTo(80 / 4000, 6);
    expect(result.conversationSampleSize).toBe(1);
    expect(result.videoCount).toBe(2);
  });

  it('counts a real 0 like count (0 is a value, not a hidden null)', () => {
    const result = rollup([video('a', 1000, 0, 5), video('b', 1000, 100, 5)]);
    // warmth = (0 + 100) / 2000 — the genuine-zero video IS in the denominator.
    expect(result.warmth).toBeCloseTo(100 / 2000, 6);
    expect(result.warmthSampleSize).toBe(2);
  });
});

describe('Devotion rollup — view-weighted aggregate (not mean-of-ratios)', () => {
  it('weights by views: a high-view low-ratio video dominates the aggregate', () => {
    const result = rollup([
      video('small', 100, 50, 0), // ratio 0.5 but tiny reach
      video('big', 1_000_000, 100_000, 0), // ratio 0.1 but huge reach
    ]);
    // Aggregate = 100050 / 1000100 ≈ 0.10004, near the big video — NOT (0.5 + 0.1)/2 = 0.3.
    expect(result.warmth).toBeCloseTo(100_050 / 1_000_100, 6);
    expect(result.warmth).toBeLessThan(0.11);
  });
});

describe('Devotion rollup — most-loved upload', () => {
  it('features the upload with the highest combined density (both counts visible)', () => {
    const result = rollup([
      video('a', 1000, 50, 10, 'Cozy ASMR'), // density 0.06
      video('b', 1000, 90, 30, 'Birthday live'), // density 0.12 ← winner
      video('c', 1000, null, 30, 'Hidden likes'), // not eligible (likes hidden)
    ]);
    expect(result.topVideo).toEqual({
      videoId: 'b',
      title: 'Birthday live',
      warmth: 0.09,
      conversation: 0.03,
    });
  });

  it('breaks density ties deterministically by smaller videoId', () => {
    const result = rollup([
      video('zeta', 1000, 50, 10),
      video('alpha', 1000, 50, 10), // identical density → alpha wins (id asc)
    ]);
    expect(result.topVideo?.videoId).toBe('alpha');
  });

  it('has no most-loved upload when no video has both counts visible', () => {
    const result = rollup([video('a', 1000, 50, null), video('b', 1000, null, 10)]);
    expect(result.topVideo).toBeNull();
  });
});

describe('Devotion rollup — determinism', () => {
  it('rounds ratios to a fixed precision so re-runs match exactly', () => {
    const videos = [video('a', 3000, 137, 11), video('b', 7000, 233, 29)];
    expect(rollup(videos)).toEqual(rollup([...videos].reverse()));
    // 6-dp rounded, stable.
    const result = rollup(videos);
    expect(result.warmth).toBe(Math.round((370 / 10000) * 1e6) / 1e6);
    expect(result.conversation).toBe(Math.round((40 / 10000) * 1e6) / 1e6);
  });
});
