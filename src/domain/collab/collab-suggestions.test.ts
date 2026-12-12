import { describe, expect, it } from 'vitest';

import type { Stream, Talent } from '../types';
import {
  buildCollabActivity,
  type CollabActivity,
  inSuggestionWindow,
  latestStreamStart,
  rankCollabSuggestions,
  SUGGESTION_LIMIT,
  suggestionWindowEnd,
} from './collab-suggestions';

const talent = (id: string): Talent => ({
  id,
  name: id,
  generation: 'gen0',
  debutDate: '2018-01-01',
  birthday: null,
  color: '#111111',
});

const NOW = new Date('2026-12-13T00:00:00Z');
const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (days: number, minutes = 0) =>
  new Date(NOW.getTime() - days * DAY + minutes * 60_000).toISOString();

let serial = 0;
const collab = (people: string[], startedAt: string, extra: Partial<Stream> = {}): Stream => {
  serial += 1;
  return {
    id: `s${serial}`,
    title: `Stream ${serial}`,
    hostId: people[0],
    startedAt,
    durationMin: 90,
    kind: 'collab',
    participantIds: people,
    tags: ['game'],
    ...extra,
  };
};

describe('inSuggestionWindow', () => {
  it('takes the 30 days up to the end, not after it', () => {
    expect(inSuggestionWindow(daysAgo(0), NOW)).toBe(true);
    expect(inSuggestionWindow(daysAgo(29), NOW)).toBe(true);
    expect(inSuggestionWindow(daysAgo(30), NOW)).toBe(false);
    expect(inSuggestionWindow(daysAgo(0, 60), NOW)).toBe(false);
    expect(inSuggestionWindow('not a date', NOW)).toBe(false);
  });
});

describe('suggestionWindowEnd', () => {
  const talents = ['a', 'b', 'c'].map(talent);

  it('ends at the newest stream of any kind (the 「取り込み済み」 date), solo ones too', () => {
    const streams = [
      collab(['a', 'b'], daysAgo(5)),
      { ...collab(['c'], daysAgo(1)), kind: 'solo' as const },
    ];
    expect(suggestionWindowEnd(latestStreamStart(streams), NOW).toISOString()).toBe(daysAgo(1));
  });

  it('ends at now when the newest stream is scheduled, or there is none', () => {
    const streams = [collab(['a', 'b'], daysAgo(5)), collab(['a', 'b'], daysAgo(-1))];
    expect(suggestionWindowEnd(latestStreamStart(streams), NOW)).toEqual(NOW);
    expect(suggestionWindowEnd(latestStreamStart([]), NOW)).toEqual(NOW);
    expect(latestStreamStart([{ startedAt: 'not a date' }])).toBeNull();
  });

  it('when collabs are rare, old ones are not recent: 50 and 75 days ago count only all time', () => {
    const streams = [
      collab(['a', 'b'], daysAgo(50)),
      collab(['a', 'c'], daysAgo(75)),
      // Solo streams keep coming in: the data's frontier is yesterday.
      { ...collab(['c'], daysAgo(1)), kind: 'solo' as const },
    ];
    const end = suggestionWindowEnd(latestStreamStart(streams), NOW);
    expect(buildCollabActivity(talents, streams, end)).toEqual({
      a: { recent: 0, total: 2 },
      b: { recent: 0, total: 1 },
      c: { recent: 0, total: 1 },
    });
    expect(rankCollabSuggestions(buildCollabActivity(talents, streams, end))).toEqual([]);
  });

  it('leaves a scheduled collab out of both counts', () => {
    const streams = [collab(['a', 'b'], daysAgo(3)), collab(['a', 'c'], daysAgo(-2))];
    expect(buildCollabActivity(talents, streams, NOW)).toEqual({
      a: { recent: 1, total: 1 },
      b: { recent: 1, total: 1 },
      c: { recent: 0, total: 0 },
    });
  });
});

describe('buildCollabActivity', () => {
  const talents = ['a', 'b', 'c', 'd'].map(talent);

  it('counts sessions as everywhere else: one event from two channels once, no Shorts', () => {
    const streams = [
      // One event, two channels' videos: one session for both.
      collab(['a', 'b'], daysAgo(2)),
      collab(['b', 'a'], daysAgo(2, 5)),
      // A Short together doesn't count.
      collab(['a', 'c'], daysAgo(3), { durationMin: 1 }),
      // Older than 30 days: all time only.
      collab(['a', 'c'], daysAgo(40)),
      // On their own: not a collab.
      { ...collab(['d'], daysAgo(1)), kind: 'solo' as const },
    ];
    expect(buildCollabActivity(talents, streams, NOW)).toEqual({
      a: { recent: 1, total: 2 },
      b: { recent: 1, total: 1 },
      c: { recent: 0, total: 1 },
      d: { recent: 0, total: 0 },
    });
  });
});

describe('rankCollabSuggestions', () => {
  const activity = (entries: [string, number, number][]): Record<string, CollabActivity> =>
    Object.fromEntries(entries.map(([id, recent, total]) => [id, { recent, total }]));

  it('takes the eight with the most in 30 days, most first', () => {
    const many = activity(
      Array.from(
        { length: 12 },
        (_, index) => [`t${index}`, index + 1, 100] as [string, number, number],
      ),
    );
    const ranked = rankCollabSuggestions(many);
    expect(ranked).toHaveLength(SUGGESTION_LIMIT);
    expect(ranked.map((s) => s.talentId)).toEqual([
      't11',
      't10',
      't9',
      't8',
      't7',
      't6',
      't5',
      't4',
    ]);
  });

  it('breaks a tie by more collabs all time, then by the id', () => {
    const ranked = rankCollabSuggestions(
      activity([
        ['b', 5, 10],
        ['a', 5, 10],
        ['c', 5, 50],
        ['d', 6, 1],
      ]),
    );
    expect(ranked.map((s) => s.talentId)).toEqual(['d', 'c', 'a', 'b']);
  });

  it('leaves out anyone with none in 30 days, however many all time', () => {
    const ranked = rankCollabSuggestions(
      activity([
        ['graduated', 0, 900],
        ['a', 1, 1],
      ]),
    );
    expect(ranked).toEqual([{ talentId: 'a', recent: 1, total: 1 }]);
    expect(rankCollabSuggestions(activity([['graduated', 0, 900]]))).toEqual([]);
  });
});
