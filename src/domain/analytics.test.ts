import { describe, expect, it } from 'vitest';

import {
  type ActivityHeatmapPayload,
  activityHeatmapFromSnapshot,
  buildEngagementBars,
  type TagEngagementPayload,
} from './analytics';

const tagPayload = (
  tags: TagEngagementPayload['tags'],
  minSampleSize = 5,
): TagEngagementPayload => ({
  metric: 'median_engagement_density',
  formula: '(likeCount + commentCount) / viewCount',
  minSampleSize,
  tags,
});

const emptyGrid = (): number[][] => Array.from({ length: 7 }, () => new Array<number>(24).fill(0));

const heatmapPayload = (grid: number[][]): ActivityHeatmapPayload => ({
  metric: 'stream_activity_volume',
  timeZone: 'Asia/Tokyo',
  dayOfWeekConvention: '0=Sunday … 6=Saturday',
  total: grid.flat().reduce((a, b) => a + b, 0),
  byDayOfWeek: grid.map((row) => row.reduce((a, b) => a + b, 0)),
  byHour: Array.from({ length: 24 }, (_, h) => grid.reduce((sum, row) => sum + row[h], 0)),
  grid,
});

describe('buildEngagementBars', () => {
  it('returns an empty layout for a null payload (no fabricated bars)', () => {
    const layout = buildEngagementBars(null);
    expect(layout.bars).toEqual([]);
    expect(layout.maxDensity).toBe(0);
    expect(layout.totalTags).toBe(0);
    expect(layout.minSampleSize).toBe(0);
  });

  it('returns an empty layout (but keeps minSampleSize) for an empty tag list', () => {
    const layout = buildEngagementBars(tagPayload([], 5));
    expect(layout.bars).toEqual([]);
    expect(layout.minSampleSize).toBe(5);
  });

  it('normalizes bar widths to the densest tag and preserves the payload order', () => {
    const layout = buildEngagementBars(
      tagPayload([
        { tag: 'Minecraft', medianDensity: 0.04, sampleSize: 120 },
        { tag: 'Karaoke', medianDensity: 0.02, sampleSize: 30 },
        { tag: 'Chatting', medianDensity: 0.01, sampleSize: 8 },
      ]),
    );
    expect(layout.bars.map((b) => b.tag)).toEqual(['Minecraft', 'Karaoke', 'Chatting']);
    expect(layout.maxDensity).toBe(0.04);
    expect(layout.bars[0].fraction).toBe(1); // densest → full width
    expect(layout.bars[1].fraction).toBeCloseTo(0.5);
    expect(layout.bars[2].fraction).toBeCloseTo(0.25);
    expect(layout.bars[2].sampleSize).toBe(8);
    expect(layout.minSampleSize).toBe(5);
    expect(layout.totalTags).toBe(3);
  });

  it('caps to the top-N densest tags but reports the true total', () => {
    const tags = Array.from({ length: 30 }, (_, i) => ({
      tag: `t${i}`,
      medianDensity: (30 - i) / 1000,
      sampleSize: 10,
    }));
    const layout = buildEngagementBars(tagPayload(tags), { limit: 5 });
    expect(layout.bars).toHaveLength(5);
    expect(layout.bars[0].tag).toBe('t0'); // densest
    expect(layout.totalTags).toBe(30);
  });
});

describe('activityHeatmapFromSnapshot', () => {
  it('produces a dense 168-cell grid with no live-minutes', () => {
    const heatmap = activityHeatmapFromSnapshot(heatmapPayload(emptyGrid()));
    expect(heatmap.cells).toHaveLength(7 * 24);
    expect(heatmap.maxLiveMinutes).toBe(0);
    expect(heatmap.cells.every((c) => c.liveMinutes === 0)).toBe(true);
  });

  it('remaps the Sunday-indexed snapshot grid to the Monday-first component grid', () => {
    const grid = emptyGrid();
    grid[1][9] = 5; // snapshot Monday 09:00
    grid[0][22] = 3; // snapshot Sunday 22:00
    grid[6][0] = 7; // snapshot Saturday 00:00
    const heatmap = activityHeatmapFromSnapshot(heatmapPayload(grid));

    const at = (weekday: number, hour: number) =>
      heatmap.cells.find((c) => c.weekday === weekday && c.hour === hour)?.streamCount;

    expect(at(0, 9)).toBe(5); // component Monday (index 0)
    expect(at(6, 22)).toBe(3); // component Sunday (index 6)
    expect(at(5, 0)).toBe(7); // component Saturday (index 5)
    expect(heatmap.maxStreamCount).toBe(7);
  });
});
