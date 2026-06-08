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
  streamsFindMany: vi.fn(),
}));
vi.mock('@/db/client', () => ({
  db: {
    query: {
      talents: { findMany: dbMock.talentsFindMany },
      streams: { findMany: dbMock.streamsFindMany },
    },
  },
}));

import { getDataset, getStreams, getTalents } from './queries';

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
