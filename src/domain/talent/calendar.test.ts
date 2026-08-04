import { describe, expect, it } from 'vitest';
import type { Talent } from '../types';
import { buildCelebrationCalendar } from './calendar';

const talent = (id: string, debutDate: string, birthday: string | null): Talent => ({
  id,
  name: id,
  generation: 'gen1',
  debutDate,
  birthday,
  color: '#ffffff',
});

describe('buildCelebrationCalendar', () => {
  it('includes a birthday within the horizon and computes daysUntil', () => {
    const out = buildCelebrationCalendar([talent('a', '2020-01-01', '06-15')], {
      referenceDate: '2026-06-10',
      horizonDays: 30,
    });
    expect(out.find((c) => c.kind === 'birthday')).toMatchObject({
      talentId: 'a',
      monthDay: '06-15',
      daysUntil: 5,
    });
  });

  it('rolls a passed birthday to next year and drops it past the horizon', () => {
    const out = buildCelebrationCalendar([talent('a', '2020-01-01', '06-01')], {
      referenceDate: '2026-06-10',
      horizonDays: 30,
    });
    expect(out.find((c) => c.kind === 'birthday')).toBeUndefined();
  });

  it('computes debut-anniversary years and treats today as 0 days away', () => {
    const out = buildCelebrationCalendar([talent('a', '2020-06-10', null)], {
      referenceDate: '2026-06-10',
      horizonDays: 7,
    });
    expect(out).toEqual([
      expect.objectContaining({
        kind: 'debut-anniversary',
        daysUntil: 0,
        yearsSince: 6,
        monthDay: '06-10',
      }),
    ]);
  });

  it('rolls Feb-29 forward to Mar-1 in a non-leap year', () => {
    // 2027 is not a leap year → Feb-29 celebrated on Mar-1 (Feb 25 → Mar 1 = 4 days).
    const out = buildCelebrationCalendar([talent('a', '2020-01-01', '02-29')], {
      referenceDate: '2027-02-25',
      horizonDays: 10,
    });
    expect(out.find((c) => c.kind === 'birthday')).toMatchObject({
      monthDay: '02-29',
      daysUntil: 4,
    });
  });

  it('sorts soonest-first and returns [] for a bad reference date', () => {
    const out = buildCelebrationCalendar(
      [talent('a', '2020-06-20', null), talent('b', '2020-06-12', null)],
      { referenceDate: '2026-06-10', horizonDays: 30 },
    );
    expect(out.map((c) => c.daysUntil)).toEqual([2, 10]);
    expect(
      buildCelebrationCalendar([talent('a', '2020-06-20', null)], { referenceDate: 'nope' }),
    ).toEqual([]);
  });
});
