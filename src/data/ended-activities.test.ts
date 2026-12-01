import { describe, expect, it } from 'vitest';

import { ENDED_ACTIVITIES, ENDED_ACTIVITIES_REVIEWED_ON } from './ended-activities';
import { TALENTS } from './hololive';

const OFFICIAL_HOSTS = ['cover-corp.com', 'hololivepro.com', 'shop.hololivepro.com'];

/** Also rejects days that don't exist, such as 2025-02-30. */
const isDay = (day: string) => {
  const date = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === day;
};

describe('ENDED_ACTIVITIES', () => {
  it('lists each talent once, and only talents in the roster', () => {
    const ids = ENDED_ACTIVITIES.map((entry) => entry.talentId);
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBe(ids.length);
    const roster = new Set(TALENTS.map((talent) => talent.id));
    expect(ids.filter((id) => !roster.has(id))).toEqual([]);
  });

  it('was reviewed on a real day', () => {
    expect(isDay(ENDED_ACTIVITIES_REVIEWED_ON)).toBe(true);
  });

  it.each(
    ENDED_ACTIVITIES.map((entry) => [entry.talentId, entry] as const),
  )('has an official link, and a day between the debut and the review, for %s', (id, entry) => {
    const { protocol, hostname, pathname } = new URL(entry.source);
    expect(protocol).toBe('https:');
    expect(OFFICIAL_HOSTS).toContain(hostname);
    expect(pathname).toContain('/news/');

    expect(isDay(entry.endedOn)).toBe(true);
    // Not today's date: an announced day must not start to pass on its own.
    expect(entry.endedOn < ENDED_ACTIVITIES_REVIEWED_ON).toBe(true);
    const debut = TALENTS.find((talent) => talent.id === id)?.debutDate;
    expect(debut && debut < entry.endedOn).toBe(true);
  });
});
