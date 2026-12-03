import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// `queries.ts` is part of the server graph and uses Cache Components APIs.
// Mock the boundaries so the data-mapping logic can be tested in plain Node.
vi.mock('server-only', () => ({}));

const cache = vi.hoisted(() => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
}));
vi.mock('next/cache', () => cache);

const dbMock = vi.hoisted(() => ({
  talentsFindMany: vi.fn(),
  talentsFindFirst: vi.fn(),
  streamsFindMany: vi.fn(),
  streamParticipantsFindMany: vi.fn(),
  videoStatsHistoryFindMany: vi.fn(),
  talentReplayFindFirst: vi.fn(),
  talentGrowthFindFirst: vi.fn(),
  selectFrom: vi.fn(),
  select: vi.fn(),
}));
vi.mock('@/db/client', () => ({
  db: {
    select: (fields: unknown) => {
      dbMock.select(fields);
      return { from: dbMock.selectFrom };
    },
    query: {
      talents: { findMany: dbMock.talentsFindMany, findFirst: dbMock.talentsFindFirst },
      streams: { findMany: dbMock.streamsFindMany },
      streamParticipants: { findMany: dbMock.streamParticipantsFindMany },
      videoStatsHistory: { findMany: dbMock.videoStatsHistoryFindMany },
      talentReplay: { findFirst: dbMock.talentReplayFindFirst },
      talentGrowth: { findFirst: dbMock.talentGrowthFindFirst },
    },
  },
}));

// Runs for real, but records the streams it was given.
vi.mock('@/domain/talent/talent-profile', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/domain/talent/talent-profile')>();
  return { ...actual, buildTalentProfile: vi.fn(actual.buildTalentProfile) };
});

import { buildTalentProfile } from '@/domain/talent/talent-profile';

import {
  getDataset,
  getLatestStreamDate,
  getStreams,
  getTalentGrowth,
  getTalentMomentVideos,
  getTalentPageData,
  getTalentPairStreams,
  getTalentReplay,
  getTalents,
  getTalentTopVideos,
} from './queries';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('getTalents', () => {
  it('maps rows to domain talents and tags the cache as "talents"', async () => {
    dbMock.talentsFindMany.mockResolvedValue([
      {
        id: 'pekora',
        name: 'Usada Pekora',
        generation: 'gen3',
        debutDate: '2019-07-17',
        birthday: '01-12',
        color: '#42A5F5',
      },
    ]);

    const result = await getTalents();

    expect(result).toEqual([
      {
        id: 'pekora',
        name: 'Usada Pekora',
        generation: 'gen3',
        debutDate: '2019-07-17',
        birthday: '01-12',
        color: '#42A5F5',
      },
    ]);
    expect(cache.cacheTag).toHaveBeenCalledWith('talents');
    expect(cache.cacheLife).toHaveBeenCalledWith('hours');
  });
});

describe('getStreams', () => {
  it('flattens participant rows into participantIds and maps to domain streams', async () => {
    dbMock.streamsFindMany.mockResolvedValue([
      {
        id: 's-001',
        title: 'Minecraft',
        hostId: 'pekora',
        startedAt: new Date('2024-03-04T11:00:00Z'),
        durationMin: 180,
        kind: 'collab',
        tags: ['minecraft'],
        participants: [{ talentId: 'pekora' }, { talentId: 'marine' }],
      },
    ]);

    const result = await getStreams();

    expect(result[0].title).toBe('Minecraft');
    expect(result[0].participantIds).toEqual(['marine', 'pekora']);
    expect(result[0].startedAt).toBe('2024-03-04T11:00:00.000Z');
    expect(cache.cacheTag).toHaveBeenCalledWith('streams');
  });
});

describe('getDataset', () => {
  it('composes talents and streams into a FandomDataset', async () => {
    dbMock.talentsFindMany.mockResolvedValue([]);
    dbMock.streamsFindMany.mockResolvedValue([]);

    await expect(getDataset()).resolves.toEqual({ talents: [], streams: [] });
  });
});

