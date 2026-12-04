import { describe, expect, it } from 'vitest';

import type { GrowthPoint } from './growth';
import { axisTicks, buildViewGains, firstReadingDay, readingInstant } from './weekly-views';

const p = (date: string, views: number | null): GrowthPoint => ({
  date,
  views,
  likes: null,
  comments: null,
  viewVelocity: null,
});

/** One point per day from `start`, with the given totals. */
const daily = (start: string, totals: (number | null)[]): GrowthPoint[] => {
  const base = Date.parse(`${start}T00:00:00Z`);
  return totals.map((views, i) =>
    p(new Date(base + i * 86_400_000).toISOString().slice(0, 10), views),
  );
};

describe('buildViewGains', () => {
  it('returns null with no points', () => {
    expect(buildViewGains([])).toBeNull();
  });

  it('returns null with fewer than two known totals', () => {
    expect(buildViewGains([p('2026-09-01', 100)])).toBeNull();
    expect(buildViewGains([p('2026-09-01', 100), p('2026-09-02', null)])).toBeNull();
  });

  it('splits two whole weeks, ending on the latest day', () => {
    // 15 days: day 0 … day 14, +10 a day in week one, +20 a day in week two.
    const totals = Array.from({ length: 15 }, (_, i) => (i <= 7 ? i * 10 : 70 + (i - 7) * 20));
    const gains = buildViewGains(daily('2026-09-01', totals));

    expect(gains).toEqual({
      from: '2026-09-01',
      to: '2026-09-15',
      days: 14,
      total: 210,
      weeks: [
        { start: '2026-09-01', end: '2026-09-08', days: 7, views: 70 },
        { start: '2026-09-08', end: '2026-09-15', days: 7, views: 140 },
      ],
      segments: [
        {
          start: '2026-09-01',
          end: '2026-09-08',
          days: 7,
          views: 70,
          recorded: true,
          kind: 'week',
        },
        {
          start: '2026-09-08',
          end: '2026-09-15',
          days: 7,
          views: 140,
          recorded: true,
          kind: 'week',
        },
      ],
      addsUp: true,
    });
  });

  it('gives one short week with less than seven days of data', () => {
    const gains = buildViewGains(daily('2026-11-28', [1_000, 1_500, 2_200]));

    expect(gains?.days).toBe(2);
    expect(gains?.total).toBe(1_200);
    expect(gains?.weeks).toEqual([
      { start: '2026-11-28', end: '2026-11-30', days: 2, views: 1_200 },
    ]);
  });

  it('leaves the days before the oldest whole week out of the bars, but not the total', () => {
    // 10 days: one whole week (days 3–10) and three days before it.
    const gains = buildViewGains(daily('2026-09-01', [0, 5, 10, 15, 20, 25, 30, 35, 40, 45]));

    expect(gains?.weeks).toEqual([{ start: '2026-09-03', end: '2026-09-10', days: 7, views: 35 }]);
    expect(gains?.total).toBe(45);
  });

  it('draws the days before the oldest whole week as a bar of their own (#432)', () => {
    const gains = buildViewGains(daily('2026-09-01', [0, 5, 10, 15, 20, 25, 30, 35, 40, 45]));

    expect(gains?.segments).toEqual([
      { start: '2026-09-01', end: '2026-09-03', days: 2, views: 10, recorded: true, kind: 'lead' },
      { start: '2026-09-03', end: '2026-09-10', days: 7, views: 35, recorded: true, kind: 'week' },
    ]);
    expect(gains?.addsUp).toBe(true);
  });

  it('merges the first days into a run without records that follows them', () => {
    // 18 days: the lead is days (0,4], then weeks (4,11] and (11,18]. A reading on day 0,
    // then none until day 8: the lead's end and the first week's start are carried 4 days.
    const gains = buildViewGains([
      p('2026-09-01', 0),
      ...daily(
        '2026-09-09',
        Array.from({ length: 11 }, (_, i) => 500 + i * 10),
      ),
    ]);

    expect(gains?.segments.map(({ kind, start, end, views }) => [kind, start, end, views])).toEqual(
      [
        ['gap', '2026-09-01', '2026-09-12', 530],
        ['week', '2026-09-12', '2026-09-19', 70],
      ],
    );
    expect(gains?.addsUp).toBe(true);
  });

  it('says when a falling total keeps the bars from adding up', () => {
    const gains = buildViewGains(
      daily(
        '2026-09-01',
        [1_000, 1_100, 1_200, 1_300, 1_400, 1_500, 1_600, 1_700, 900, 900, 900, 900, 900, 900, 950],
      ),
    );
    expect(gains?.segments.map((segment) => segment.views)).toEqual([700, 0]);
    expect(gains?.addsUp).toBe(false);
  });

  it('carries the last total over a gap of up to 3 days, and unknown views', () => {
    const gains = buildViewGains([
      p('2026-09-01', 100),
      // 09-02 … 09-04 missing: 09-04 is carried from 09-01, 3 days old.
      p('2026-09-05', 200),
      // 09-06 … 09-07 missing; 09-08 unknown: 09-08 is carried from 09-05, 3 days old.
      p('2026-09-08', null),
      p('2026-09-09', 400),
      p('2026-09-15', 1_000),
    ]);

    expect(gains?.weeks).toEqual([
      { start: '2026-09-01', end: '2026-09-08', days: 7, views: 100 },
      { start: '2026-09-08', end: '2026-09-15', days: 7, views: 800 },
    ]);
  });

  it('marks a week as 記録なし when its start or end is carried more than 3 days (#395)', () => {
    const gains = buildViewGains([
      p('2026-09-01', 100),
      // 09-02 … 09-07 missing; 09-08 unknown: 09-08 is carried from 09-01, 7 days old.
      p('2026-09-08', null),
      p('2026-09-09', 400),
      p('2026-09-15', 1_000),
    ]);

    // Both weeks touch 09-08, so neither gain is known; the total still is.
    expect(gains?.weeks).toEqual([
      { start: '2026-09-01', end: '2026-09-08', days: 7, views: null },
      { start: '2026-09-08', end: '2026-09-15', days: 7, views: null },
    ]);
    expect(gains?.total).toBe(900);
  });

  it('marks the weeks of a 4-week gap and the week after it, keeping the total', () => {
    // Daily readings for 9 weeks, +1,000 a day, except no readings on days 22–49.
    const points = daily(
      '2026-09-01',
      Array.from({ length: 64 }, (_, i) => (i > 21 && i < 50 ? null : i * 1_000)),
    );
    const gains = buildViewGains(points);

    // Weeks end on day 63: (0,7], (7,14], (14,21], (21,28], …, (56,63].
    expect(gains?.weeks.map((week) => week.views)).toEqual([
      7_000,
      7_000,
      7_000,
      null, // day 28 carried from day 21
      null,
      null,
      null, // day 49 carried from day 21
      null, // starts on day 49: carried, so the jump would land here
      7_000,
    ]);
    // The headline still counts everything from the first to the last reading.
    expect(gains?.total).toBe(63_000);
    // The five weeks without a record are one bar, whose gain runs between day 28 and day 56.
    expect(gains?.segments.map(({ kind, days, views }) => [kind, days, views])).toEqual([
      ['week', 7, 7_000],
      ['week', 7, 7_000],
      ['week', 7, 7_000],
      ['gap', 35, 35_000],
      ['week', 7, 7_000],
    ]);
    expect(gains?.segments[3]).toMatchObject({
      start: '2026-09-22',
      end: '2026-10-27',
      recorded: false,
    });
    expect(gains?.addsUp).toBe(true);
  });

  it('keeps a short week whose readings are fresh', () => {
    const gains = buildViewGains([p('2026-11-25', 100), p('2026-11-26', 200)]);
    expect(gains?.weeks).toEqual([{ start: '2026-11-25', end: '2026-11-26', days: 1, views: 100 }]);
  });

  it('ignores unknown views at the edges', () => {
    const gains = buildViewGains([
      p('2026-09-01', null),
      p('2026-09-02', 100),
      p('2026-09-03', 300),
      p('2026-09-04', null),
    ]);

    expect(gains).toMatchObject({ from: '2026-09-02', to: '2026-09-03', days: 1, total: 200 });
  });

  it('never counts a falling total as negative', () => {
    // A video was deleted in week two: the total drops.
    const gains = buildViewGains(
      daily(
        '2026-09-01',
        [1_000, 1_100, 1_200, 1_300, 1_400, 1_500, 1_600, 1_700, 900, 900, 900, 900, 900, 900, 950],
      ),
    );

    expect(gains?.weeks.map((week) => week.views)).toEqual([700, 0]);
    expect(gains?.total).toBe(0);
  });

  it('keeps a big outlier week as it is', () => {
    const totals = [0];
    for (let week = 0; week < 4; week++) {
      const perDay = week === 2 ? 1_000_000 : 1_000;
      for (let day = 0; day < 7; day++) totals.push(totals[totals.length - 1] + perDay);
    }
    const gains = buildViewGains(daily('2026-09-01', totals));

    expect(gains?.weeks.map((week) => week.views)).toEqual([7_000, 7_000, 7_000_000, 7_000]);
  });

  it('does not depend on the order of the points', () => {
    const points = daily('2026-09-01', [0, 10, 20, 30, 40, 50, 60, 70]);
    expect(buildViewGains([...points].reverse())).toEqual(buildViewGains(points));
  });

  it('gives 12 whole weeks for a 90-day series', () => {
    const totals = Array.from({ length: 91 }, (_, i) => i * 100);
    const gains = buildViewGains(daily('2026-09-03', totals));

    expect(gains?.from).toBe('2026-09-03');
    expect(gains?.to).toBe('2026-12-02');
    expect(gains?.days).toBe(90);
    expect(gains?.weeks).toHaveLength(12);
    expect(gains?.weeks.at(-1)).toEqual({
      start: '2026-11-25',
      end: '2026-12-02',
      days: 7,
      views: 700,
    });
  });
});

