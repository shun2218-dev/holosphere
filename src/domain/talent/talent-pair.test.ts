import { describe, expect, it } from 'vitest';

import type { Stream, Talent } from '../types';
import { buildPairSummary } from './pair-summary';
import {
  canonicalPair,
  mirrorPairHost,
  mirrorPairSummary,
  PAIR_PAGE_SIZE,
  type PairStreamFact,
  pairHostOf,
  pairPageCount,
  parsePairSearchParams,
  sharesStream,
} from './talent-pair';
import { buildTalentProfile } from './talent-profile';
import { canonicalTalentPairPath, talentPairHref, talentPairPath } from './talent-url';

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

  it('keeps the order it is given in the path, the first one being whose page you came from', () => {
    expect(talentPairPath('ja', 'suisei', 'miko')).toBe('/ja/talents/suisei/with/miko');
    expect(talentPairPath('ja', 'miko', 'suisei')).toBe('/ja/talents/miko/with/suisei');
    expect(talentPairPath('en', 'a b', 'c/d')).toBe('/en/talents/a%20b/with/c%2Fd');
  });

  it('names one canonical path whichever way round', () => {
    expect(canonicalTalentPairPath('ja', 'suisei', 'miko')).toBe('/ja/talents/miko/with/suisei');
    expect(canonicalTalentPairPath('ja', 'miko', 'suisei')).toBe('/ja/talents/miko/with/suisei');
  });
});

describe('the counting rule', () => {
  it('counts a stream when both are participants, whoever hosted it', () => {
    expect(sharesStream(['miko', 'suisei'], 'miko', 'suisei')).toBe(true);
    expect(sharesStream(['fubuki', 'miko', 'suisei'], 'suisei', 'miko')).toBe(true);
    expect(sharesStream(['miko'], 'miko', 'suisei')).toBe(false);
    expect(sharesStream(['miko'], 'miko', 'miko')).toBe(false);
  });

  // The talent page's count and this page's are one number (#426: sessions).
  it("gives the talent page's collaborator count for every partner", () => {
    const talents = ['a', 'b', 'c', 'd'].map(talent);
    const streams = [
      // One event from three channels: one session for each pair in it.
      stream('s1', 'a', ['a', 'b'], '2024-01-01T12:00:00Z'),
      stream('s2', 'b', ['a', 'b', 'c'], '2024-01-01T12:05:00Z'),
      stream('s3', 'c', ['a', 'b', 'c'], '2024-01-01T12:10:00Z'), // someone else's channel
      stream('s4', 'c', ['c', 'b'], '2024-02-01T12:00:00Z'), // a isn't in it
      // a hosted, but isn't among the participants: the profile doesn't count it.
      stream('s5', 'a', ['b'], '2024-03-01T12:00:00Z'),
      stream('s6', 'd', ['a', 'd'], '2024-04-01T12:00:00Z'),
      stream('s7', 'a', ['a'], '2024-05-01T12:00:00Z'),
      // A Short together: in the videos, not in the count.
      { ...stream('s8', 'd', ['a', 'd'], '2024-06-01T12:00:00Z'), durationMin: 1 },
      // The same two the next day, on a's channel: another session.
      stream('s9', 'a', ['a', 'b'], '2024-01-02T12:00:00Z'),
    ];
    const expected: Record<string, number> = { 'a:b': 2, 'a:c': 1, 'b:c': 2, 'a:d': 1 };
    for (const subject of talents) {
      const profile = buildTalentProfile(subject, talents, streams, { collaboratorsLimit: 99 });
      for (const partner of talents) {
        if (partner.id === subject.id) continue;
        const key = [subject.id, partner.id].sort().join(':');
        const shown = profile.collaborators.find((c) => c.talentId === partner.id)?.sessions ?? 0;
        const listed = streams.filter((s) =>
          sharesStream(s.participantIds, subject.id, partner.id),
        );
        expect(shown, `${subject.id} with ${partner.id}`).toBe(expected[key] ?? 0);
        expect(
          buildPairSummary(listed, canonicalPair(subject.id, partner.id)).total,
          `${subject.id} with ${partner.id}`,
        ).toBe(shown);
      }
    }
  });
});

