import { describe, expect, it } from 'vitest';

import type { Stream, Talent } from '../types';
import { buildPairData } from './pair-summary';
import {
  canonicalPair,
  firstSessionRow,
  isSmallPair,
  mainVideo,
  mirrorPairSummary,
  mostWatchedRow,
  PAIR_PAGE_SIZE,
  type PairSort,
  type PairStreamFact,
  type PairVideo,
  pairHostOf,
  pairPageCount,
  parsePairSearchParams,
  selectPairPage,
  sessionRow,
  type TalentPair,
} from './talent-pair';
import { buildTalentProfile } from './talent-profile';
import { canonicalTalentPairPath, talentPairHref, talentPairPath } from './talent-url';

/** Only the numbers. */
const summaryOf = (facts: readonly PairStreamFact[], pair: TalentPair) =>
  buildPairData(facts, pair).summary;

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
        // Both are participants, whoever hosted it: what the database read keeps.
        const listed = streams.filter(
          (s) => s.participantIds.includes(subject.id) && s.participantIds.includes(partner.id),
        );
        expect(shown, `${subject.id} with ${partner.id}`).toBe(expected[key] ?? 0);
        expect(
          summaryOf(listed, canonicalPair(subject.id, partner.id)).total,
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
    const summary = summaryOf(facts, pair);
    expect(summary.total).toBe(4);
    expect(summary.videos).toBe(4);
    expect(summary.byHost).toEqual({ first: 1, second: 2, others: 1 });
  });

  it('counts every year in Japan from the first to the last, with the empty ones', () => {
    expect(summaryOf(facts, pair).years).toEqual([
      { year: 2019, count: 1 },
      { year: 2020, count: 0 },
      { year: 2021, count: 1 },
      { year: 2022, count: 2 },
    ]);
  });

  it('dates the oldest and the newest', () => {
    const summary = summaryOf(facts, pair);
    expect(summary.firstAt).toBe('2019-03-10T12:00:00Z');
    expect(summary.lastAt).toBe('2022-02-01T12:00:00Z');
  });

  it('is all zeros and no years without streams', () => {
    expect(summaryOf([], pair)).toEqual({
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
    const summary = summaryOf(event, pair);
    expect(summary.total).toBe(1);
    expect(summary.videos).toBe(3);
    expect(summary.byHost).toEqual({ first: 1, second: 1, others: 1 });
    expect(summary.years).toEqual([{ year: 2026, count: 1 }]);
  });

  it('counts Shorts apart: in the videos, not in the sessions or the years', () => {
    const summary = summaryOf(
      [
        fact('live', 'miko', '2024-01-01T12:00:00Z'),
        fact('short', 'miko', '2025-01-01T12:00:00Z', { durationMin: 1 }),
      ],
      pair,
    );
    expect(summary).toMatchObject({ total: 1, videos: 2, shorts: 1 });
    expect(summary.years).toEqual([{ year: 2024, count: 1 }]);
    // The period is the sessions' too (#448).
    expect(summary.lastAt).toBe('2024-01-01T12:00:00Z');
  });

  it('has no sessions when every video is a Short', () => {
    const summary = summaryOf(
      [fact('short', 'miko', '2025-01-01T12:00:00Z', { tags: ['shorts'] })],
      pair,
    );
    expect(summary).toMatchObject({ total: 0, videos: 1, shorts: 1, years: [] });
  });

  it('counts an undated video as a session, in no year', () => {
    const summary = summaryOf([fact('x', 'miko', '')], pair);
    expect(summary).toMatchObject({ total: 1, videos: 1, years: [], firstAt: null });
  });
});

