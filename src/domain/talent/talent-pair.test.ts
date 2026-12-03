import { describe, expect, it } from 'vitest';

import type { Stream, Talent } from '../types';
import {
  buildPairSummary,
  canonicalPair,
  compareNewestFirst,
  filterPairStreams,
  isCanonicalPair,
  PAIR_PAGE_SIZE,
  type PairStreamFact,
  pairHostOf,
  pairPageCount,
  parsePairSearchParams,
  sharesStream,
} from './talent-pair';
import { buildTalentProfile } from './talent-profile';
import { talentPairHref, talentPairPath } from './talent-url';

const talent = (id: string): Talent => ({
  id,
  name: id.toUpperCase(),
  generation: 'gen0',
  debutDate: '2020-01-01',
  birthday: null,
  color: '#ffffff',
});

const stream = (
  id: string,
  hostId: string,
  participantIds: string[],
  startedAt = '2024-01-01T00:00:00Z',
): Stream => ({
  id,
  title: id,
  hostId,
  startedAt,
  durationMin: 60,
  kind: participantIds.length > 1 ? 'collab' : 'solo',
  participantIds,
  tags: [],
});

const pair = canonicalPair('suisei', 'miko');

describe('the pair order', () => {
  it('puts the ids in code-unit order, whichever way round they come', () => {
    expect(canonicalPair('miko', 'suisei')).toEqual({ first: 'miko', second: 'suisei' });
    expect(canonicalPair('suisei', 'miko')).toEqual({ first: 'miko', second: 'suisei' });
    expect(canonicalPair('hoshimachi-suisei', 'miko').first).toBe('hoshimachi-suisei');
  });

  it('is canonical only in that order, and never with the same id twice', () => {
    expect(isCanonicalPair('miko', 'suisei')).toBe(true);
    expect(isCanonicalPair('suisei', 'miko')).toBe(false);
    expect(isCanonicalPair('miko', 'miko')).toBe(false);
  });

  it('builds the same path whichever way round', () => {
    expect(talentPairPath('ja', 'suisei', 'miko')).toBe('/ja/talents/miko/with/suisei');
    expect(talentPairPath('ja', 'miko', 'suisei')).toBe('/ja/talents/miko/with/suisei');
    expect(talentPairPath('en', 'a b', 'c/d')).toBe('/en/talents/a%20b/with/c%2Fd');
  });
});

describe('the counting rule', () => {
  it('counts a stream when both are participants, whoever hosted it', () => {
    expect(sharesStream(['miko', 'suisei'], 'miko', 'suisei')).toBe(true);
    expect(sharesStream(['fubuki', 'miko', 'suisei'], 'suisei', 'miko')).toBe(true);
    expect(sharesStream(['miko'], 'miko', 'suisei')).toBe(false);
    expect(sharesStream(['miko'], 'miko', 'miko')).toBe(false);
  });

  // The talent page's 「640回」 and the length of this page's list are one number.
  it("gives the talent page's collaborator count for every partner", () => {
    const talents = ['a', 'b', 'c', 'd'].map(talent);
    const streams = [
      stream('s1', 'a', ['a', 'b']),
      stream('s2', 'b', ['a', 'b', 'c']),
      stream('s3', 'c', ['a', 'b', 'c']), // someone else's channel
      stream('s4', 'c', ['c', 'b']), // a isn't in it
      // a hosted, but isn't among the participants: the profile doesn't count it.
      stream('s5', 'a', ['b']),
      stream('s6', 'd', ['a', 'd']),
      stream('s7', 'a', ['a']),
    ];
    for (const subject of talents) {
      const profile = buildTalentProfile(subject, talents, streams, { collaboratorsLimit: 99 });
      for (const partner of talents) {
        if (partner.id === subject.id) continue;
        const shown =
          profile.collaborators.find((c) => c.talentId === partner.id)?.sharedStreams ?? 0;
        const listed = streams.filter((s) =>
          sharesStream(s.participantIds, subject.id, partner.id),
        );
        expect(listed.length, `${subject.id} with ${partner.id}`).toBe(shown);
        expect(
          buildPairSummary(listed, canonicalPair(subject.id, partner.id)).total,
          `${subject.id} with ${partner.id}`,
        ).toBe(shown);
      }
    }
  });
});

