import { type SQL, sql } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
  analyticsSnapshotsFindMany: vi.fn(),
  analyticsSnapshotsFindFirst: vi.fn(),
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
      analyticsSnapshots: {
        findMany: dbMock.analyticsSnapshotsFindMany,
        findFirst: dbMock.analyticsSnapshotsFindFirst,
      },
    },
  },
}));

// Runs for real, but records the streams it was given.
vi.mock('@/domain/talent/talent-profile', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/domain/talent/talent-profile')>();
  return { ...actual, buildTalentProfile: vi.fn(actual.buildTalentProfile) };
});

import { HOLOLIVE_DATASET } from '@/data/hololive';
import { buildCollabShare } from '@/domain/collab/collab-share';
import {
  accumulateCollabSnapshot,
  COLLAB_SNAPSHOT_VERSION,
  createCollabSnapshotAccumulator,
  finalizeCollabSnapshot,
} from '@/domain/collab/collab-snapshot';
import {
  buildCollabActivity,
  latestStreamStart,
  rankCollabSuggestions,
  suggestionWindowEnd,
} from '@/domain/collab/collab-suggestions';
import { buildTalentProfile } from '@/domain/talent/talent-profile';
import { localizeTalentNames } from '@/i18n/talent-name';

import {
  getAnalyticsSnapshots,
  getCollabEgo,
  getCollabShare,
  getCollabSuggestions,
  getDataset,
  getHostTotals,
  getLatestStreamDate,
  getStreams,
  getTalentGrowth,
  getTalentKaraokeVideos,
  getTalentMomentVideos,
  getTalentMusic,
  getTalentPageData,
  getTalentPairData,
  getTalentRecentStreams,
  getTalentReplay,
  getTalentSongGains,
  getTalents,
  getTalentTopVideos,
} from './queries';

beforeEach(() => {
  vi.clearAllMocks();
});

/** `ownStreams` for an owner of the shared channel (#532), as Drizzle builds it. */
const SHARED_OWN_SQL =
  '("streams"."host_id" = $1 or ("streams"."host_id" in ($2, $3) and exists (select 1 from stream_participants own_sp where own_sp.stream_id = "streams"."id" and own_sp.talent_id = $4)))';
const SHARED_OWN_PARAMS = [
  'mococo-abyssgard',
  'fuwawa-abyssgard',
  'mococo-abyssgard',
  'mococo-abyssgard',
];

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