describe('getTalentPageData', () => {
  const pekora = {
    id: 'pekora',
    name: 'Usada Pekora',
    nameJp: '兎田ぺこら',
    generation: 'gen3',
    debutDate: '2019-07-17',
    birthday: '01-12',
    color: '#42A5F5',
    youtubeChannelId: null,
  };
  const marine = {
    id: 'marine',
    name: 'Houshou Marine',
    nameJp: '宝鐘マリン',
    generation: 'gen3',
    debutDate: '2019-08-11',
    birthday: null,
    color: '#E53935',
    youtubeChannelId: null,
  };

  // s1: hosted by pekora (collab with marine). s2: hosted by marine, pekora guests.
  const s1 = {
    id: 's1',
    title: 'Minecraft',
    description: null as string | null,
    hostId: 'pekora',
    startedAt: new Date('2024-03-04T11:00:00Z'),
    durationMin: 120,
    kind: 'collab',
    tags: ['minecraft', 'game'],
    rawTags: ['Minecraft'],
    participants: [{ talentId: 'pekora' }, { talentId: 'marine' }],
  };
  const s2 = {
    ...s1,
    id: 's2',
    title: 'Apex',
    hostId: 'marine',
    startedAt: new Date('2024-04-01T11:00:00Z'),
    durationMin: 60,
    tags: ['apex', 'game'],
    participants: [{ talentId: 'marine' }, { talentId: 'pekora' }],
  };
  type Row = typeof s1;

  /**
   * Answers the stream and participant reads from `rows`, following each query's
   * `where`, `columns` and `with`. Returns them in the order given, not the
   * query's: the result must not depend on it. An unknown query throws.
   * This isn't a database: it can't check the SQL itself or its speed.
   */
  function serveStreams(rows: Row[]) {
    dbMock.streamsFindMany.mockImplementation(
      async (query: {
        where: SQL;
        columns: Record<string, boolean>;
        with?: { participants?: unknown };
        limit?: number;
      }) => {
        if (query.limit !== undefined) throw new Error("serveStreams doesn't expect a limit");
        const { where, columns } = query;
        const { sql, params } = new PgDialect().sqlToQuery(where);
        let matches: (row: Row) => boolean;
        if (/^"streams"\."host_id" = \$1$/.test(sql)) matches = (row) => row.hostId === params[0];
        else if (/^"streams"\."id" in \([$\d, ]+\)$/.test(sql))
          matches = (row) => params.includes(row.id);
        else throw new Error(`serveStreams can't answer: ${sql}`);

        const picks = Object.values(columns).some(Boolean);
        return rows
          .filter(matches)
          .map((row) =>
            Object.fromEntries(
              Object.entries(row).filter(([key]) =>
                key === 'participants'
                  ? Boolean(query.with?.participants)
                  : (columns[key] ?? !picks),
              ),
            ),
          );
      },
    );
    dbMock.streamParticipantsFindMany.mockImplementation(async ({ where }: { where: SQL }) => {
      const { sql, params } = new PgDialect().sqlToQuery(where);
      if (!/^"stream_participants"\."talent_id" = \$1$/.test(sql))
        throw new Error(`serveStreams can't answer: ${sql}`);
      return rows
        .filter((row) => row.participants.some((entry) => entry.talentId === params[0]))
        .map((row) => ({ streamId: row.id }));
    });
  }

  /** The rows each stream read returned. */
  const readRows = async () =>
    Promise.all(
      dbMock.streamsFindMany.mock.results.map((result) => result.value as Promise<Row[]>),
    );

  beforeEach(() => {
    dbMock.streamsFindMany.mockReset();
  });

  it('returns null when the talent does not exist', async () => {
    dbMock.talentsFindFirst.mockResolvedValue(undefined);

    await expect(getTalentPageData('ghost', 'en')).resolves.toBeNull();
  });

  it('derives the scoped profile + trends and tags the per-talent cache', async () => {
    dbMock.talentsFindFirst.mockResolvedValue(pekora);
    serveStreams([s1, s2]);
    dbMock.talentsFindMany.mockResolvedValue([marine]);

    const data = await getTalentPageData('pekora', 'en');
    if (data === null) throw new Error('expected data');

    // Subject talent + host-only aggregates (s1 only), appearances across both.
    expect(data.profile.talent.id).toBe('pekora');
    expect(data.profile.talent.name).toBe('Usada Pekora');
    expect(data.profile.hostedStreamCount).toBe(1);
    expect(data.profile.appearanceCount).toBe(2);
    // marine shared both streams with pekora.
    expect(data.profile.collaborators).toEqual([
      expect.objectContaining({ talentId: 'marine', name: 'Houshou Marine', sharedStreams: 2 }),
    ]);

    expect(cache.cacheLife).toHaveBeenCalledWith('hours');
    expect(cache.cacheTag).toHaveBeenCalledWith('talents', 'streams', 'talent:pekora');
  });

  it('dates the direction by a hosted video in its last shown year', async () => {
    const stream = (id: string, hostId: string, startedAt: string) => ({
      ...s1,
      id,
      hostId,
      startedAt: new Date(startedAt),
    });
    const own = [
      ...Array.from({ length: 10 }, (_, i) => stream(`a${i}`, 'pekora', `2025-12-1${i}T00:00:00Z`)),
      stream('b', 'pekora', '2026-01-02T00:00:00Z'),
    ];
    const guest = stream('d', 'marine', '2025-12-30T00:00:00Z');
    dbMock.talentsFindFirst.mockResolvedValue(pekora);
    serveStreams([...own, guest]);
    dbMock.talentsFindMany.mockResolvedValue([marine]);

    const data = await getTalentPageData('pekora', 'en');

    expect(data?.direction).toMatchObject({
      years: [2025],
      latestAt: '2025-12-19T00:00:00.000Z',
    });
  });

  describe('the streams it reads (#289)', () => {
    const at = (time: string) => new Date(`2024-05-01T${time}:00Z`);
    // Out of order. At 10:00, the guest's id is between the host's two.
    const rows: Row[] = [
      { ...s1, id: 'z-own', startedAt: at('10:00'), description: 'long text' },
      { ...s2, id: 'late-guest', startedAt: at('12:00'), description: 'long text' },
      { ...s1, id: 'a-own', startedAt: at('10:00') },
      { ...s2, id: 'm-guest', startedAt: at('10:00') },
      // Pekora hosts both, but isn't in the participant list (which can be empty).
      { ...s1, id: 'no-host-edge', startedAt: at('11:00'), participants: [{ talentId: 'marine' }] },
      { ...s1, id: 'no-edges', startedAt: at('09:00'), kind: 'solo', participants: [] },
      // Pekora isn't in this one.
      { ...s2, id: 'unrelated', startedAt: at('10:30'), participants: [{ talentId: 'marine' }] },
    ];

    it('keeps every hosted and guest stream once, in date order, then by id', async () => {
      dbMock.talentsFindFirst.mockResolvedValue(pekora);
      dbMock.talentsFindMany.mockResolvedValue([marine]);
      serveStreams(rows);

      const data = await getTalentPageData('pekora', 'en');

      const streams = vi.mocked(buildTalentProfile).mock.calls[0][2];
      expect(streams.map((stream) => [stream.id, stream.participantIds])).toEqual([
        ['no-edges', []],
        ['a-own', ['marine', 'pekora']],
        ['m-guest', ['marine', 'pekora']],
        ['z-own', ['marine', 'pekora']],
        ['no-host-edge', ['marine']],
        ['late-guest', ['marine', 'pekora']],
      ]);
      expect(data?.profile).toMatchObject({
        hostedStreamCount: 4,
        appearanceCount: 6,
        soloCount: 1,
        collabCount: 3,
      });
      // Not `no-host-edge`: Pekora isn't in its participant list.
      expect(data?.profile.collaborators).toMatchObject([{ talentId: 'marine', sharedStreams: 4 }]);
    });

    it('reads each stream once, without its title, description or raw tags', async () => {
      dbMock.talentsFindFirst.mockResolvedValue(pekora);
      dbMock.talentsFindMany.mockResolvedValue([marine]);
      serveStreams(rows);

      await getTalentPageData('pekora', 'en');

      const read = (await readRows()).flat();
      expect(read.map((row) => row.id).sort()).toEqual([
        'a-own',
        'late-guest',
        'm-guest',
        'no-edges',
        'no-host-edge',
        'z-own',
      ]);
      for (const row of read) {
        expect(Object.keys(row).sort()).toEqual([
          'durationMin',
          'hostId',
          'id',
          'kind',
          'participants',
          'startedAt',
          'tags',
        ]);
      }
    });

    it('skips the second read for someone who is never a guest', async () => {
      dbMock.talentsFindFirst.mockResolvedValue(pekora);
      dbMock.talentsFindMany.mockResolvedValue([marine]);
      serveStreams([s1]);

      const data = await getTalentPageData('pekora', 'en');

      expect(data?.profile.appearanceCount).toBe(1);
      expect(dbMock.streamsFindMany).toHaveBeenCalledTimes(1);
    });

    it('keeps the streams of someone who is only ever a guest', async () => {
      dbMock.talentsFindFirst.mockResolvedValue(pekora);
      dbMock.talentsFindMany.mockResolvedValue([marine]);
      serveStreams([s2]);

      const data = await getTalentPageData('pekora', 'en');

      expect(data?.profile).toMatchObject({ hostedStreamCount: 0, appearanceCount: 1 });
      expect(data?.profile.collaborators).toMatchObject([{ talentId: 'marine', sharedStreams: 1 }]);
    });

    it('returns an empty profile for someone with no streams', async () => {
      dbMock.talentsFindFirst.mockResolvedValue(pekora);
      serveStreams([]);

      const data = await getTalentPageData('pekora', 'en');

      expect(data?.profile).toMatchObject({
        hostedStreamCount: 0,
        appearanceCount: 0,
        avgMinutes: null,
        collaborators: [],
      });
      expect(data?.direction).toBeNull();
      expect(dbMock.talentsFindMany).not.toHaveBeenCalled();
    });
  });

  it('localizes the subject and collaborator names for the ja locale', async () => {
    dbMock.talentsFindFirst.mockResolvedValue(pekora);
    serveStreams([s1, s2]);
    dbMock.talentsFindMany.mockResolvedValue([marine]);

    const data = await getTalentPageData('pekora', 'ja');
    if (data === null) throw new Error('expected data');

    expect(data.profile.talent.name).toBe('兎田ぺこら');
    expect(data.profile.collaborators[0]?.name).toBe('宝鐘マリン');
  });

  // The pair page (#400) reads the same rows, so its list and the talent page's count
  // are one number.
  describe('getTalentPairStreams', () => {
    const pair = { first: 'marine', second: 'pekora' };
    // s3: on noel's channel, both in it. s4: pekora hosted, marine isn't in it.
    // s5: marine hosted, pekora isn't in it.
    const s3 = {
      ...s1,
      id: 's3',
      title: 'Holo Summer',
      hostId: 'noel',
      startedAt: new Date('2025-08-01T11:00:00Z'),
      participants: [{ talentId: 'noel' }, { talentId: 'pekora' }, { talentId: 'marine' }],
    };
    const s4 = { ...s1, id: 's4', participants: [{ talentId: 'pekora' }] };
    const s5 = { ...s2, id: 's5', participants: [{ talentId: 'marine' }] };
    const all = [s1, s2, s3, s4, s5];

    it("lists as many streams as the talent page's count, newest first", async () => {
      dbMock.talentsFindFirst.mockResolvedValue(pekora);
      dbMock.talentsFindMany.mockResolvedValue([marine]);
      serveStreams(all);
      const data = await getTalentPageData('pekora', 'en');
      const shown = data?.profile.collaborators.find((c) => c.talentId === 'marine');

      const result = await getTalentPairStreams(pair, null, 1);
      expect(result.summary.total).toBe(shown?.sharedStreams);
      expect(result.filteredCount).toBe(3);
      expect(result.rows.map((row) => row.id)).toEqual(['s3', 's2', 's1']);
      expect(result.rows.map((row) => row.host)).toEqual(['others', 'first', 'second']);
      expect(result.summary.byHost).toEqual({ first: 1, second: 1, others: 1 });
      expect(result.rows[0]).toEqual({
        id: 's3',
        title: 'Holo Summer',
        startedAt: '2025-08-01T11:00:00.000Z',
        durationMin: 120,
        host: 'others',
      });
      expect(cache.cacheTag).toHaveBeenCalledWith('streams', 'talent:marine', 'talent:pekora');
    });

    it('filters by whose channel and clamps the page to the last', async () => {
      serveStreams(all);
      const result = await getTalentPairStreams(pair, 'second', 9);
      expect(result.rows.map((row) => row.id)).toEqual(['s1']);
      expect(result.filteredCount).toBe(1);
      expect(result.page).toBe(1);
      expect(result.totalPages).toBe(1);
      // The numbers above the list don't follow the filter.
      expect(result.summary.total).toBe(3);
    });

    it('pages by 30, newest first, and reads only the rows of the page shown', async () => {
      // 32 streams both were in, one a day: 2025-01-01 … 2025-02-01.
      const many = Array.from({ length: 32 }, (_, i) => ({
        ...s1,
        id: `m${String(i).padStart(2, '0')}`,
        startedAt: new Date(Date.UTC(2025, 0, 1 + i, 12)),
      }));
      serveStreams(many);
      const first = await getTalentPairStreams(pair, null, 1);
      expect(first.totalPages).toBe(2);
      expect(first.rows).toHaveLength(30);
      expect(first.rows[0]?.id).toBe('m31');

      dbMock.streamsFindMany.mockClear();
      const second = await getTalentPairStreams(pair, null, 2);
      expect(second.page).toBe(2);
      expect(second.rows.map((row) => row.id)).toEqual(['m01', 'm00']);
      expect(second.summary.total).toBe(32);
      // The last read is the page's rows: its two ids, nothing else.
      const rowRead = (await readRows()).at(-1);
      expect(rowRead?.map((row) => row.id).sort()).toEqual(['m00', 'm01']);
    });

    it('reads no streams when the two were never in one', async () => {
      serveStreams([s4, s5]);
      const result = await getTalentPairStreams(pair, null, 1);
      expect(result.summary.total).toBe(0);
      expect(result.rows).toEqual([]);
      expect(dbMock.streamsFindMany).not.toHaveBeenCalled();
    });
  });
});

