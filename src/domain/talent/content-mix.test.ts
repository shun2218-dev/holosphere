import { describe, expect, it } from 'vitest';

import { buildContentMix } from './content-mix';
import type { CategoryCount } from './talent-profile';

const cat = (
  category: CategoryCount['category'],
  count: number,
  minutes = count * 60,
): CategoryCount => ({ category, count, minutes }) as CategoryCount;

describe('buildContentMix', () => {
  it('gives each category its share of the total', () => {
    const mix = buildContentMix([cat('game', 3), cat('chatting', 1)]);
    expect(mix.map((s) => s.percent)).toEqual([75, 25]);
  });

  it('keeps the category fields alongside the share', () => {
    const [first] = buildContentMix([cat('game', 2, 120)]);
    expect(first).toMatchObject({ category: 'game', count: 2, minutes: 120, percent: 100 });
  });

  it('preserves the incoming order — the bar and its legend read the same way', () => {
    const mix = buildContentMix([cat('chatting', 1), cat('game', 9)]);
    expect(mix.map((s) => s.category)).toEqual(['chatting', 'game']);
  });

  it('yields 0%, never NaN, when the talent has no streams', () => {
    const mix = buildContentMix([cat('game', 0), cat('chatting', 0)]);
    expect(mix.map((s) => s.percent)).toEqual([0, 0]);
  });

  it('returns nothing for no categories', () => {
    expect(buildContentMix([])).toEqual([]);
  });

  it('sums to 100 for any split', () => {
    const mix = buildContentMix([cat('game', 1), cat('chatting', 1), cat('singing_stream', 1)]);
    expect(mix.reduce((sum, s) => sum + s.percent, 0)).toBeCloseTo(100);
  });
});
