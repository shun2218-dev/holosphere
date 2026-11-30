import { describe, expect, it } from 'vitest';

import {
  type ActivityHeatmapPayload,
  activityHeatmapFromSnapshot,
  type TagEngagementPayload,
  topEngagementTags,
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

describe('topEngagementTags', () => {
  it('has no tags without a payload, or when the payload has none', () => {
    expect(topEngagementTags(null)).toEqual({ tags: [], minSampleSize: 0 });
    expect(topEngagementTags(tagPayload([], 5))).toEqual({ tags: [], minSampleSize: 5 });
  });

  it('keeps the order and the values of the payload', () => {
    const tags = [
      { tag: 'Minecraft', medianDensity: 0.04, sampleSize: 120 },
      { tag: 'Karaoke', medianDensity: 0.04, sampleSize: 30 },
      { tag: 'Chatting', medianDensity: 0.01, sampleSize: 8 },
    ];
    expect(topEngagementTags(tagPayload(tags))).toEqual({ tags, minSampleSize: 5 });
  });

  it('keeps 20 tags unless told otherwise', () => {
    const tags = Array.from({ length: 30 }, (_, i) => ({
      tag: `t${i}`,
      medianDensity: (30 - i) / 1000,
      sampleSize: 10,
    }));
    expect(topEngagementTags(tagPayload(tags)).tags).toEqual(tags.slice(0, 20));
    expect(topEngagementTags(tagPayload(tags), { limit: 5 }).tags).toEqual(tags.slice(0, 5));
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