describe('axisTicks', () => {
  it('places each month where it starts, leaving out the ones near the ends', () => {
    // 2026-09-05 → 2026-12-04, 90 days: Oct starts on day 26, Nov 57, Dec 87 (too close).
    expect(axisTicks({ from: '2026-09-05', to: '2026-12-04', days: 90 })).toEqual([
      { month: '2026-10', left: 26 / 90 },
      { month: '2026-11', left: 57 / 90 },
    ]);
  });

  it('is empty within one month or with no days', () => {
    expect(axisTicks({ from: '2026-11-03', to: '2026-11-20', days: 17 })).toEqual([]);
    expect(axisTicks({ from: '2026-11-03', to: '2026-11-03', days: 0 })).toEqual([]);
  });
});

describe('firstReadingDay', () => {
  it('is the earliest day with a known total, whatever the order', () => {
    expect(firstReadingDay([p('2026-12-05', 10), p('2026-12-04', null), p('2026-12-04', 8)])).toBe(
      '2026-12-04',
    );
  });

  it('is the one day of a talent read once: why there are no gains yet (#427)', () => {
    const points = [p('2026-12-04', 3_000_000)];
    expect(buildViewGains(points)).toBeNull();
    expect(firstReadingDay(points)).toBe('2026-12-04');
  });

  it('is null with no known total', () => {
    expect(firstReadingDay([])).toBeNull();
    expect(firstReadingDay([p('2026-12-04', null)])).toBeNull();
  });
});

describe('readingInstant (#427)', () => {
  it('is the reading itself when it falls on that UTC day', () => {
    expect(readingInstant('2026-12-04', '2026-12-04T16:00:00Z')).toBe('2026-12-04T16:00:00.000Z');
  });

  it('is the start of the UTC day otherwise', () => {
    expect(readingInstant('2026-12-02', '2026-12-04T16:00:00Z')).toBe('2026-12-02T00:00:00.000Z');
    expect(readingInstant('2026-12-02', null)).toBe('2026-12-02T00:00:00.000Z');
    expect(readingInstant('2026-12-02', 'not a time')).toBe('2026-12-02T00:00:00.000Z');
  });
});
