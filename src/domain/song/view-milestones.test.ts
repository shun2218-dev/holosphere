import { describe, expect, it } from 'vitest';

import { nextViewMilestone, VIEW_MILESTONES } from './view-milestones';

describe('nextViewMilestone', () => {
  it('runs from the previous round number to the next one', () => {
    expect(nextViewMilestone(1_437_000)).toEqual({
      target: 5_000_000,
      remaining: 3_563_000,
      progress: (1_437_000 - 1_000_000) / 4_000_000,
      near: false,
    });
  });

  it('starts at 0 below the first rung', () => {
    expect(nextViewMilestone(0)?.progress).toBe(0);
    expect(nextViewMilestone(50_000)).toMatchObject({ target: 100_000, progress: 0.5 });
  });

  it('a song exactly on a rung chases the next one', () => {
    expect(nextViewMilestone(1_000_000)).toMatchObject({ target: 5_000_000, progress: 0 });
  });

  it('is near from 90% of the way', () => {
    expect(nextViewMilestone(4_600_000)?.near).toBe(true);
    expect(nextViewMilestone(4_599_999)?.near).toBe(false);
  });

  it('goes up to 2億, and has nothing beyond it', () => {
    expect(VIEW_MILESTONES.at(-1)).toBe(200_000_000);
    expect(nextViewMilestone(190_000_000)).toMatchObject({ target: 200_000_000, near: true });
    expect(nextViewMilestone(200_000_000)).toBeNull();
  });

  it('a hidden count has none (never read as 0)', () => {
    expect(nextViewMilestone(null)).toBeNull();
  });
});
