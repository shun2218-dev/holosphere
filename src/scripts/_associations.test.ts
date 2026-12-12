import { describe, expect, it } from 'vitest';

import {
  type AssociationStream,
  accumulateActivityHeatmap,
  accumulateTagEngagement,
  createActivityHeatmapAccumulator,
  createTagEngagementAccumulator,
  engagementDensity,
  finalizeActivityHeatmap,
  finalizeTagEngagement,
  HEATMAP_TIME_ZONE,
  median,
  zonedDayHour,
} from './_associations';

/** Build an `AssociationStream` tersely. */
function stream(opts: Partial<AssociationStream> = {}): AssociationStream {
  return {
    tags: opts.tags ?? [],
    viewCount: opts.viewCount ?? null,
    likeCount: opts.likeCount ?? null,
    commentCount: opts.commentCount ?? null,
  };
}

describe('engagementDensity (spec §3.1 — null/zero-safe)', () => {
  it('is (likes + comments) / views when both counts present and views > 0', () => {
    expect(engagementDensity({ viewCount: 1000, likeCount: 80, commentCount: 20 })).toBe(0.1);
  });

  it('is null when likeCount is hidden — never coerced to 0', () => {
    expect(engagementDensity({ viewCount: 1000, likeCount: null, commentCount: 20 })).toBeNull();
  });

  it('is null when commentCount is hidden — never coerced to 0', () => {
    expect(engagementDensity({ viewCount: 1000, likeCount: 80, commentCount: null })).toBeNull();
  });

  it('is null when views are absent or zero (zero-safe, no divide-by-zero)', () => {
    expect(engagementDensity({ viewCount: null, likeCount: 80, commentCount: 20 })).toBeNull();
    expect(engagementDensity({ viewCount: 0, likeCount: 80, commentCount: 20 })).toBeNull();
  });

  it('treats a real 0 like/comment count as a value, not as hidden', () => {
    // Both counts are a genuine 0 → density 0, distinct from the null (hidden) case.
    expect(engagementDensity({ viewCount: 1000, likeCount: 0, commentCount: 0 })).toBe(0);
  });
});

describe('median', () => {
  it('returns null for an empty list (no data, not 0)', () => {
    expect(median([])).toBeNull();
  });

  it('returns the middle element for an odd-length list (order-independent)', () => {
    expect(median([3, 1, 2])).toBe(2);
  });

  it('returns the mean of the two middle elements for an even-length list', () => {
    expect(median([1, 2, 3, 4])).toBe(2.5);
  });

  it('does not mutate its input', () => {
    const values = [3, 1, 2];
    median(values);
    expect(values).toEqual([3, 1, 2]);
  });
});

describe('finalizeTagEngagement', () => {
  it('publishes only tags meeting the minimum sample size', () => {
    const acc = createTagEngagementAccumulator();
    // 'Minecraft' on 3 qualifying streams; 'rare' on just 1.
    for (let i = 0; i < 3; i += 1) {
      accumulateTagEngagement(
        acc,
        stream({ tags: ['Minecraft'], viewCount: 100, likeCount: 10, commentCount: 0 }),
      );
    }
    accumulateTagEngagement(
      acc,
      stream({ tags: ['rare'], viewCount: 100, likeCount: 50, commentCount: 0 }),
    );

    const payload = finalizeTagEngagement(acc, 3);
    expect(payload.tags.map((t) => t.tag)).toEqual(['Minecraft']);
    expect(payload.tags[0]).toMatchObject({ medianDensity: 0.1, sampleSize: 3 });
    expect(payload.minSampleSize).toBe(3);
  });

  it('excludes streams with an undefined density from the sample (not counted as 0)', () => {
    const acc = createTagEngagementAccumulator();
    // Two qualifying (density 0.1) + two with hidden likes → only 2 in the sample.
    accumulateTagEngagement(
      acc,
      stream({ tags: ['x'], viewCount: 100, likeCount: 10, commentCount: 0 }),
    );
    accumulateTagEngagement(
      acc,
      stream({ tags: ['x'], viewCount: 100, likeCount: 10, commentCount: 0 }),
    );
    accumulateTagEngagement(
      acc,
      stream({ tags: ['x'], viewCount: 100, likeCount: null, commentCount: 0 }),
    );
    accumulateTagEngagement(
      acc,
      stream({ tags: ['x'], viewCount: 0, likeCount: 10, commentCount: 0 }),
    );

    const payload = finalizeTagEngagement(acc, 1);
    expect(payload.tags).toEqual([{ tag: 'x', medianDensity: 0.1, sampleSize: 2 }]);
  });

  it('counts a tag once per stream even when duplicated on that stream', () => {
    const acc = createTagEngagementAccumulator();
    accumulateTagEngagement(
      acc,
      stream({ tags: ['Valorant', 'Valorant'], viewCount: 100, likeCount: 5, commentCount: 0 }),
    );
    expect(finalizeTagEngagement(acc, 1).tags).toEqual([
      { tag: 'Valorant', medianDensity: 0.05, sampleSize: 1 },
    ]);
  });

  it('NFKC-folds tag spelling variants into one bucket', () => {
    const acc = createTagEngagementAccumulator();
    // Full-width "Ｖａｌｏｒａｎｔ" folds to ASCII "Valorant" → same bucket, sampleSize 2.
    accumulateTagEngagement(
      acc,
      stream({ tags: ['Valorant'], viewCount: 100, likeCount: 10, commentCount: 0 }),
    );
    accumulateTagEngagement(
      acc,
      stream({ tags: ['Ｖａｌｏｒａｎｔ'], viewCount: 100, likeCount: 10, commentCount: 0 }),
    );
    expect(finalizeTagEngagement(acc, 1).tags).toEqual([
      { tag: 'Valorant', medianDensity: 0.1, sampleSize: 2 },
    ]);
  });

  it('folds synonym spellings stored before the alias existed into the canonical tag (#383)', () => {
    const acc = createTagEngagementAccumulator();
    for (const tags of [
      ['Tetris 99'],
      ['テトリス99'],
      ['Tetris 99', 'テトリス99'],
      ['Tetris Effect'],
    ]) {
      accumulateTagEngagement(
        acc,
        stream({ tags, viewCount: 100, likeCount: 10, commentCount: 0 }),
      );
    }
    expect(finalizeTagEngagement(acc, 1).tags).toEqual([
      { tag: 'Tetris 99', medianDensity: 0.1, sampleSize: 3 },
      { tag: 'Tetris Effect', medianDensity: 0.1, sampleSize: 1 },
    ]);
  });

  it('sorts deterministically by median density desc, then tag asc', () => {
    const acc = createTagEngagementAccumulator();
    // 'low' density 0.01, 'mid'/'zed' both 0.05 → density desc then tag asc.
    accumulateTagEngagement(
      acc,
      stream({ tags: ['low'], viewCount: 100, likeCount: 1, commentCount: 0 }),
    );
    accumulateTagEngagement(
      acc,
      stream({ tags: ['zed'], viewCount: 100, likeCount: 5, commentCount: 0 }),
    );
    accumulateTagEngagement(
      acc,
      stream({ tags: ['mid'], viewCount: 100, likeCount: 5, commentCount: 0 }),
    );
    expect(finalizeTagEngagement(acc, 1).tags.map((t) => t.tag)).toEqual(['mid', 'zed', 'low']);
  });
});

