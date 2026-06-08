import { describe, expect, it } from 'vitest';
import { buildStreamCandidate } from './candidate';
import type { VideoDetails } from './youtube';

const video: VideoDetails = {
  id: 'vid1',
  title: 'Collab stream',
  description: '',
  channelTitle: 'Pekora Ch.',
  startedAt: '2026-06-01T10:00:00Z',
  durationMin: 90,
};

const rosterIds = new Set(['pekora', 'botan', 'marine']);

describe('buildStreamCandidate', () => {
  it('always includes the host and drops non-roster participants', () => {
    const stream = buildStreamCandidate(
      { ...video },
      'pekora',
      { participantIds: ['botan', 'someone-unknown'], tags: ['game'] },
      rosterIds,
    );
    expect(stream.participantIds).toEqual(['pekora', 'botan']);
    expect(stream.hostId).toBe('pekora');
  });

  it('marks a single-participant stream as solo', () => {
    const stream = buildStreamCandidate(
      { ...video },
      'pekora',
      { participantIds: [], tags: [] },
      rosterIds,
    );
    expect(stream.kind).toBe('solo');
    expect(stream.participantIds).toEqual(['pekora']);
  });

  it('marks a multi-participant stream as collab', () => {
    const stream = buildStreamCandidate(
      { ...video },
      'pekora',
      { participantIds: ['pekora', 'marine'], tags: [] },
      rosterIds,
    );
    expect(stream.kind).toBe('collab');
  });

  it('carries the deterministic YouTube facts and passes tags through', () => {
    const stream = buildStreamCandidate(
      { ...video },
      'pekora',
      { participantIds: ['pekora'], tags: ['game', 'Minecraft'] },
      rosterIds,
    );
    expect(stream).toMatchObject({
      id: 'vid1',
      title: 'Collab stream',
      startedAt: '2026-06-01T10:00:00Z',
      durationMin: 90,
      tags: ['game', 'Minecraft'],
    });
  });
});