describe('getTalentGrowth', () => {
  it('returns the empty series and tags the analytics + per-talent cache when no rollup exists', async () => {
    dbMock.talentGrowthFindFirst.mockResolvedValue(undefined);

    const series = await getTalentGrowth('pekora');

    expect(series.hasData).toBe(false);
    expect(series.points).toEqual([]);
    expect(series.latestViews).toBeNull();
    // The unbounded per-request history scan is gone (#190) — nothing reads it here any more.
    expect(dbMock.videoStatsHistoryFindMany).not.toHaveBeenCalled();
    // Analytics tag (busted by the nightly post-rollup revalidate) + streams + the per-talent tag.
    expect(cache.cacheTag).toHaveBeenCalledWith('analytics', 'streams', 'talent:pekora');
    expect(cache.cacheLife).toHaveBeenCalledWith('hours');
  });

  it('returns the stored series verbatim', async () => {
    const series = {
      points: [
        { date: '2024-03-01', views: 100, likes: null, comments: null, viewVelocity: null },
        { date: '2024-03-02', views: 150, likes: null, comments: null, viewVelocity: 50 },
      ],
      hasData: true,
      videoCount: 2,
      latestViews: 150,
      viewsGained: 50,
      velocityWindowDays: 7,
      spanDays: 1,
      latestCapturedAt: '2024-03-02T06:00:00.000Z',
    };
    dbMock.talentGrowthFindFirst.mockResolvedValue({
      payload: { metric: 'talent_growth', series },
      computedAt: new Date('2026-08-05T05:30:00Z'),
    });

    expect(await getTalentGrowth('pekora')).toEqual(series);
  });

  it('falls back to the empty series when the payload is a legacy or foreign shape', async () => {
    dbMock.talentGrowthFindFirst.mockResolvedValue({
      payload: { metric: 'resonance_replay', racers: [] },
      computedAt: new Date('2026-08-05T05:30:00Z'),
    });

    const series = await getTalentGrowth('pekora');

    expect(series.hasData).toBe(false);
    expect(series.points).toEqual([]);
  });
});

