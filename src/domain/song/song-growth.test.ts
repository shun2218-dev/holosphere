import { describe, expect, it } from 'vitest';

import { gainOf, MAX_ETA_DAYS, milestoneEtaDays, songGrowth } from './song-growth';
import { nextViewMilestone } from './view-milestones';

/** A gain over a whole 7 days. */
const week = (views: number) => ({ views, days: 7 });

describe('milestoneEtaDays', () => {
  it('divides what is left by the rate over the days the gain took, rounded up', () => {
    // 987.5万 → 1,000万: 12.5万 left at 7万 a week (1万 a day) → 13 days.
    expect(milestoneEtaDays(nextViewMilestone(9_875_000), week(70_000))).toBe(13);
  });

  it('uses the real span, not 7: the same gain over 6.5 days is faster', () => {
    // 12.5万 left at 7万 per 6.5 days (about 10,769 a day) → 11.6… → 12 days.
    expect(milestoneEtaDays(nextViewMilestone(9_875_000), { views: 70_000, days: 6.5 })).toBe(12);
  });

  it('is at least one day', () => {
    expect(milestoneEtaDays(nextViewMilestone(9_999_999), week(7_000_000))).toBe(1);
  });

  it('is only given for a song close to its next round number', () => {
    // 143.7万 → 500万 is 10% of the way.
    expect(milestoneEtaDays(nextViewMilestone(1_437_000), week(700_000))).toBeNull();
  });

  it('is null with no gain, no growth, no span, or too far off', () => {
    const near = nextViewMilestone(4_886_000);
    expect(milestoneEtaDays(near, null)).toBeNull();
    expect(milestoneEtaDays(near, undefined)).toBeNull();
    expect(milestoneEtaDays(near, week(0))).toBeNull();
    expect(milestoneEtaDays(near, { views: 1_000, days: 0 })).toBeNull();
    expect(milestoneEtaDays(near, { views: 1_000, days: Number.NaN })).toBeNull();
    // 11.4万 left at 100 a week is ~22 years.
    expect(milestoneEtaDays(near, week(100))).toBeNull();
    expect(milestoneEtaDays(near, week((114_000 / MAX_ETA_DAYS) * 7))).toBe(MAX_ETA_DAYS);
    expect(milestoneEtaDays(null, week(1_000))).toBeNull();
  });
});

describe('songGrowth', () => {
  it('looks the gain up by id; a missing one is null, a 0 stays 0', () => {
    const gains = { a: week(0), b: week(50_000) };
    expect(songGrowth(1_000_000, gains, 'a').gain).toBe(0);
    expect(songGrowth(1_000_000, gains, 'b').gain).toBe(50_000);
    expect(songGrowth(1_000_000, gains, 'c').gain).toBeNull();
    // Not a key from the prototype.
    expect(songGrowth(1_000_000, gains, 'toString').gain).toBeNull();
    expect(gainOf(gains, 'b')).toBe(50_000);
    expect(gainOf(gains, 'toString')).toBeNull();
  });

  it('has no milestone for a hidden count', () => {
    expect(songGrowth(null, { a: week(5) }, 'a')).toEqual({
      gain: 5,
      milestone: null,
      etaDays: null,
    });
  });
});
