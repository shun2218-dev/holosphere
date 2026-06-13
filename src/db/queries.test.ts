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
}));
vi.mock('@/db/client', () => ({
  db: {
    query: {
      talents: { findMany: dbMock.talentsFindMany, findFirst: dbMock.talentsFindFirst },
      streams: { findMany: dbMock.streamsFindMany },
      streamParticipants: { findMany: dbMock.streamParticipantsFindMany },
    },
  },
}));

import { getDataset, getStreams, getTalentPageData, getTalents } from './queries';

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
  const hosted = [
    {
      id: 's1',
      title: 'Minecraft',
      hostId: 'pekora',
      startedAt: new Date('2024-03-04T11:00:00Z'),
      durationMin: 120,
      kind: 'collab',
      tags: ['minecraft', 'game'],
      participants: [{ talentId: 'pekora' }, { talentId: 'marine' }],
    },
  ];
  const participated = [
    ...hosted,
    {
      id: 's2',
      title: 'Apex',
      hostId: 'marine',
      startedAt: new Date('2024-04-01T11:00:00Z'),
      durationMin: 60,
      kind: 'collab',
      tags: ['apex', 'game'],
      participants: [{ talentId: 'marine' }, { talentId: 'pekora' }],
    },
  ];

  it('returns null when the talent does not exist', async () => {
    dbMock.talentsFindFirst.mockResolvedValue(undefined);

    await expect(getTalentPageData('ghost', 'en')).resolves.toBeNull();
  });

  it('derives the scoped profile + trends and tags the per-talent cache', async () => {
    dbMock.talentsFindFirst.mockResolvedValue(pekora);
    // Promise.all issues the hosted `streams.findMany` first, then the
    // participated hydration uses it again.
    dbMock.streamsFindMany.mockResolvedValueOnce(hosted).mockResolvedValueOnce(participated);
    dbMock.streamParticipantsFindMany.mockResolvedValue([{ streamId: 's1' }, { streamId: 's2' }]);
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
    // Trends are built from hosted streams only (s1 → primary category "game").
    expect(data.hostedTrends.month.categories).toEqual(['game']);
    expect(data.hostedTrends.month.buckets).toHaveLength(1);

    expect(cache.cacheLife).toHaveBeenCalledWith('hours');
    expect(cache.cacheTag).toHaveBeenCalledWith('talents', 'streams', 'talent:pekora');
  });

  it('localizes the subject and collaborator names for the ja locale', async () => {
    dbMock.talentsFindFirst.mockResolvedValue(pekora);
    dbMock.streamsFindMany.mockResolvedValueOnce(hosted).mockResolvedValueOnce(participated);
    dbMock.streamParticipantsFindMany.mockResolvedValue([{ streamId: 's1' }, { streamId: 's2' }]);
    dbMock.talentsFindMany.mockResolvedValue([marine]);

    const data = await getTalentPageData('pekora', 'ja');
    if (data === null) throw new Error('expected data');

    expect(data.profile.talent.name).toBe('兎田ぺこら');
    expect(data.profile.collaborators[0]?.name).toBe('宝鐘マリン');
  });
});