describe('the collab view reads (#490)', () => {
  const talentRows = HOLOLIVE_DATASET.talents.map((talent) => ({
    ...talent,
    nameJp: talent.nameJp ?? null,
    youtubeChannelId: talent.youtubeChannelId ?? null,
  }));
  const streamRows = HOLOLIVE_DATASET.streams.map((stream) => ({
    ...stream,
    startedAt: new Date(stream.startedAt),
    participants: stream.participantIds.map((talentId) => ({ talentId })),
  }));

  /**
   * "Now" for these reads, and when the job counted: the sample's newest stream, so its
   * last 30 days have collabs.
   */
  const NOW = new Date(
    Math.max(...HOLOLIVE_DATASET.streams.map((stream) => Date.parse(stream.startedAt))),
  );

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** The rows the nightly job writes for the sample dataset, as stored (JSON). */
  function jobSnapshots(ranAt: Date = NOW): Record<string, unknown> {
    const acc = createCollabSnapshotAccumulator();
    for (const stream of HOLOLIVE_DATASET.streams) {
      // The job reads `started_at` as a Date and writes `toISOString()`, as the page does.
      accumulateCollabSnapshot(acc, {
        ...stream,
        startedAt: new Date(stream.startedAt).toISOString(),
      });
    }
    const built = JSON.parse(
      JSON.stringify(finalizeCollabSnapshot(acc, HOLOLIVE_DATASET.talents, ranAt)),
    );
    return {
      collab_suggestions: built.suggestions,
      collab_share: built.share,
      collab_egos: built.egos,
    };
  }

  /** The sample dataset as database rows, and these snapshot rows (by key). */
  function serve(snapshots: Record<string, unknown>) {
    dbMock.talentsFindMany.mockResolvedValue(talentRows);
    dbMock.streamsFindMany.mockResolvedValue(streamRows);
    dbMock.analyticsSnapshotsFindFirst.mockImplementation(async ({ where }: { where: SQL }) => {
      const [key] = new PgDialect().sqlToQuery(where).params as string[];
      return key in snapshots ? { key, payload: snapshots[key] } : undefined;
    });
  }

  /** What the view built from per request before #490: the same read, localized. */
  async function uncachedInputs(locale: 'en' | 'ja') {
    serve({});
    const { talents: roster, streams } = await getDataset();
    vi.clearAllMocks();
    return { talents: localizeTalentNames(roster, locale), streams };
  }

  /** A cached value comes back through serialization: compare what survives it. */
  const roundTrip = <T>(value: T): T => JSON.parse(JSON.stringify(value));

  const outdated = () =>
    Object.fromEntries(
      Object.entries(jobSnapshots()).map(([key, payload]) => [
        key,
        { ...(payload as object), version: COLLAB_SNAPSHOT_VERSION - 1 },
      ]),
    );

  describe.each([
    ['from the nightly snapshots', jobSnapshots, false],
    ['from the whole dataset before the job has run', () => ({}), true],
    ['from the whole dataset when the snapshots are an older version', outdated, true],
  ] as const)('%s', (_, snapshots, readsStreams) => {
    it('suggests the same people (#491)', async () => {
      const { talents, streams } = await uncachedInputs('ja');
      serve(snapshots());
      const suggestions = await getCollabSuggestions();

      // The window ends at the newest stream (the 「取り込み済み」 date), not at now.
      const end = suggestionWindowEnd(latestStreamStart(streams), NOW);
      const live = rankCollabSuggestions(buildCollabActivity(talents, streams, end));
      expect(live.length).toBeGreaterThan(0);
      expect(roundTrip(suggestions)).toEqual(live);
      expect(dbMock.streamsFindMany).toHaveBeenCalledTimes(readsStreams ? 1 : 0);
      expect(cache.cacheTag.mock.calls[0]).toEqual(['analytics', 'talents', 'streams']);
      expect(cache.cacheLife.mock.calls[0]).toEqual(['hours']);
    });

    it('builds the same collab share', async () => {
      const { streams } = await uncachedInputs('ja');
      serve(snapshots());
      const share = await getCollabShare();

      expect(share.years.length).toBeGreaterThan(0);
      expect(roundTrip(share)).toEqual(buildCollabShare(streams));
      expect(dbMock.streamsFindMany).toHaveBeenCalledTimes(readsStreams ? 1 : 0);
      // Its own tag and life first (then the fallback's inner `getStreams()` read's).
      expect(cache.cacheTag.mock.calls[0]).toEqual(['analytics', 'streams']);
      expect(cache.cacheLife.mock.calls[0]).toEqual(['hours']);
    });

    it.each([
      'en',
      'ja',
    ] as const)('gives every talent the same partners and counts as their profile (%s)', async (locale) => {
      const { talents, streams } = await uncachedInputs(locale);
      serve(snapshots());
      let withPartners = 0;
      for (const talent of talents) {
        const profile = buildTalentProfile(talent, talents, streams, {
          collaboratorsLimit: Number.POSITIVE_INFINITY,
        });
        const ego = await getCollabEgo(talent.id, locale);
        expect(roundTrip(ego)).toEqual({
          // The fields the map uses (`CollabView`'s `egoProps`).
          collaborators: profile.collaborators.map(({ talentId, name, color, sessions }) => ({
            talentId,
            name,
            color,
            sessions,
          })),
          guestAppearanceCount: profile.guestAppearanceCount,
          hostedStreamCount: profile.hostedStreamCount,
        });
        if (profile.collaborators.length > 0) withPartners += 1;
      }
      expect(withPartners).toBeGreaterThan(1);
      if (!readsStreams) expect(dbMock.streamsFindMany).not.toHaveBeenCalled();
      expect(cache.cacheTag).toHaveBeenCalledWith(
        'analytics',
        'talents',
        'streams',
        'talent:pekora',
      );
    });

    it('is null for an id that is not in the roster', async () => {
      serve(snapshots());
      await expect(getCollabEgo('nobody', 'ja')).resolves.toBeNull();
    });
  });

  it('builds from the whole dataset when a talent joined after the snapshots', async () => {
    const snapshots = jobSnapshots();
    serve(snapshots);
    dbMock.talentsFindMany.mockResolvedValue([
      ...talentRows,
      { ...talentRows[0], id: 'newcomer', name: 'Newcomer' },
    ]);
    await getCollabSuggestions();
    expect(dbMock.streamsFindMany).toHaveBeenCalledTimes(1);
  });

  it("keeps the job's window end when it builds for a new roster", async () => {
    // The share snapshot (and its 「取り込み済み」 date) is still last night's: a collab
    // after that night must not decide who is suggested.
    const snapshots = jobSnapshots();
    const jobEnd = new Date(NOW.getTime() - 20 * 24 * 60 * 60 * 1000);
    const suggestionsRow = snapshots.collab_suggestions as Record<string, unknown>;
    snapshots.collab_suggestions = { ...suggestionsRow, windowEnd: jobEnd.toISOString() };
    const withNewcomer = [...talentRows, { ...talentRows[0], id: 'newcomer', name: 'Newcomer' }];
    serve(snapshots);
    dbMock.talentsFindMany.mockResolvedValue(withNewcomer);
    const { talents: roster, streams } = await getDataset();
    vi.clearAllMocks();
    serve(snapshots);
    dbMock.talentsFindMany.mockResolvedValue(withNewcomer);

    const suggestions = await getCollabSuggestions();

    const atJobEnd = rankCollabSuggestions(buildCollabActivity(roster, streams, jobEnd));
    const atNewest = rankCollabSuggestions(
      buildCollabActivity(roster, streams, suggestionWindowEnd(latestStreamStart(streams), NOW)),
    );
    expect(atJobEnd).not.toEqual(atNewest);
    expect(roundTrip(suggestions)).toEqual(atJobEnd);
  });

  it('keeps the suggestions the job counted days ago: they are as of its newest stream', async () => {
    // No age cutoff: the window ends at the data the job saw, like the 「取り込み済み」 note.
    serve(jobSnapshots(new Date(NOW.getTime() - 4 * 24 * 60 * 60 * 1000)));
    await getCollabSuggestions();
    expect(dbMock.streamsFindMany).toHaveBeenCalledTimes(0);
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
        else if (sql === SHARED_OWN_SQL)
          matches = (row) =>
            row.hostId === params[0] ||
            (params.slice(1, 3).includes(row.hostId) &&
              row.participants.some((entry) => entry.talentId === params[3]));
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
      expect.objectContaining({ talentId: 'marine', name: 'Houshou Marine', sessions: 2 }),
    ]);

    expect(cache.cacheLife).toHaveBeenCalledWith('hours');
    expect(cache.cacheTag).toHaveBeenCalledWith('talents', 'streams', 'talent:pekora');
  });

  it('keeps only the chosen games, from their own videos (#707)', async () => {
    const own = Array.from({ length: 9 }, (_, i) => ({
      ...s1,
      id: `own-${i}`,
      startedAt: new Date(`2026-10-0${i + 1}T00:00:00Z`),
    }));
    dbMock.talentsFindFirst.mockResolvedValue(pekora);
    serveStreams([...own, s2]);
    dbMock.talentsFindMany.mockResolvedValue([marine]);

    // The newest six are in 「最近の動画」, and the Apex stream is Marine's.
    expect((await getTalentPageData('pekora', 'en'))?.games).toEqual({
      top: [
        {
          tag: 'Minecraft',
          count: 9,
          video: {
            id: 'own-2',
            title: 'Minecraft',
            startedAt: '2026-10-03T00:00:00.000Z',
            durationMin: 120,
          },
        },
      ],
      others: [],
    });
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

  it('counts the shared channel’s videos they are on as their own (#532)', async () => {
    const [FUWAWA, MOCOCO] = ['fuwawa-abyssgard', 'mococo-abyssgard'];
    const shared = (id: string, hostId: string, ids: string[], day: number) => ({
      ...s1,
      id,
      hostId,
      kind: ids.length > 1 ? 'collab' : 'solo',
      startedAt: new Date(`2026-10-0${day}T00:00:00Z`),
      participants: ids.map((talentId) => ({ talentId })),
    });
    serveStreams([
      shared('joint', FUWAWA, [FUWAWA, MOCOCO], 1),
      shared('fuwawa-solo', FUWAWA, [FUWAWA], 2),
      shared('mococo-solo', MOCOCO, [MOCOCO], 3),
      shared('elsewhere', 'marine', ['marine', FUWAWA, MOCOCO], 4),
    ]);
    for (const [id, solo] of [
      [FUWAWA, 'fuwawa-solo'],
      [MOCOCO, 'mococo-solo'],
    ]) {
      dbMock.streamsFindMany.mockClear();
      dbMock.talentsFindFirst.mockResolvedValue({ ...pekora, id });
      dbMock.talentsFindMany.mockResolvedValue([marine]);

      const data = await getTalentPageData(id, 'en');

      expect(data?.profile).toMatchObject({ hostedStreamCount: 2, guestAppearanceCount: 1 });
      // The first read alone finds their own, so the second is only for guest spots.
      const [own, guest] = await readRows();
      expect(own.map((row) => row.id)).toEqual(['joint', solo]);
      expect(guest.map((row) => row.id)).toEqual(['elsewhere']);
    }
  });

  it('counts the shared channel’s videos in the direction of both (#532)', async () => {
    const [FUWAWA, MOCOCO] = ['fuwawa-abyssgard', 'mococo-abyssgard'];
    // Ten is the fewest a year needs, so leaving one out would show no direction.
    serveStreams(
      Array.from({ length: 10 }, (_, i) => ({
        ...s1,
        id: `joint-${i}`,
        hostId: FUWAWA,
        startedAt: new Date(`2026-10-${10 + i}T00:00:00Z`),
        participants: [{ talentId: FUWAWA }, { talentId: MOCOCO }],
      })),
    );
    for (const id of [FUWAWA, MOCOCO]) {
      dbMock.talentsFindFirst.mockResolvedValue({ ...pekora, id });
      dbMock.talentsFindMany.mockResolvedValue([marine]);
      expect((await getTalentPageData(id, 'en'))?.direction).toMatchObject({
        years: [2026],
        latestAt: '2026-10-19T00:00:00.000Z',
      });
    }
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
      // Not `no-host-edge`: Pekora isn't in its participant list. Of the three at 10:00,
      // two are on Pekora's channel: a session holds one video per channel (#426), so
      // they are two sessions, one with Marine's view. `late-guest` is a third.
      expect(data?.profile.collaborators).toMatchObject([
        { talentId: 'marine', sessions: 3, videos: 4, shorts: 0 },
      ]);
    });

    it('reads each stream once, with its title, without its description or raw tags', async () => {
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
          'title',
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
      expect(data?.profile.collaborators).toMatchObject([{ talentId: 'marine', sessions: 1 }]);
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
});

describe('getTalentPairData', () => {
  const toSql = (part: unknown) => new PgDialect().sqlToQuery(part as SQL);
  const sorted = { first: 'marine', second: 'pekora' };
  const swapped = { first: 'pekora', second: 'marine' };

  /** Answers the pair's one `db.select()` chain, awaited after `where`; records each step. */
  function servePair(facts: unknown[]) {
    const reads: Record<string, unknown[]>[] = [];
    dbMock.select.mockImplementation((fields: unknown) => {
      reads.push({ select: [fields] });
    });
    dbMock.selectFrom.mockImplementation((...args: unknown[]) => {
      const calls = reads[reads.length - 1];
      calls.from = args;
      const step =
        (name: string) =>
        (...stepArgs: unknown[]) => {
          calls[name] = [...((calls[name] as unknown[]) ?? []), stepArgs];
          return chain;
        };
      const chain = {
        innerJoin: step('innerJoin'),
        leftJoin: step('leftJoin'),
        where: step('where'),
        orderBy: step('orderBy'),
        limit: step('limit'),
        offset: step('offset'),
        // biome-ignore lint/suspicious/noThenProperty: a stand-in for Drizzle's awaitable query
        then: (resolve: (rows: unknown[]) => void) => resolve(facts),
      };
      return chain;
    });
    return reads;
  }

  const row = (
    id: string,
    hostId: string,
    startedAt: string,
    durationMin = 90,
    views: number | null = null,
  ) => ({
    id,
    title: `title ${id}`,
    hostId,
    startedAt: new Date(startedAt),
    durationMin,
    tags: [] as string[],
    views,
  });

  // s1 on Pekora's channel, s2 on Marine's, s3 on Flare's: the seeded three.
  const ROWS = [
    row('s3', 'flare', '2025-08-01T11:00:00Z', 90, 1200),
    row('s2', 'marine', '2024-03-05T13:00:00Z'),
    row('s1', 'pekora', '2024-03-04T11:00:00Z'),
  ];

  it('joins both talents’ participations and the view counts, once, in code-unit order', async () => {
    const reads = servePair(ROWS);
    const data = await getTalentPairData(sorted);

    expect(reads).toHaveLength(1);
    const [read] = reads;
    // Both are participants: the first by talent id, the second joined on the stream.
    expect(toSql((read.where[0] as unknown[])[0])).toEqual({
      sql: '"stream_participants"."talent_id" = $1',
      params: ['marine'],
      typings: expect.anything(),
    });
    const [partner, stream] = read.innerJoin as unknown[][];
    expect(toSql(partner[1]).sql).toBe(
      '("partner_participants"."stream_id" = "stream_participants"."stream_id" and "partner_participants"."talent_id" = $1)',
    );
    expect(toSql(partner[1]).params).toEqual(['pekora']);
    expect(toSql(stream[1]).sql).toBe('"streams"."id" = "stream_participants"."stream_id"');
    // A video with no count yet is still listed.
    expect(toSql((read.leftJoin[0] as unknown[])[1]).sql).toBe(
      '"video_stats"."video_id" = "streams"."id"',
    );
    expect(Object.keys(read.select[0] as object).sort()).toEqual([
      'durationMin',
      'hostId',
      'id',
      'startedAt',
      'tags',
      'title',
      'views',
    ]);
    // Sorted, filtered and paged in code: nothing in SQL.
    expect(read.orderBy).toBeUndefined();
    expect(read.offset).toBeUndefined();

    expect(data.summary).toEqual({
      total: 3,
      videos: 3,
      shorts: 0,
      byHost: { first: 1, second: 1, others: 1 },
      years: [
        { year: 2024, count: 2 },
        { year: 2025, count: 1 },
      ],
      firstAt: '2024-03-04T11:00:00.000Z',
      lastAt: '2025-08-01T11:00:00.000Z',
    });
    expect(data.sessions.map((s) => s.map((v) => v.id))).toEqual([['s1'], ['s2'], ['s3']]);
    expect(data.sessions[2][0]).toEqual({
      id: 's3',
      title: 'title s3',
      hostId: 'flare',
      startedAt: '2025-08-01T11:00:00.000Z',
      durationMin: 90,
      views: 1200,
    });
    expect(cache.cacheTag).toHaveBeenCalledWith('streams', 'talent:marine', 'talent:pekora');
  });

  it('groups one event from both channels, and keeps a Short apart', async () => {
    servePair([
      row('m', 'marine', '2024-03-04T11:00:00Z', 120),
      row('p', 'pekora', '2024-03-04T11:02:00Z', 120),
      row('short', 'pekora', '2024-03-06T11:00:00Z', 1),
    ]);
    const data = await getTalentPairData(sorted);
    expect(data.summary).toMatchObject({
      total: 1,
      videos: 3,
      shorts: 1,
      byHost: { first: 1, second: 1, others: 0 },
    });
    expect(data.sessions.map((s) => s.map((v) => v.id))).toEqual([['m', 'p']]);
    expect(data.shorts.map((v) => v.id)).toEqual(['short']);
  });

  it('reads the same entry for the other order, with the numbers swapped', async () => {
    const reads = servePair([...ROWS, row('s4', 'pekora', '2025-09-01T11:00:00Z')]);
    const data = await getTalentPairData(swapped);

    // Keyed by the pair in code-unit order, so both orders share the cache.
    expect(toSql((reads[0].where[0] as unknown[])[0]).params).toEqual(['marine']);
    for (const call of cache.cacheTag.mock.calls) {
      expect(call).toEqual(['streams', 'talent:marine', 'talent:pekora']);
    }
    // Pekora first: her two are "first" here, "second" in code-unit order.
    expect(data.summary.byHost).toEqual({ first: 2, second: 1, others: 1 });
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

  it('also reads the shared channel’s videos the talent is on (#532)', async () => {
    const calls = serveSelect([]);
    await getTalentTopVideos('mococo-abyssgard', 5);
    const where = toSql(calls.where[0]);
    expect(where.sql).toBe(`(${SHARED_OWN_SQL} and "video_stats"."view_count" is not null)`);
    expect(where.params).toEqual(SHARED_OWN_PARAMS);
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

describe('getAnalyticsSnapshots', () => {
  it("does not read the metrics sweep's run log (#412) or the collab view's rows (#490)", async () => {
    dbMock.analyticsSnapshotsFindMany.mockResolvedValue([]);
    await getAnalyticsSnapshots();
    const [options] = dbMock.analyticsSnapshotsFindMany.mock.calls[0] as [{ where: SQL }];
    const { sql, params } = new PgDialect().sqlToQuery(options.where);
    expect(sql).toBe('"analytics_snapshots"."key" not in ($1, $2, $3, $4, $5)');
    // `collab_graph` too: a row left from before #491 stays out.
    expect(params).toEqual([
      'metrics_sweeps',
      'collab_suggestions',
      'collab_share',
      'collab_egos',
      'collab_graph',
    ]);
  });
});

describe('getHostTotals (#651)', () => {
  it('adds up each host’s videos in the database, tagged "streams"', async () => {
    const groupBy = vi.fn().mockResolvedValue([{ hostId: 'a', streamCount: 2, liveMinutes: 90 }]);
    dbMock.selectFrom.mockReturnValue({ groupBy });
    await expect(getHostTotals()).resolves.toEqual([
      { hostId: 'a', streamCount: 2, liveMinutes: 90 },
    ]);
    expect(groupBy).toHaveBeenCalledOnce();
    const [fields] = dbMock.select.mock.calls[0] as [Record<'streamCount' | 'liveMinutes', SQL>];
    const text = (field: SQL) => new PgDialect().sqlToQuery(field).sql;
    expect(text(fields.streamCount)).toBe('count(*)');
    expect(text(fields.liveMinutes)).toBe('sum("streams"."duration_min")');
    expect(cache.cacheTag).toHaveBeenCalledWith('streams');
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

describe('getTalentKaraokeVideos', () => {
  const toSql = (part: unknown) => new PgDialect().sqlToQuery(part as SQL);
  const row = (id: string, startedAt: string) => ({
    id,
    title: `歌枠 ${id}`,
    hostId: 'suisei',
    startedAt: new Date(startedAt),
    durationMin: 40,
    kind: 'solo',
    tags: ['singing_stream'],
    viewCount: 1000,
    likeCount: null,
    commentCount: null,
  });

  /** The streams read, then the participants read. Records each chain's calls. */
  function serve(streamRows: unknown[], participantRows: unknown[]) {
    const calls: Record<string, unknown[]>[] = [];
    const results = [streamRows, participantRows];
    dbMock.selectFrom.mockImplementation((...fromArgs: unknown[]) => {
      const record: Record<string, unknown[]> = { from: fromArgs, leftJoin: [] };
      const result = results[calls.length];
      calls.push(record);
      const chain = {
        leftJoin: (...args: unknown[]) => {
          record.leftJoin.push(args);
          return chain;
        },
        where: (...args: unknown[]) => {
          record.where = args;
          // The participants read ends at `where`; the streams read goes on to `orderBy`.
          return Object.assign(Promise.resolve(result), chain);
        },
        orderBy: async (...args: unknown[]) => {
          record.orderBy = args;
          return result;
        },
      };
      return chain;
    });
    return calls;
  }

  it("reads one talent's karaoke streams outside the music slice, with their people", async () => {
    const calls = serve(
      [row('UpEPkPg8YP4', '2026-11-10T12:00:00Z'), row('guest', '2026-10-01T12:00:00Z')],
      [
        { streamId: 'UpEPkPg8YP4', talentId: 'suisei' },
        { streamId: 'guest', talentId: 'suisei' },
        { streamId: 'guest', talentId: 'miko' },
      ],
    );

    const videos = await getTalentKaraokeVideos('suisei');

    expect(videos.map((v) => [v.id, v.participantIds])).toEqual([
      ['UpEPkPg8YP4', ['suisei']],
      ['guest', ['miko', 'suisei']],
    ]);
    expect(videos[0]).toMatchObject({ startedAt: '2026-11-10T12:00:00.000Z', viewCount: 1000 });
    const where = toSql(calls[0].where[0]);
    // Tagged a karaoke stream, not in the music slice (so `/music` never sees it),
    // and hosted or taken part in by this talent.
    expect(where.sql).toBe(
      '("streams"."tags" @> $1 and not "streams"."tags" && $2 and ("streams"."host_id" = $3 or "stream_participants"."talent_id" is not null))',
    );
    expect(where.params).toEqual(['{"singing_stream"}', '{"cover","original","dance"}', 'suisei']);
    expect(toSql((calls[0].leftJoin[1] as unknown[])[1]).params).toEqual(['suisei']);
    expect(toSql(calls[1].where[0]).params).toEqual(['UpEPkPg8YP4', 'guest']);
    expect(cache.cacheTag).toHaveBeenCalledWith('streams', 'music', 'talent:suisei');
    expect(cache.cacheLife).toHaveBeenCalledWith('hours');
  });

  it('reads no participants when there are no such streams', async () => {
    const calls = serve([], []);
    expect(await getTalentKaraokeVideos('newcomer')).toEqual([]);
    expect(calls).toHaveLength(1);
  });
});

describe('getTalentSongGains', () => {
  /** The first select is the "took part" subquery; the second resolves to `rows`. */
  function serveGains(rows: unknown[]) {
    let call = 0;
    dbMock.selectFrom.mockImplementation(() => {
      call += 1;
      if (call === 1) return { where: () => ({}) };
      return { innerJoin: () => ({ where: async () => rows }) };
    });
  }

  it('maps the rollup to a record by video id, with the days each gain really took', async () => {
    const to = new Date('2026-12-04T03:00:00Z');
    serveGains([
      // The base read at 15:00 on the day 7 days before: 6.5 days.
      {
        videoId: 'bibi',
        viewsGained: 1_234_567,
        fromAt: new Date('2026-11-27T15:00:00Z'),
        toAt: to,
      },
      { videoId: 'zombie', viewsGained: 0, fromAt: new Date('2026-11-27T03:00:00Z'), toAt: to },
    ]);
    expect(await getTalentSongGains('suisei')).toEqual({
      bibi: { views: 1_234_567, days: 6.5 },
      zombie: { views: 0, days: 7 },
    });
    expect(cache.cacheTag).toHaveBeenCalledWith('analytics', 'music', 'talent:suisei');
    expect(cache.cacheLife).toHaveBeenCalledWith('hours');
  });

  it('is empty while the rollup is empty (right after the migration)', async () => {
    serveGains([]);
    expect(await getTalentSongGains('suisei')).toEqual({});
  });
});

describe('getTalentRecentStreams', () => {
  const whereFor = async (talentId: string) => {
    let where: unknown;
    const chain = {
      where: (condition: unknown) => {
        where = condition;
        return chain;
      },
      orderBy: () => chain,
      limit: async () => [],
    };
    dbMock.selectFrom.mockReturnValue(chain);
    await getTalentRecentStreams(talentId);
    return new PgDialect().sqlToQuery(where as SQL);
  };

  it('reads the videos they hosted, and the shared channel’s they are on (#532)', async () => {
    expect(await whereFor('pekora')).toMatchObject({
      sql: '"streams"."host_id" = $1',
      params: ['pekora'],
    });
    expect(await whereFor('mococo-abyssgard')).toMatchObject({
      sql: SHARED_OWN_SQL,
      params: SHARED_OWN_PARAMS,
    });
  });
});

describe('getTalentMusic', () => {
  it('takes a song of both on the shared channel as their own (#532)', async () => {
    const row = (id: string, hostId: string, viewCount: number) => ({
      id,
      title: id,
      hostId,
      startedAt: new Date('2026-10-01T00:00:00Z'),
      durationMin: 4,
      kind: 'collab',
      tags: ['cover', id],
      viewCount,
      likeCount: null,
      commentCount: null,
    });
    const chain = {
      leftJoin: () => chain,
      // The second `where` is the subquery's; both are given to `inArray` or awaited.
      where: () =>
        Object.assign(
          Promise.resolve([
            row('elsewhere', 'nerissa-ravencroft', 900),
            row('joint', 'fuwawa-abyssgard', 100),
          ]),
          { getSQL: () => sql`select 1` },
        ),
    };
    dbMock.selectFrom.mockReturnValue(chain);

    const { art } = await getTalentMusic('mococo-abyssgard');

    // Their own come first, though the other has more views.
    expect(art[0].videoId).toBe('joint');
  });
});
