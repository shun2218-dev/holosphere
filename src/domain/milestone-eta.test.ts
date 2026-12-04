import { describe, expect, it } from 'vitest';

import { etaFromNow } from './milestone-eta';

const NOW = new Date('2026-12-04T03:00:00Z');

describe('etaFromNow', () => {
  it('counts the range from now, not from the reading (#419 review)', () => {
    // Read two days ago, estimated 3 to 5 days from then: 1 to 3 days from now.
    const eta = etaFromNow(3, 5, '2026-12-02T03:00:00Z', NOW);
    expect(eta?.etaDaysSoonest).toBeCloseTo(1);
    expect(eta?.etaDaysLatest).toBeCloseTo(3);
  });

  it('lets the soonest end fall to 0 or below: it may already be there', () => {
    const eta = etaFromNow(1, 4, '2026-12-01T03:00:00Z', NOW);
    expect(eta?.etaDaysSoonest).toBeCloseTo(-2);
    expect(eta?.etaDaysLatest).toBeCloseTo(1);
  });

  it('drops a row whose latest end has passed', () => {
    expect(etaFromNow(1, 2, '2026-11-30T03:00:00Z', NOW)).toBeNull();
    expect(etaFromNow(1, 2, '2026-12-02T03:00:00Z', NOW)).toBeNull();
  });

  it('keeps the estimate for a reading taken now, or stamped just after', () => {
    expect(etaFromNow(1, 2, '2026-12-04T03:00:00Z', NOW)).toEqual({
      etaDaysSoonest: 1,
      etaDaysLatest: 2,
    });
    expect(etaFromNow(1, 2, '2026-12-04T04:00:00Z', NOW)).toEqual({
      etaDaysSoonest: 1,
      etaDaysLatest: 2,
    });
  });

  it('drops a row whose reading time cannot be read', () => {
    expect(etaFromNow(1, 2, 'not a date', NOW)).toBeNull();
  });
});
