import { describe, expect, it } from 'vitest';

import { TALENT_NAME_TAGS } from '@/data/talent-name-tags';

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
    expect(topEngagementTags(null, [])).toEqual({ tags: [], minSampleSize: 0 });
    expect(topEngagementTags(tagPayload([], 5), [])).toEqual({ tags: [], minSampleSize: 5 });
  });

  it('keeps the order and the values of the payload', () => {
    const tags = [
      { tag: 'Minecraft', medianDensity: 0.04, sampleSize: 120 },
      { tag: 'Karaoke', medianDensity: 0.04, sampleSize: 30 },
      { tag: 'Chatting', medianDensity: 0.01, sampleSize: 8 },
    ];
    expect(topEngagementTags(tagPayload(tags), [])).toEqual({ tags, minSampleSize: 5 });
  });

  it('keeps 20 tags unless told otherwise', () => {
    const tags = Array.from({ length: 30 }, (_, i) => ({
      tag: `t${i}`,
      medianDensity: (30 - i) / 1000,
      sampleSize: 10,
    }));
    expect(topEngagementTags(tagPayload(tags), []).tags).toEqual(tags.slice(0, 20));
    expect(topEngagementTags(tagPayload(tags), [], { limit: 5 }).tags).toEqual(tags.slice(0, 5));
  });

  describe('with the names of talents', () => {
    const left = (tags: string[], limit?: number) =>
      topEngagementTags(
        tagPayload(tags.map((tag) => ({ tag, medianDensity: 0.1, sampleSize: 5 }))),
        TALENT_NAME_TAGS,
        { limit },
      ).tags.map(({ tag }) => tag);

    it.each([
      ['an English full name', 'Anya Melfissa'],
      ['a Japanese full name', 'アーニャ・メルフィッサ'],
      ['a full name of one word', 'IRyS'],
      ['a reviewed short name', 'Anya'],
      ['upper case', 'ANYA'],
      ['full-width letters', 'Ａｎｙａ'],
      ['half-width katakana', 'ｱｰﾆｬ･ﾒﾙﾌｨｯｻ'],
      ['spaces around it', ' Tokino Sora '],
    ])('leaves out %s', (_, tag) => {
      expect(left(['Okami', tag])).toEqual(['Okami']);
    });

    // `Anya` is in each list to check that the names were applied.
    it.each([
      ['given names', ['Sora', 'Flare', 'Nova', 'Iris', 'Ao', 'Coco']],
      ['a full name that is also a character', ['Roboco']],
      ['works and characters with similar names', ['Okami', 'Anya Forger', 'アーニャ']],
      ['tags that only contain a name', ['Anya Melfissa 3D', 'Anyaland', 'Tokino Sora Live']],
      ['parts of a name', ['Melfissa', 'Tokino', 'すいせい']],
    ])('keeps %s', (_, tags) => {
      expect(left(['Anya', ...tags])).toEqual(tags);
    });

    it('lets the next tags move up', () => {
      expect(left(['Crystar', 'Anya', 'Gnosia', 'Okami', 'Pulse'], 3)).toEqual([
        'Crystar',
        'Gnosia',
        'Okami',
      ]);
    });

    it('shows fewer tags than the limit when there are no more', () => {
      expect(left(['Crystar', 'Anya', 'Gnosia'], 3)).toEqual(['Crystar', 'Gnosia']);
    });

    it('can leave out every tag', () => {
      expect(left(['Anya', 'ときのそら'])).toEqual([]);
    });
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
