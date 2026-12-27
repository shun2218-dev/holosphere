import { describe, expect, it } from 'vitest';

import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';
import { formatCount } from '@/utils/format';

import { isCurrentTarget, nextViewMilestone, reachedViewMilestone } from './view-milestones';

const MAN = 10_000;
const OKU = 100_000_000;

/** Every milestone up to 3億, as the owner decided them (#538). */
const LADDER = [
  ...[10, 50],
  ...[100, 200, 300, 400, 500, 600, 700, 800, 900],
  ...[1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000],
  ...[10_000, 15_000, 20_000, 25_000, 30_000],
].map((count) => count * MAN);

describe('the milestones', () => {
  it('are exactly the decided ones: 20万–40万 and 60万–90万 are not among them', () => {
    // From 0 and then from each milestone, the next one is the next in the list.
    const starts = [0, ...LADDER.slice(0, -1)];
    expect(starts.map((views) => nextViewMilestone(views)?.target)).toEqual(LADDER);
  });

  it.each(
    LADDER.slice(0, -1).map((rung, index) => ({
      rung,
      before: LADDER[index - 1] ?? null,
      after: LADDER[index + 1],
    })),
  )('just below, at and just above $rung', ({ rung, before, after }) => {
    expect(nextViewMilestone(rung - 1)).toMatchObject({ target: rung, remaining: 1, near: true });
    expect(reachedViewMilestone(rung - 1)).toBe(before);

    // Exactly on one, a song has it and chases the next, from 0.
    const at = { target: after, remaining: after - rung, progress: 0, near: false };
    expect(nextViewMilestone(rung)).toEqual(at);
    expect(reachedViewMilestone(rung)).toBe(rung);

    expect(nextViewMilestone(rung + 1)).toMatchObject({
      target: after,
      remaining: after - rung - 1,
      near: false,
    });
    expect(reachedViewMilestone(rung + 1)).toBe(rung);
  });

  it('have no top: far above 2億 there is always a next one', () => {
    expect(nextViewMilestone(10 * OKU)).toMatchObject({ target: 10.5 * OKU, progress: 0 });
    expect(reachedViewMilestone(10 * OKU)).toBe(10 * OKU);
    expect(nextViewMilestone(171 * OKU + 1)?.target).toBe(171.5 * OKU);
    const huge = nextViewMilestone(Number.MAX_SAFE_INTEGER);
    expect(huge?.remaining).toBeGreaterThan(0);
    expect(huge?.remaining).toBeLessThanOrEqual(0.5 * OKU);
  });
});

describe('nextViewMilestone', () => {
  it('measures the line from the previous milestone', () => {
    expect(nextViewMilestone(1_437_000)).toEqual({
      target: 2_000_000,
      remaining: 563_000,
      progress: 0.437,
      near: false,
    });
    expect(nextViewMilestone(11_240_000)).toMatchObject({ target: 20_000_000, progress: 0.124 });
    expect(nextViewMilestone(5_060_000)).toMatchObject({ target: 6_000_000, progress: 0.06 });
    expect(nextViewMilestone(188_660_000)).toMatchObject({ target: 2 * OKU, progress: 0.7732 });
  });

  it('starts at 0 below the first milestone', () => {
    expect(nextViewMilestone(0)).toEqual({
      target: 100_000,
      remaining: 100_000,
      progress: 0,
      near: false,
    });
    expect(nextViewMilestone(50_000)).toMatchObject({ target: 100_000, progress: 0.5 });
  });

  it.each([
    90_000, 460_000, 950_000, 2_900_000, 9_900_000, 19_000_000, 99_000_000, 145_000_000,
    195_000_000, 245_000_000,
  ])('is near from 90%% of the way: %i', (views) => {
    expect(nextViewMilestone(views)?.near).toBe(true);
    expect(nextViewMilestone(views - 1)?.near).toBe(false);
  });

  it('a hidden count has none (never read as 0)', () => {
    expect(nextViewMilestone(null)).toBeNull();
    expect(nextViewMilestone(Number.NaN)).toBeNull();
    expect(nextViewMilestone(Number.POSITIVE_INFINITY)).toBeNull();
  });
});

describe('reachedViewMilestone', () => {
  it('has none at 0 or for a hidden count', () => {
    expect(reachedViewMilestone(0)).toBeNull();
    expect(reachedViewMilestone(null)).toBeNull();
    expect(reachedViewMilestone(Number.NaN)).toBeNull();
  });
});

describe('the milestones in words', () => {
  it.each([
    [99_999, '10万', '100K'],
    [1_437_000, '200万', '2M'],
    [9_999_999, '1,000万', '10M'],
    [11_240_000, '2,000万', '20M'],
    [89_000_000, '9,000万', '90M'],
    [99_999_999, '1億', '100M'],
    [OKU, '1.5億', '150M'],
    [1.5 * OKU, '2億', '200M'],
    [2 * OKU, '2.5億', '250M'],
    [10 * OKU, '10.5億', '1.05B'],
    [100 * OKU, '100.5億', '10.05B'],
  ])('%i is heading for %s / %s', (views, japanese, english) => {
    const target = nextViewMilestone(views)?.target ?? 0;
    expect(formatCount(target, 'ja')).toBe(japanese);
    expect(formatCount(target, 'en')).toBe(english);
  });

  it.each(['ja', 'en'] as const)('never read as reached one view early (#546, %s)', (locale) => {
    let previous = '';
    // Past 100億, so past 1B and 10B too.
    for (
      let rung = 100_000;
      rung <= 120 * OKU;
      rung = nextViewMilestone(rung)?.target ?? Infinity
    ) {
      const text = formatCount(rung, locale);
      expect(formatCount(rung - 1, locale)).not.toBe(text);
      expect(formatCount(rung + 1, locale)).toBe(text);
      expect(text).not.toBe(previous);
      previous = text;
    }
  });

  it.each([
    {
      locale: 'ja',
      dict: ja,
      // The first three, then each limit with its step, in order.
      rule: /10万・50万・100万回.*1,000万回まで100万回ごと.*1億回まで1,000万回ごと.*1億回からは5,000万回ごと/,
    },
    {
      locale: 'en',
      dict: en,
      rule: /100K, 500K and 1M views.*every 1M up to 10M.*every 10M up to 100M.*every 50M after that/,
    },
  ])('the notes on the pages give each step with its limit, in order ($locale)', ({
    dict,
    rule,
  }) => {
    for (const note of [dict.talent.songsNote, dict.music.talent.footer.milestones]) {
      expect(note).toMatch(rule);
      expect(note).not.toContain('{list}');
    }
  });
});

describe('isCurrentTarget', () => {
  it.each([
    [2_000_000, 1_900_000, true],
    [1_000_000, 950_000, true],
    // Saved with the milestones before #538.
    [5_000_000, 1_900_000, false],
    // Under the smallest one the board lists.
    [500_000, 480_000, false],
  ])('%i for a video at %i: %s', (target, views, expected) => {
    expect(isCurrentTarget(target, views)).toBe(expected);
  });
});
