import { describe, expect, it } from 'vitest';

import {
  cityOf,
  formatClock,
  hasMinutesAt,
  japanDayEnd,
  japanDayStart,
  offsetMinutes,
  shiftJapanHour,
  VIEWER_ZONE_ATTRIBUTE,
  VIEWER_ZONE_SCRIPT,
  viewerZone,
  zoneLabel,
} from './viewer-time';

// Thursday 3 December 2026, 7 PM in New York: Friday 9 AM in Japan.
const NOW = new Date('2026-12-04T00:00:00Z');
const SUMMER = new Date('2026-07-01T00:00:00Z');

describe('offsetMinutes', () => {
  it('reads the offset from UTC, with daylight saving time', () => {
    expect(offsetMinutes('America/New_York', NOW)).toBe(-300);
    expect(offsetMinutes('America/New_York', SUMMER)).toBe(-240);
    expect(offsetMinutes('Asia/Tokyo', NOW)).toBe(540);
    expect(offsetMinutes('Asia/Kolkata', NOW)).toBe(330);
    expect(offsetMinutes('UTC', NOW)).toBe(0);
  });
});

describe('viewerZone', () => {
  it('describes a zone behind Japan', () => {
    const zone = viewerZone('America/New_York', NOW);
    expect(zone).toEqual({
      timeZone: 'America/New_York',
      city: 'New York',
      abbreviation: 'EST',
      minutesBehindJapan: 840,
    });
    expect(zone && zoneLabel(zone)).toBe('New York (EST)');
  });

  it('is negative for a zone ahead of Japan', () => {
    expect(viewerZone('Pacific/Auckland', NOW)?.minutesBehindJapan).toBe(-240);
  });

  it('is null for Japan, any zone on the same clock, no zone, or an unknown one', () => {
    expect(viewerZone('Asia/Tokyo', NOW)).toBeNull();
    expect(viewerZone('Asia/Seoul', NOW)).toBeNull();
    expect(viewerZone(null, NOW)).toBeNull();
    expect(viewerZone('Not/AZone', NOW)).toBeNull();
  });

  it('writes a zone that is not a place by its abbreviation only', () => {
    const utc = viewerZone('UTC', NOW);
    expect(utc && zoneLabel(utc)).toBe('UTC');
    const etc = viewerZone('Etc/GMT+5', NOW);
    expect(etc && zoneLabel(etc)).toBe('GMT-5');
    expect(etc?.city).toBe('GMT-5');
  });

  it('names an old IANA name by the city today', () => {
    const zone = viewerZone('Asia/Calcutta', NOW);
    expect(zone && zoneLabel(zone)).toBe('Kolkata (GMT+5:30)');
  });
});

describe('cityOf', () => {
  it('takes the last part of the name, with spaces', () => {
    expect(cityOf('America/Argentina/Buenos_Aires')).toBe('Buenos Aires');
    expect(cityOf('Europe/Kiev')).toBe('Kyiv');
  });

  it('is null for a name that is not a place', () => {
    expect(cityOf('UTC')).toBeNull();
    expect(cityOf('Etc/UTC')).toBeNull();
    expect(cityOf('Etc/GMT-14')).toBeNull();
  });
});

describe('hasMinutesAt', () => {
  it('follows the offset at that moment: Lord Howe is +10:30 in winter, +11 in summer', () => {
    expect(hasMinutesAt('Australia/Lord_Howe', new Date('2026-07-01T00:00:00Z'))).toBe(true);
    expect(hasMinutesAt('Australia/Lord_Howe', new Date('2026-12-04T00:00:00Z'))).toBe(false);
    expect(hasMinutesAt('America/New_York', NOW)).toBe(false);
  });
});

describe('VIEWER_ZONE_SCRIPT', () => {
  const run = (offsetMinutesFromUtc: number) => {
    const root = { attrs: new Map<string, string>() };
    const documentStub = {
      documentElement: { setAttribute: (k: string, v: string) => root.attrs.set(k, v) },
    };
    class FakeDate {
      getTimezoneOffset() {
        return -offsetMinutesFromUtc;
      }
    }
    new Function('document', 'Date', VIEWER_ZONE_SCRIPT)(documentStub, FakeDate);
    return root.attrs.get(VIEWER_ZONE_ATTRIBUTE) ?? null;
  };

  it('marks a viewer whose clock differs from Japan’s, and no one else', () => {
    expect(run(-300)).toBe('other');
    expect(run(330)).toBe('other');
    expect(run(540)).toBeNull();
  });
});

describe('japanDayStart / japanDayEnd', () => {
  it('starts a day in Japan at 15:00 UTC the day before', () => {
    expect(japanDayStart('2026-12-04').toISOString()).toBe('2026-12-03T15:00:00.000Z');
    expect(japanDayEnd('2026-12-04').toISOString()).toBe('2026-12-04T15:00:00.000Z');
  });
});

describe('shiftJapanHour', () => {
  it('moves to the day before for a zone behind Japan', () => {
    // Monday 6:00 in Japan is Sunday 4 PM in New York.
    expect(shiftJapanHour(0, 6, 840)).toEqual({ weekday: 6, minutes: 16 * 60, dayShift: -1 });
    // Saturday 22:00 in Japan is Saturday 8 AM.
    expect(shiftJapanHour(5, 22, 840)).toEqual({ weekday: 5, minutes: 8 * 60, dayShift: 0 });
  });

  it('moves to the day after for a zone ahead of Japan', () => {
    // Sunday 22:00 in Japan is Monday 2 AM in Auckland in summer.
    expect(shiftJapanHour(6, 22, -240)).toEqual({ weekday: 0, minutes: 2 * 60, dayShift: 1 });
  });

  it('keeps half hours', () => {
    expect(shiftJapanHour(0, 12, 210)).toEqual({ weekday: 0, minutes: 8 * 60 + 30, dayShift: 0 });
  });

  it('is exact at the edges: midnight stays the same day, and the week wraps', () => {
    // 23:00 Wednesday in Japan, one hour ahead: midnight, which is already Thursday.
    expect(shiftJapanHour(2, 23, -60)).toEqual({ weekday: 3, minutes: 0, dayShift: 1 });
    expect(shiftJapanHour(2, 0, 0)).toEqual({ weekday: 2, minutes: 0, dayShift: 0 });
    // 0:00 Monday, one minute behind: Sunday 23:59.
    expect(shiftJapanHour(0, 0, 1)).toEqual({ weekday: 6, minutes: 23 * 60 + 59, dayShift: -1 });
    // 23:00 Sunday, 30 minutes ahead (Darwin): still Sunday.
    expect(shiftJapanHour(6, 23, -30)).toEqual({ weekday: 6, minutes: 23 * 60 + 30, dayShift: 0 });
    // Baker Island (UTC−12), 21 hours behind: 21:00 in Japan is midnight there.
    expect(shiftJapanHour(4, 21, 21 * 60)).toEqual({ weekday: 4, minutes: 0, dayShift: 0 });
    // Kiritimati (UTC+14), 5 hours ahead.
    expect(shiftJapanHour(6, 19, -300)).toEqual({ weekday: 0, minutes: 0, dayShift: 1 });
  });
});

describe('formatClock', () => {
  it('writes minutes only when there are some', () => {
    expect(formatClock(8 * 60, 'en')).toBe('8 AM');
    expect(formatClock(22 * 60 + 30, 'en')).toBe('10:30 PM');
    expect(formatClock(0, 'en')).toBe('12 AM');
  });
});