describe('getTalentReplay', () => {
  it('returns the empty view and tags the analytics + per-talent cache when absent', async () => {
    dbMock.talentReplayFindFirst.mockResolvedValue(undefined);

    const view = await getTalentReplay('pekora');

    expect(view.racers).toEqual([]);
    expect(view.chapters).toEqual([]);
    expect(view.computedAt).toBeNull();
    // Analytics tag (busted by the nightly post-rollup revalidate) + the precise per-talent tag.
    expect(cache.cacheTag).toHaveBeenCalledWith('analytics', 'talent:pekora');
    expect(cache.cacheLife).toHaveBeenCalledWith('hours');
  });

  it('maps the stored replay payload into the bounded view', async () => {
    dbMock.talentReplayFindFirst.mockResolvedValue({
      payload: {
        metric: 'resonance_replay',
        startedAt: '2026-01-01T00:00:00.000Z',
        endedAt: '2026-01-05T00:00:00.000Z',
        frameCount: 5,
        spikeMultiplier: 5,
        minCommentVelocity: 10,
        racers: [{ videoId: 'v1', title: 'Debut', values: [0, 100, 200, 300, 400] }],
        chapters: [],
      },
      computedAt: new Date('2026-06-21T05:30:00Z'),
    });

    const view = await getTalentReplay('pekora');

    expect(view.frameCount).toBe(5);
    expect(view.racers[0].values).toEqual([0, 100, 200, 300, 400]);
    expect(view.computedAt).toBe('2026-06-21T05:30:00.000Z');
  });
});