describe('the list', () => {
  it('knows whose channel a stream was on', () => {
    expect(pairHostOf('miko', pair)).toBe('first');
    expect(pairHostOf('suisei', pair)).toBe('second');
    expect(pairHostOf('fubuki', pair)).toBe('others');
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
    expect(summaryOf(facts, swapped)).toEqual(mirrorPairSummary(summaryOf(facts, pair)));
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

  it('reads the sort as oldest or views, anything else newest first', () => {
    expect(parsePairSearchParams({ sort: 'oldest' }, pair).sort).toBe('oldest');
    expect(parsePairSearchParams({ sort: 'views' }, pair).sort).toBe('views');
    for (const sort of ['newest', 'x', undefined]) {
      expect(parsePairSearchParams({ sort }, pair).sort).toBe('newest');
    }
  });

  it('reads every Short only from shorts=all', () => {
    expect(parsePairSearchParams({ shorts: 'all' }, pair).allShorts).toBe(true);
    expect(parsePairSearchParams({ shorts: '1' }, pair).allShorts).toBe(false);
    expect(parsePairSearchParams({}, pair).allShorts).toBe(false);
  });

  it('leaves the default sort out of the URL', () => {
    expect(talentPairHref('ja', pair, { sort: 'newest' })).toBe('/ja/talents/miko/with/suisei');
    expect(talentPairHref('ja', pair, { host: 'first', sort: 'oldest' })).toBe(
      '/ja/talents/miko/with/suisei?host=miko&sort=oldest',
    );
  });

  it('reads back what it writes', () => {
    for (const host of [null, 'first', 'second', 'others'] as const) {
      for (const sort of ['newest', 'oldest', 'views'] as const) {
        for (const allShorts of [false, true]) {
          const href = talentPairHref('ja', pair, { host, sort, page: 4, allShorts });
          const params = Object.fromEntries(new URL(href, 'http://x').searchParams);
          expect(parsePairSearchParams(params, pair)).toEqual({ host, sort, page: 4, allShorts });
        }
      }
    }
  });
});

describe('the sessions (#430)', () => {
  const video = (
    id: string,
    hostId: string,
    startedAt: string,
    views: number | null = null,
  ): PairVideo => ({ id, hostId, startedAt, title: id, durationMin: 60, views });

  // Pair: miko first, suisei second.
  const both = [
    video('both-f', 'fubuki', '2024-01-01T11:55:00Z', 50),
    video('both-s', 'suisei', '2024-01-01T12:00:00Z', 900),
    video('both-m', 'miko', '2024-01-01T12:01:00Z', 100),
  ];
  const suiseiOnly = [video('s-only', 'suisei', '2025-01-01T12:00:00Z', 300)];
  const others = [video('o-only', 'fubuki', '2023-01-01T12:00:00Z')];
  const sessions = [others, both, suiseiOnly];

  it("shows the pair's videos in code-unit order, whichever way round, then the earliest", () => {
    expect(mainVideo(both, pair).id).toBe('both-m');
    // The URL's order doesn't change it: miko comes before suisei either way (#448).
    expect(mainVideo(both, { first: 'suisei', second: 'miko' }).id).toBe('both-m');
    expect(mainVideo(both, { first: 'pekora', second: 'suisei' }).id).toBe('both-s');
    expect(mainVideo(both, { first: 'pekora', second: 'korone' }).id).toBe('both-f');
    // Under a filter, that channel's.
    expect(mainVideo(both, pair, 'others').id).toBe('both-f');
    expect(sessionRow(both, pair).others.map((v) => v.id)).toEqual(['both-f', 'both-s']);
  });

  it('puts a session with both channels under both filters', () => {
    const page = (host: 'first' | 'second' | 'others' | null) =>
      selectPairPage(sessions, pair, { host, sort: 'newest', page: 1 });
    expect(page(null).filteredCount).toBe(3);
    expect(page('first').rows.map((r) => r.video.id)).toEqual(['both-m']);
    expect(page('second').rows.map((r) => r.video.id)).toEqual(['s-only', 'both-s']);
    expect(page('others').rows.map((r) => r.video.id)).toEqual(['both-f', 'o-only']);
    // The filters add up to more than every session.
    const summary = buildPairData(
      sessions.flat().map((v) => ({ ...v, tags: [] })),
      pair,
    ).summary;
    expect(summary.byHost).toEqual({ first: 1, second: 2, others: 2 });
    expect(summary.total).toBe(3);
  });

  it("sorts newest, oldest, or by the row's own video's views with unknown last", () => {
    const order = (sort: PairSort) =>
      selectPairPage(sessions, pair, { host: null, sort, page: 1 }).rows.map((r) => r.video.id);
    expect(order('newest')).toEqual(['s-only', 'both-m', 'o-only']);
    expect(order('oldest')).toEqual(['o-only', 'both-m', 's-only']);
    // both-s has 900 views, but the row shows Miko's video, 100.
    expect(order('views')).toEqual(['s-only', 'both-m', 'o-only']);
  });

  it('gives the same rows in the same order for both orders of the pair (#448)', () => {
    const swapped = { first: pair.second, second: pair.first };
    for (const sort of ['newest', 'oldest', 'views'] as const) {
      const rows = (p: TalentPair) =>
        selectPairPage(sessions, p, { host: null, sort, page: 1 }).rows.map((r) => [
          r.video.id,
          r.others.map((v) => v.id),
        ]);
      expect(rows(swapped), sort).toEqual(rows(pair));
    }
    expect(mostWatchedRow(sessions, swapped)).toEqual(mostWatchedRow(sessions, pair));
  });

  it('pages by 30 sessions and clamps the page', () => {
    const many = Array.from({ length: 65 }, (_, i) => [
      video(`v${i}`, 'miko', new Date(Date.UTC(2024, 0, 1 + i)).toISOString()),
    ]);
    const last = selectPairPage(many, pair, { host: null, sort: 'oldest', page: 9 });
    expect(last).toMatchObject({ filteredCount: 65, page: 3, totalPages: 3 });
    expect(last.rows.map((r) => r.video.id)).toEqual(['v60', 'v61', 'v62', 'v63', 'v64']);
  });

  describe('a session across New Year (#448)', () => {
    // Suisei starts at 23:55 on 31 December in Japan; Miko's view of the same stream
    // starts at 00:05 on 1 January. A short video of both at 23:58 is another session.
    const crossing = [
      video('nye-suisei', 'suisei', '2025-12-31T14:55:00Z', 10),
      video('nye-miko', 'miko', '2025-12-31T15:05:00Z', 20),
    ];
    const between = [video('between', 'miko', '2025-12-31T14:58:00Z', 30)];
    const later = [video('later', 'suisei', '2026-02-01T12:00:00Z', 40)];
    const year = [crossing, between, later];

    it("dates the row by the session's start, but links Miko's video", () => {
      const row = sessionRow(crossing, pair);
      expect(row.video.id).toBe('nye-miko');
      expect(row.startedAt).toBe('2025-12-31T14:55:00Z');
    });

    it('sorts it by when it started, so 「古い順」 begins with the first collab', () => {
      const oldest = selectPairPage(year, pair, { host: null, sort: 'oldest', page: 1 });
      expect(oldest.rows.map((r) => r.video.id)).toEqual(['nye-miko', 'between', 'later']);
      expect(firstSessionRow(year, pair)).toEqual(oldest.rows[0]);
      const newest = selectPairPage(year, pair, { host: null, sort: 'newest', page: 1 });
      expect(newest.rows.map((r) => r.video.id)).toEqual(['later', 'between', 'nye-miko']);
    });

    it('counts it in the year it started, with the period from there', () => {
      const summary = summaryOf(
        [
          { ...video('nye-suisei', 'suisei', '2025-12-31T14:55:00Z'), tags: [] },
          { ...video('nye-miko', 'miko', '2025-12-31T15:05:00Z'), tags: [] },
        ],
        pair,
      );
      expect(summary.total).toBe(1);
      expect(summary.years).toEqual([{ year: 2025, count: 1 }]);
      expect(summary.firstAt).toBe('2025-12-31T14:55:00Z');
    });
  });

  it('finds the first session and the most watched video', () => {
    expect(firstSessionRow(sessions, pair)?.video.id).toBe('o-only');
    expect(firstSessionRow([], pair)).toBeNull();
    // The row's own video, as the list shows it: both-s has 900 views, but the row
    // is Miko's video, so the most watched is Suisei's other session (#448).
    expect(mostWatchedRow(sessions, pair)?.video.id).toBe('s-only');
    expect(mostWatchedRow([others], pair)).toBeNull();
  });

  it('picks the most watched as the first row of the views order, ties too (#448)', () => {
    const tied = [
      [video('old', 'miko', '2023-01-01T12:00:00Z', 500)],
      [video('new', 'suisei', '2024-01-01T12:00:00Z', 500)],
      [
        video('fubuki-big', 'fubuki', '2022-01-01T12:00:00Z', 9_000),
        video('m', 'miko', '2022-01-01T12:01:00Z', 10),
      ],
    ];
    const first = selectPairPage(tied, pair, { host: null, sort: 'views', page: 1 }).rows[0];
    expect(mostWatchedRow(tied, pair)).toEqual(first);
    expect(first.video.id).toBe('new');
  });

  it('takes the period from the sessions, not the Shorts (#448)', () => {
    const summary = buildPairData(
      [
        { ...video('short-before', 'miko', '2020-01-01T12:00:00Z'), durationMin: 1, tags: [] },
        { ...video('live', 'miko', '2024-01-01T12:00:00Z'), tags: [] },
        { ...video('short-after', 'miko', '2025-06-01T12:00:00Z'), durationMin: 1, tags: [] },
      ],
      pair,
    ).summary;
    expect(summary).toMatchObject({
      firstAt: '2024-01-01T12:00:00Z',
      lastAt: '2024-01-01T12:00:00Z',
      years: [{ year: 2024, count: 1 }],
    });
  });

  it('keeps the Shorts apart, newest first', () => {
    const data = buildPairData(
      [
        { ...video('live', 'miko', '2024-01-01T12:00:00Z'), tags: [] },
        { ...video('old-short', 'miko', '2024-02-01T12:00:00Z'), durationMin: 1, tags: [] },
        { ...video('new-short', 'suisei', '2024-03-01T12:00:00Z'), durationMin: 1, tags: [] },
      ],
      pair,
    );
    expect(data.sessions.map((s) => s.map((v) => v.id))).toEqual([['live']]);
    expect(data.shorts.map((v) => v.id)).toEqual(['new-short', 'old-short']);
  });

  it('is small with three sessions or fewer', () => {
    expect(isSmallPair({ total: 3 })).toBe(true);
    expect(isSmallPair({ total: 4 })).toBe(false);
  });
});
