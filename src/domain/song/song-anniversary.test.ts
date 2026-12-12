import { describe, expect, it } from 'vitest';

import {
  type AnniversaryBadge,
  anniversaryBadgeOf,
  anniversaryBadges,
  VIEW_MILESTONE_THRESHOLDS,
  viewMilestoneBadgeOf,
} from './song-anniversary';

describe('anniversaryBadgeOf', () => {
  // 18:00 on 15 June 2021 in Japan.
  const started = '2021-06-15T09:00:00.000Z';

  it('lights on the exact day, in Japan, the video turns N years old', () => {
    expect(anniversaryBadgeOf(started, new Date('2024-06-15T00:00:00.000Z'))).toEqual({
      kind: 'anniversary',
      years: 3,
    });
  });

  it('stays dark the day before and the day after, in Japan', () => {
    // 23:59:59 on 14 June and 00:00 on 16 June in Japan.
    expect(anniversaryBadgeOf(started, new Date('2024-06-14T14:59:59.000Z'))).toBeNull();
    expect(anniversaryBadgeOf(started, new Date('2024-06-15T15:00:00.000Z'))).toBeNull();
  });

  it('lights all day long in Japan, from midnight to midnight', () => {
    // 00:00 and 23:59 on 15 June in Japan, though still 14 June in UTC at first.
    for (const now of ['2024-06-14T15:00:00.000Z', '2024-06-15T14:59:00.000Z']) {
      expect(anniversaryBadgeOf(started, new Date(now))).toEqual({
        kind: 'anniversary',
        years: 3,
      });
    }
  });

  it('counts a video posted just after midnight in Japan on its Japan day (#309)', () => {
    // 00:30 on 1 January 2021 in Japan; still New Year's Eve 2020 in UTC.
    const newYear = '2020-12-31T15:30:00.000Z';
    expect(anniversaryBadgeOf(newYear, new Date('2024-01-01T03:00:00.000Z'))).toEqual({
      kind: 'anniversary',
      years: 3,
    });
    expect(anniversaryBadgeOf(newYear, new Date('2023-12-31T12:00:00.000Z'))).toBeNull();
  });

  it('never lights before the first anniversary (same year, or under a year)', () => {
    // Upload day itself — 0 years.
    expect(anniversaryBadgeOf(started, new Date('2021-06-15T12:00:00.000Z'))).toBeNull();
  });

  it('celebrates a Feb-29 upload only on leap years (deterministic, not shifted)', () => {
    const leapUpload = '2020-02-29T00:00:00.000Z';
    // 2024 is a leap year → Feb-29 exists → lights.
    expect(anniversaryBadgeOf(leapUpload, new Date('2024-02-29T00:00:00.000Z'))).toEqual({
      kind: 'anniversary',
      years: 4,
    });
    // 2023 non-leap → no Feb-29; Feb-28/Mar-1 do not stand in.
    expect(anniversaryBadgeOf(leapUpload, new Date('2023-02-28T00:00:00.000Z'))).toBeNull();
    expect(anniversaryBadgeOf(leapUpload, new Date('2023-03-01T00:00:00.000Z'))).toBeNull();
  });

  it('returns null for an unparseable date', () => {
    expect(anniversaryBadgeOf('not-a-date', new Date('2024-06-15T00:00:00.000Z'))).toBeNull();
  });
});

describe('viewMilestoneBadgeOf', () => {
  it('returns the highest reached threshold', () => {
    expect(viewMilestoneBadgeOf(1_400_000)).toEqual({
      kind: 'view_milestone',
      threshold: 1_000_000,
    });
    expect(viewMilestoneBadgeOf(120_000_000)).toEqual({
      kind: 'view_milestone',
      threshold: 100_000_000,
    });
  });

  it('lights exactly at a threshold (boundary), not just above it', () => {
    expect(viewMilestoneBadgeOf(1_000_000)).toEqual({
      kind: 'view_milestone',
      threshold: 1_000_000,
    });
    expect(viewMilestoneBadgeOf(999_999)).toEqual({ kind: 'view_milestone', threshold: 500_000 });
  });

  it('returns null below the smallest threshold', () => {
    expect(viewMilestoneBadgeOf(99_999)).toBeNull();
    expect(viewMilestoneBadgeOf(0)).toBeNull();
  });

  it('returns null for a hidden (null) view count — never treated as zero', () => {
    expect(viewMilestoneBadgeOf(null)).toBeNull();
  });

  it('keeps the threshold list ascending (the highestReached loop relies on it)', () => {
    const sorted = [...VIEW_MILESTONE_THRESHOLDS].sort((x, y) => x - y);
    expect([...VIEW_MILESTONE_THRESHOLDS]).toEqual(sorted);
  });
});

describe('anniversaryBadges', () => {
  const now = new Date('2024-06-15T00:00:00.000Z');

  it('returns both badges, anniversary first, when both apply', () => {
    const badges = anniversaryBadges(
      { startedAt: '2021-06-15T09:00:00.000Z', viewCount: 2_000_000 },
      now,
    );
    expect(badges).toEqual<AnniversaryBadge[]>([
      { kind: 'anniversary', years: 3 },
      { kind: 'view_milestone', threshold: 1_000_000 },
    ]);
  });

  it('returns just the milestone when it is not the anniversary', () => {
    expect(
      anniversaryBadges({ startedAt: '2021-01-02T00:00:00.000Z', viewCount: 600_000 }, now),
    ).toEqual([{ kind: 'view_milestone', threshold: 500_000 }]);
  });

  it('returns just the anniversary when views are hidden', () => {
    expect(
      anniversaryBadges({ startedAt: '2021-06-15T00:00:00.000Z', viewCount: null }, now),
    ).toEqual([{ kind: 'anniversary', years: 3 }]);
  });

  it('returns an empty array when there is nothing to celebrate', () => {
    expect(
      anniversaryBadges({ startedAt: '2024-01-02T00:00:00.000Z', viewCount: 50_000 }, now),
    ).toEqual([]);
  });
});
