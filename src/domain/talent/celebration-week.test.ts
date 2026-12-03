import { describe, expect, it } from 'vitest';

import type { Talent } from '../types';
import { addDays, planCelebrationWeek } from './celebration-week';
import { japanToday } from './next-celebration';

const talent = (id: string, debutDate: string, birthday: string | null): Talent => ({
  id,
  name: id,
  generation: 'gen1',
  debutDate,
  birthday,
  color: '#ffffff',
});

describe('addDays', () => {
  it('crosses month and year ends', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
  });
});

describe('planCelebrationWeek', () => {
  it('leads with everyone celebrated today', () => {
    const plan = planCelebrationWeek(
      [
        talent('ollie', '2020-12-04', null),
        talent('kobo', '2022-03-27', '12-04'),
        talent('anya', '2020-12-05', null),
      ],
      '2026-12-04',
    );
    expect(plan.lead.map((e) => e.talentId)).toEqual(['kobo', 'ollie']);
    expect(plan.lead[1]).toMatchObject({ date: '2026-12-04', daysUntil: 0, anniversary: 6 });
    expect(plan.week.map((e) => e.talentId)).toEqual(['anya']);
    expect(plan.week[0]).toMatchObject({ date: '2026-12-05', daysUntil: 1 });
  });

  it('leads with the next day when nobody is celebrated today', () => {
    const plan = planCelebrationWeek(
      [talent('mio', '2018-12-07', null), talent('shion', '2018-08-17', '12-08')],
      '2026-12-04',
    );
    expect(plan.lead.map((e) => e.talentId)).toEqual(['mio']);
    expect(plan.lead[0].daysUntil).toBe(3);
    expect(plan.week.map((e) => e.talentId)).toEqual(['shion']);
  });

  it('puts days after the first week behind the rest', () => {
    const plan = planCelebrationWeek(
      [talent('a', '2020-12-05', null), talent('b', '2020-12-12', null)],
      '2026-12-04',
    );
    expect(plan.week.map((e) => e.talentId)).toEqual([]);
    expect(plan.lead.map((e) => e.talentId)).toEqual(['a']);
    expect(plan.later.map((e) => e.talentId)).toEqual(['b']);
    expect(plan.later[0].daysUntil).toBe(8);
  });

  it('leads with a celebration weeks away when that is the first one', () => {
    const plan = planCelebrationWeek([talent('far', '2020-12-24', null)], '2026-12-04');
    expect(plan.lead[0]).toMatchObject({ talentId: 'far', daysUntil: 20 });
    expect(plan.week).toEqual([]);
    expect(plan.later).toEqual([]);
  });

  it('merges a birthday and an anniversary on the same day into one entry', () => {
    const plan = planCelebrationWeek([talent('both', '2021-12-04', '12-04')], '2026-12-04');
    expect(plan.lead).toEqual([
      expect.objectContaining({ talentId: 'both', birthday: true, anniversary: 5 }),
    ]);
  });

  it('is empty when nothing falls within the horizon', () => {
    expect(planCelebrationWeek([talent('a', '2020-06-01', '06-01')], '2026-12-04')).toEqual({
      lead: [],
      week: [],
      later: [],
    });
  });
});

describe('today in Japan, 00:00–09:00 JST (#419)', () => {
  // The old calendar used `toISOString()`, so at 02:00 JST on 12/4 it was still 12/3
  // and 12/4's celebration showed as tomorrow's.
  const roster = [talent('ollie', '2020-12-04', null)];
  const leadAt = (iso: string) => planCelebrationWeek(roster, japanToday(new Date(iso))).lead[0];

  it.each([
    ['00:00 JST', '2026-12-03T15:00:00Z'],
    ['02:00 JST', '2026-12-03T17:00:00Z'],
    ['08:59 JST', '2026-12-03T23:59:59Z'],
    ['09:00 JST', '2026-12-04T00:00:00Z'],
  ])('12/4 is today at %s', (_, iso) => {
    expect(leadAt(iso)).toMatchObject({ date: '2026-12-04', daysUntil: 0 });
  });

  it('12/4 is still tomorrow at 23:59 JST on 12/3', () => {
    expect(leadAt('2026-12-03T14:59:59Z')).toMatchObject({ date: '2026-12-04', daysUntil: 1 });
  });
});