describe('getTalentTopVideos', () => {
  /** Records each step of a `db.select()` chain and resolves to `rows`. */
  function serveSelect(rows: unknown[]) {
    const calls: Record<string, unknown[]> = {};
    const step =
      (name: string) =>
      (...args: unknown[]) => {
        calls[name] = args;
        return chain;
      };
    const chain = {
      innerJoin: step('innerJoin'),
      where: step('where'),
      orderBy: step('orderBy'),
      limit: async (...args: unknown[]) => {
        calls.limit = args;
        return rows;
      },
    };
    dbMock.select.mockImplementation((...args: unknown[]) => {
      calls.select = args;
    });
    dbMock.selectFrom.mockImplementation(step('from'));
    return calls;
  }
  const toSql = (part: unknown) => new PgDialect().sqlToQuery(part as SQL);

  it('reads the hosted videos with a view count, most viewed first, up to the limit', async () => {
    const calls = serveSelect([
      { id: 'bibi', title: 'ビビデバ', viewCount: 190_000_000 },
      { id: 'phony', title: 'フォニイ', viewCount: 67_280_000 },
    ]);

    const videos = await getTalentTopVideos('suisei', 5);

    expect(videos).toEqual([
      { id: 'bibi', title: 'ビビデバ', viewCount: 190_000_000 },
      { id: 'phony', title: 'フォニイ', viewCount: 67_280_000 },
    ]);
    // Only the three columns the list shows.
    expect(Object.keys(calls.select[0] as object).sort()).toEqual(['id', 'title', 'viewCount']);
    const where = toSql(calls.where[0]);
    expect(where.sql).toBe('("streams"."host_id" = $1 and "video_stats"."view_count" is not null)');
    expect(where.params).toEqual(['suisei']);
    expect(calls.orderBy.map((part) => toSql(part).sql)).toEqual([
      '"video_stats"."view_count" desc',
      '"streams"."id" asc',
    ]);
    expect(calls.limit).toEqual([5]);
    // Analytics too, so the list refreshes with the growth numbers after the nightly job.
    expect(cache.cacheTag).toHaveBeenCalledWith('analytics', 'streams', 'talent:suisei');
    expect(cache.cacheLife).toHaveBeenCalledWith('hours');
  });

  it('returns an empty list for a talent with no counted videos', async () => {
    serveSelect([]);
    expect(await getTalentTopVideos('newcomer', 5)).toEqual([]);
  });
});