describe('buildPairSummary', () => {
  const facts: PairStreamFact[] = [
    { id: 'v1', hostId: 'miko', startedAt: '2019-03-10T12:00:00Z' },
    { id: 'v2', hostId: 'suisei', startedAt: '2021-06-01T12:00:00Z' },
    { id: 'v3', hostId: 'fubuki', startedAt: '2021-12-31T15:30:00Z' }, // 2022 in Japan
    { id: 'v4', hostId: 'suisei', startedAt: '2022-02-01T12:00:00Z' },
  ];

  it('counts them by whose channel, adding up to the total', () => {
    const summary = buildPairSummary(facts, pair);
    expect(summary.total).toBe(4);
    expect(summary.byHost).toEqual({ first: 1, second: 2, others: 1 });
  });

  it('counts every year in Japan from the first to the last, with the empty ones', () => {
    expect(buildPairSummary(facts, pair).years).toEqual([
      { year: 2019, count: 1 },
      { year: 2020, count: 0 },
      { year: 2021, count: 1 },
      { year: 2022, count: 2 },
    ]);
  });

  it('dates the oldest and the newest', () => {
    const summary = buildPairSummary(facts, pair);
    expect(summary.firstAt).toBe('2019-03-10T12:00:00Z');
    expect(summary.lastAt).toBe('2022-02-01T12:00:00Z');
  });

  it('is all zeros and no years without streams', () => {
    expect(buildPairSummary([], pair)).toEqual({
      total: 0,
      byHost: { first: 0, second: 0, others: 0 },
      years: [],
      firstAt: null,
      lastAt: null,
    });
  });
});

describe('the list', () => {
  it('orders newest first, and by id A to Z at the same time', () => {
    const facts: PairStreamFact[] = [
      { id: 'a', hostId: 'x', startedAt: '2024-01-01T00:00:00Z' },
      { id: 'c', hostId: 'x', startedAt: '2025-01-01T00:00:00Z' },
      { id: 'b', hostId: 'x', startedAt: '2024-01-01T00:00:00Z' },
    ];
    expect([...facts].sort(compareNewestFirst).map((f) => f.id)).toEqual(['c', 'a', 'b']);
  });

  it('filters by whose channel', () => {
    const facts: PairStreamFact[] = [
      { id: 'v1', hostId: 'miko', startedAt: '2024-01-01T00:00:00Z' },
      { id: 'v2', hostId: 'suisei', startedAt: '2024-01-01T00:00:00Z' },
      { id: 'v3', hostId: 'fubuki', startedAt: '2024-01-01T00:00:00Z' },
    ];
    expect(filterPairStreams(facts, pair, null)).toHaveLength(3);
    expect(filterPairStreams(facts, pair, 'first').map((f) => f.id)).toEqual(['v1']);
    expect(filterPairStreams(facts, pair, 'second').map((f) => f.id)).toEqual(['v2']);
    expect(filterPairStreams(facts, pair, 'others').map((f) => f.id)).toEqual(['v3']);
    expect(pairHostOf('fubuki', pair)).toBe('others');
  });

  it('has at least one page', () => {
    expect(pairPageCount(0)).toBe(1);
    expect(pairPageCount(PAIR_PAGE_SIZE)).toBe(1);
    expect(pairPageCount(PAIR_PAGE_SIZE + 1)).toBe(2);
  });
});

describe('the URL state', () => {
  it('reads the filter as one of the two ids or others', () => {
    expect(parsePairSearchParams({ host: 'miko' }, pair).host).toBe('first');
    expect(parsePairSearchParams({ host: 'suisei' }, pair).host).toBe('second');
    expect(parsePairSearchParams({ host: 'others' }, pair).host).toBe('others');
    expect(parsePairSearchParams({ host: 'fubuki' }, pair).host).toBeNull();
    expect(parsePairSearchParams({ host: ['others', 'miko'] }, pair).host).toBe('others');
  });

  it('reads the page as a whole number of 1 or more', () => {
    expect(parsePairSearchParams({ page: '3' }, pair).page).toBe(3);
    for (const page of ['0', '-1', '1.5', 'x', undefined]) {
      expect(parsePairSearchParams({ page }, pair).page).toBe(1);
    }
  });

  it('writes page 1 of every stream as the bare path', () => {
    expect(talentPairHref('ja', pair)).toBe('/ja/talents/miko/with/suisei');
    expect(talentPairHref('ja', pair, { page: 1 })).toBe('/ja/talents/miko/with/suisei');
    expect(talentPairHref('ja', pair, { host: 'second', page: 2 })).toBe(
      '/ja/talents/miko/with/suisei?host=suisei&page=2',
    );
    expect(talentPairHref('en', pair, { host: 'others' })).toBe(
      '/en/talents/miko/with/suisei?host=others',
    );
  });

  it('reads back what it writes', () => {
    for (const host of [null, 'first', 'second', 'others'] as const) {
      const href = talentPairHref('ja', pair, { host, page: 4 });
      const params = Object.fromEntries(new URL(href, 'http://x').searchParams);
      expect(parsePairSearchParams(params, pair)).toEqual({ host, page: 4 });
    }
  });
});