describe('zonedDayHour (timezone-aware, process-TZ-independent)', () => {
  it('buckets in JST (UTC+9), not the process timezone', () => {
    // 2024-01-01T00:00:00Z is a Monday; +9h → Monday 09:00 JST.
    expect(zonedDayHour(new Date('2024-01-01T00:00:00Z'))).toEqual({ dayOfWeek: 1, hour: 9 });
  });

  it('rolls the day forward when UTC+9 crosses midnight', () => {
    // 2024-01-06 is a Saturday; 20:00Z + 9h → 2024-01-07 05:00 JST = Sunday 05:00.
    expect(zonedDayHour(new Date('2024-01-06T20:00:00Z'))).toEqual({ dayOfWeek: 0, hour: 5 });
  });

  it('uses Asia/Tokyo as the documented reference timezone', () => {
    expect(HEATMAP_TIME_ZONE).toBe('Asia/Tokyo');
  });
});

describe('finalizeActivityHeatmap', () => {
  it('counts streams into (day, hour) buckets with correct marginals and total', () => {
    const acc = createActivityHeatmapAccumulator();
    // Two streams in Monday 09:00 JST, one that rolls to Sunday 05:00 JST.
    accumulateActivityHeatmap(acc, new Date('2024-01-01T00:00:00Z'));
    accumulateActivityHeatmap(acc, new Date('2024-01-01T00:30:00Z'));
    accumulateActivityHeatmap(acc, new Date('2024-01-06T20:00:00Z'));

    const payload = finalizeActivityHeatmap(acc);
    expect(payload.total).toBe(3);
    expect(payload.grid).toHaveLength(7);
    expect(payload.grid[0]).toHaveLength(24);
    expect(payload.grid[1][9]).toBe(2); // Monday 09:00
    expect(payload.grid[0][5]).toBe(1); // Sunday 05:00
    expect(payload.byDayOfWeek[1]).toBe(2);
    expect(payload.byDayOfWeek[0]).toBe(1);
    expect(payload.byHour[9]).toBe(2);
    expect(payload.byHour[5]).toBe(1);
    // Marginals and grid must agree with the total.
    expect(payload.byDayOfWeek.reduce((a, b) => a + b, 0)).toBe(3);
    expect(payload.byHour.reduce((a, b) => a + b, 0)).toBe(3);
  });

  it('produces an all-zero grid and zero total for no streams', () => {
    const payload = finalizeActivityHeatmap(createActivityHeatmapAccumulator());
    expect(payload.total).toBe(0);
    expect(payload.byDayOfWeek).toEqual(new Array(7).fill(0));
    expect(payload.byHour).toEqual(new Array(24).fill(0));
  });
});
