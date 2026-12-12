/**
 * A video's date and year are the ones it has in Japan, on every page and on any
 * server (#309). These run under zones other than Japan's, with a video posted
 * just after midnight on New Year's Day in Japan — still New Year's Eve in UTC and
 * further west — so a formatter or a year that follows the server's zone, or UTC,
 * fails here.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { formatMusicDate } from '@/components/VideoCard/VideoCard';
import { bucketKey, bucketStart } from '@/domain/buckets';
import { anniversaryBadgeOf } from '@/domain/song/song-anniversary';
import { buildCategoryTrends } from '@/domain/tag/category-trends';
import { buildDirection } from '@/domain/talent/direction';
import { groupByYear, japanYearOf } from '@/domain/talent/talent-music';
import type { StreamFacts } from '@/domain/types';
import { formatPeriod } from '@/utils/format';

vi.mock('server-only', () => ({}));
vi.mock('@/db/queries', () => ({}));

const { formatters } = await import('@/app/[lang]/talents/[talentId]/music/song-rows');

/** 00:30 on 1 January 2025 in Japan; 15:30 on New Year's Eve in UTC. */
const NEW_YEAR = '2024-12-31T15:30:00.000Z';
/** 23:30 on New Year's Eve in Japan; 14:30 the same day in UTC. */
const NEW_YEARS_EVE = '2024-12-31T14:30:00.000Z';

const stream = (startedAt: string): StreamFacts => ({
  id: startedAt,
  title: 'stream',
  hostId: 'x',
  kind: 'solo',
  participantIds: [],
  startedAt,
  durationMin: 60,
  tags: ['game'],
});

describe.each(['UTC', 'America/Los_Angeles', 'Pacific/Kiritimati'])('in %s', (zone) => {
  const original = process.env.TZ;
  beforeAll(() => {
    process.env.TZ = zone;
  });
  afterAll(() => {
    process.env.TZ = original;
  });

  it('really runs outside Japan', () => {
    // Kiritimati (UTC+14) is already in 2025 at both times, the others in 2024.
    const local = new Date(NEW_YEARS_EVE).getFullYear();
    expect(local).toBe(zone === 'Pacific/Kiritimati' ? 2025 : 2024);
  });

  it('dates a card by its day in Japan', () => {
    expect(formatMusicDate(NEW_YEAR, 'en')).toBe('Jan 1, 2025');
    expect(formatMusicDate(NEW_YEARS_EVE, 'en')).toBe('Dec 31, 2024');
    expect(formatMusicDate(NEW_YEAR, 'ja')).toBe('2025年1月1日');
  });

  it("groups a talent's songs by the Japan year and heads the group with it", () => {
    expect(japanYearOf(NEW_YEAR)).toBe(2025);
    expect(japanYearOf(NEW_YEARS_EVE)).toBe(2024);
    const groups = groupByYear([{ startedAt: NEW_YEAR }, { startedAt: NEW_YEARS_EVE }]);
    expect(groups.map((group) => group.year)).toEqual([2025, 2024]);

    const format = formatters('ja');
    expect(format.year(2025)).toBe('2025年');
    expect(format.fullDate(NEW_YEAR)).toBe('2025年1月1日');
    expect(format.day(NEW_YEAR)).toBe('1月1日');
  });

  it('buckets the charts by the day, week, month and year in Japan', () => {
    const at = new Date(NEW_YEAR);
    expect(bucketKey(bucketStart(at, 'day'), 'day')).toBe('2025-01-01');
    // 1 January 2025 is a Wednesday: its week starts on Monday 30 December.
    expect(bucketKey(bucketStart(at, 'week'), 'week')).toBe('2024-12-30');
    expect(bucketKey(bucketStart(at, 'month'), 'month')).toBe('2025-01');
    expect(bucketKey(bucketStart(at, 'year'), 'year')).toBe('2025');
    // A Monday 00:30 in Japan is Sunday in UTC, but it starts its own week.
    expect(bucketKey(bucketStart(new Date('2024-12-29T15:30:00.000Z'), 'week'), 'week')).toBe(
      '2024-12-30',
    );

    const trends = buildCategoryTrends([stream(NEW_YEAR), stream(NEW_YEARS_EVE)], 'year');
    expect(trends.buckets.map((bucket) => [bucket.key, bucket.total])).toEqual([
      ['2024', 1],
      ['2025', 1],
    ]);
    expect(formatPeriod(trends.buckets[1].start, 'year', 'en')).toBe('2025');
    const month = buildCategoryTrends([stream(NEW_YEAR)], 'month').buckets[0];
    expect(formatPeriod(month.start, 'month', 'en')).toBe('January 2025');
  });

  it('dates the talent direction by the Japan year', () => {
    const yearly = buildCategoryTrends(
      Array.from({ length: 10 }, () => stream(NEW_YEARS_EVE)),
      'year',
    ).buckets;
    // The video just after midnight belongs to 2025, which has too few to show.
    const direction = buildDirection(yearly, [NEW_YEARS_EVE, NEW_YEAR]);
    expect(direction?.years).toEqual([2024]);
    expect(direction?.latestAt).toBe(NEW_YEARS_EVE);
  });

  it('lights an anniversary on the Japan day the card shows', () => {
    // 00:30 on 1 January 2026 in Japan.
    expect(anniversaryBadgeOf(NEW_YEAR, new Date('2025-12-31T15:30:00.000Z'))).toEqual({
      kind: 'anniversary',
      years: 1,
    });
    expect(anniversaryBadgeOf(NEW_YEAR, new Date('2025-12-31T12:00:00.000Z'))).toBeNull();
  });
});
