import { describe, expect, it } from 'vitest';
import { buildStreamCandidate } from './candidate';
import type { VideoDetails } from './youtube';

const video: VideoDetails = {
  id: 'vid1',
  title: 'Collab stream',
  description: '',
  channelId: 'UC-host',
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

  describe('on the channel two talents share (#532)', () => {
    const FUWAWA = 'fuwawa-abyssgard';
    const MOCOCO = 'mococo-abyssgard';
    const ids = new Set([...rosterIds, FUWAWA, MOCOCO]);
    const build = (title: string, participantIds: string[], roster = ids) =>
      buildStreamCandidate({ ...video, title }, FUWAWA, { participantIds, tags: [] }, roster);

    it('puts both on a video that Gemini called solo', () => {
      expect(build('good morning ruffians!【FUWAMOCO】', [FUWAWA])).toMatchObject({
        hostId: FUWAWA,
        participantIds: [FUWAWA, MOCOCO],
        kind: 'collab',
      });
    });

    it('gives a marked solo video to that talent, whatever Gemini says', () => {
      expect(build('fluffy game【MOCOCO SOLO】', [FUWAWA, MOCOCO])).toMatchObject({
        hostId: MOCOCO,
        participantIds: [MOCOCO],
        kind: 'solo',
      });
    });

    it('keeps the guests', () => {
      expect(build('fluffy game【FUWAWA SOLO】', [FUWAWA, 'botan'])).toMatchObject({
        hostId: FUWAWA,
        participantIds: [FUWAWA, 'botan'],
        kind: 'collab',
      });
    });

    it.each([
      [FUWAWA, MOCOCO],
      [MOCOCO, FUWAWA],
    ])('saves nothing while the database has %s without %s', (known, missing) => {
      expect(() => build('good morning', [FUWAWA], new Set([known]))).toThrow(missing);
    });

    it('needs neither for the videos of other channels', () => {
      expect(
        buildStreamCandidate(video, 'pekora', { participantIds: [], tags: [] }, rosterIds).hostId,
      ).toBe('pekora');
    });
  });
});