describe('buildPairSummary', () => {
  const fact = (
    id: string,
    hostId: string,
    startedAt: string,
    extra: Partial<PairStreamFact> = {},
  ): PairStreamFact => ({ id, hostId, startedAt, durationMin: 60, tags: [], title: '', ...extra });

  const facts: PairStreamFact[] = [
    fact('v1', 'miko', '2019-03-10T12:00:00Z'),
    fact('v2', 'suisei', '2021-06-01T12:00:00Z'),
    fact('v3', 'fubuki', '2021-12-31T15:30:00Z'), // 2022 in Japan
    fact('v4', 'suisei', '2022-02-01T12:00:00Z'),
  ];

  it('counts the videos by whose channel, adding up to the videos', () => {
    const summary = buildPairSummary(facts, pair);
    expect(summary.total).toBe(4);
    expect(summary.videos).toBe(4);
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
      videos: 0,
      shorts: 0,
      byHost: { first: 0, second: 0, others: 0 },
      years: [],
      firstAt: null,
      lastAt: null,
    });
  });

  // #426: 2026-10-01 【#マイクラ肝試し2026】, three channels, one session.
  it('counts one event from several channels once, and the videos as they are', () => {
    const event = [
      fact('f', 'fubuki', '2026-10-01T11:59:00Z', {
        durationMin: 204,
        title: '【＃マイクラ肝試し2026】今年のふぶみこめっとさんは大冒険',
      }),
      fact('m', 'miko', '2026-10-01T12:59:00Z', {
        durationMin: 146,
        title: '【#マイクラ肝試し2026】今年も３人で肝試しにいくにぇ',
      }),
      fact('s', 'suisei', '2026-10-01T12:59:00Z', {
        durationMin: 145,
        title: '【#マイクラ肝試し2026】みんなで怯えにいく',
      }),
    ];
    const summary = buildPairSummary(event, pair);
    expect(summary.total).toBe(1);
    expect(summary.videos).toBe(3);
    expect(summary.byHost).toEqual({ first: 1, second: 1, others: 1 });
    expect(summary.years).toEqual([{ year: 2026, count: 1 }]);
  });

  it('counts Shorts apart: in the videos, not in the sessions or the years', () => {
    const summary = buildPairSummary(
      [
        fact('live', 'miko', '2024-01-01T12:00:00Z'),
        fact('short', 'miko', '2025-01-01T12:00:00Z', { durationMin: 1 }),
      ],
      pair,
    );
    expect(summary).toMatchObject({ total: 1, videos: 2, shorts: 1 });
    expect(summary.years).toEqual([{ year: 2024, count: 1 }]);
    expect(summary.lastAt).toBe('2025-01-01T12:00:00Z');
  });

  it('has no sessions when every video is a Short', () => {
    const summary = buildPairSummary(
      [fact('short', 'miko', '2025-01-01T12:00:00Z', { tags: ['shorts'] })],
      pair,
    );
    expect(summary).toMatchObject({ total: 0, videos: 1, shorts: 1, years: [] });
  });

  it('counts an undated video as a session, in no year', () => {
    const summary = buildPairSummary([fact('x', 'miko', '')], pair);
    expect(summary).toMatchObject({ total: 1, videos: 1, years: [], firstAt: null });
  });
});

describe('the list', () => {
  it('knows whose channel a stream was on, and the other way round', () => {
    expect(pairHostOf('miko', pair)).toBe('first');
    expect(pairHostOf('suisei', pair)).toBe('second');
    expect(pairHostOf('fubuki', pair)).toBe('others');
    expect(mirrorPairHost('first')).toBe('second');
    expect(mirrorPairHost('second')).toBe('first');
    expect(mirrorPairHost('others')).toBe('others');
  });

  it('gives the same numbers the other way round, with first and second swapped', () => {
    const facts: PairStreamFact[] = [
      {
        id: 'v1',
        hostId: 'miko',
        startedAt: '2024-01-01T00:00:00Z',
        durationMin: 60,
        tags: [],
        title: '',
      },
      {
        id: 'v2',
        hostId: 'suisei',
        startedAt: '2024-01-01T00:05:00Z',
        durationMin: 60,
        tags: [],
        title: '',
      },
      {
        id: 'v3',
        hostId: 'suisei',
        startedAt: '2025-01-01T00:00:00Z',
        durationMin: 1,
        tags: [],
        title: '',
      },
    ];
    const swapped = { first: pair.second, second: pair.first };
    expect(buildPairSummary(facts, swapped)).toEqual(
      mirrorPairSummary(buildPairSummary(facts, pair)),
    );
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

  it('keeps the pair’s order in the links, whichever it is', () => {
    const swapped = { first: 'suisei', second: 'miko' };
    expect(talentPairHref('ja', swapped, { host: 'first' })).toBe(
      '/ja/talents/suisei/with/miko?host=suisei',
    );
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