describe('getTalentMomentVideos', () => {
  const toSql = (part: unknown) => new PgDialect().sqlToQuery(part as SQL);

  it('reads only the named videos, five columns, as ISO dates', async () => {
    const where = vi.fn().mockResolvedValue([
      {
        id: 'bibi',
        title: 'ビビデバ',
        startedAt: new Date('2024-03-22T09:00:00Z'),
        durationMin: 3,
        tags: ['original'],
      },
    ]);
    dbMock.selectFrom.mockReturnValue({ where });

    const videos = await getTalentMomentVideos('suisei', ['bibi', 'ghost']);

    expect(videos).toEqual([
      {
        id: 'bibi',
        title: 'ビビデバ',
        startedAt: '2024-03-22T09:00:00.000Z',
        durationMin: 3,
        tags: ['original'],
      },
    ]);
    const [fields] = dbMock.select.mock.calls[0] as [object];
    expect(Object.keys(fields).sort()).toEqual(['durationMin', 'id', 'startedAt', 'tags', 'title']);
    const clause = toSql(where.mock.calls[0][0]);
    expect(clause.sql).toBe('"streams"."id" in ($1, $2)');
    expect(clause.params).toEqual(['bibi', 'ghost']);
    expect(cache.cacheTag).toHaveBeenCalledWith('streams', 'talent:suisei');
    expect(cache.cacheLife).toHaveBeenCalledWith('hours');
  });

  it('asks the database nothing when no video is named', async () => {
    await expect(getTalentMomentVideos('newcomer', [])).resolves.toEqual([]);
    expect(dbMock.select).not.toHaveBeenCalled();
  });
});

describe('getLatestStreamDate', () => {
  it('returns the newest video date as ISO-8601, tagged "streams"', async () => {
    dbMock.selectFrom.mockResolvedValue([{ latest: new Date('2026-10-25T12:00:00Z') }]);
    await expect(getLatestStreamDate()).resolves.toBe('2026-10-25T12:00:00.000Z');
    expect(cache.cacheTag).toHaveBeenCalledWith('streams');
  });

  it('asks the database for the newest start time, not the oldest', async () => {
    dbMock.selectFrom.mockResolvedValue([{ latest: null }]);
    await getLatestStreamDate();
    const [fields] = dbMock.select.mock.calls[0] as [{ latest: SQL }];
    const { sql } = new PgDialect().sqlToQuery(fields.latest);
    expect(sql).toBe('max("streams"."started_at")');
  });

  it('is null with no videos', async () => {
    dbMock.selectFrom.mockResolvedValue([{ latest: null }]);
    await expect(getLatestStreamDate()).resolves.toBeNull();
  });
});
