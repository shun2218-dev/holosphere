import { describe, expect, it } from 'vitest';

import { type StreamRow, type TalentRow, toStream, toTalent } from './mappers';

const talentRow: TalentRow = {
  id: 'pekora',
  name: 'Usada Pekora',
  nameJp: '兎田ぺこら',
  generation: 'gen3',
  debutDate: '2019-07-17',
  birthday: '01-12',
  color: '#42A5F5',
  youtubeChannelId: 'UC1DCedRgGHBdm81E1llLhOQ',
};

const streamRow: StreamRow = {
  id: 's-001',
  title: 'Minecraft 大型建築',
  hostId: 'pekora',
  startedAt: new Date('2024-03-04T11:00:00Z'),
  durationMin: 180,
  kind: 'collab',
  tags: ['minecraft', 'collab'],
};

describe('toTalent', () => {
  it('maps a row into the exact domain Talent shape', () => {
    expect(toTalent(talentRow)).toEqual({
      id: 'pekora',
      name: 'Usada Pekora',
      nameJp: '兎田ぺこら',
      generation: 'gen3',
      debutDate: '2019-07-17',
      birthday: '01-12',
      color: '#42A5F5',
      youtubeChannelId: 'UC1DCedRgGHBdm81E1llLhOQ',
    });
  });

  it('throws on an unknown generation (data-integrity boundary)', () => {
    expect(() => toTalent({ ...talentRow, generation: 'gen99' })).toThrow(/Invalid generation/);
  });
});

describe('toStream', () => {
  it('normalizes startedAt to an ISO string and keeps the domain shape', () => {
    const result = toStream(streamRow, ['pekora', 'marine']);
    expect(result.startedAt).toBe('2024-03-04T11:00:00.000Z');
    expect(result.kind).toBe('collab');
    expect(result.tags).toEqual(['minecraft', 'collab']);
    expect(result.hostId).toBe('pekora');
  });

  it('de-duplicates and sorts participant ids for deterministic output', () => {
    const result = toStream(streamRow, ['pekora', 'marine', 'pekora', 'flare']);
    expect(result.participantIds).toEqual(['flare', 'marine', 'pekora']);
  });

  it('handles a solo stream with a single participant', () => {
    const result = toStream({ ...streamRow, kind: 'solo' }, ['pekora']);
    expect(result.kind).toBe('solo');
    expect(result.participantIds).toEqual(['pekora']);
  });

  it('throws on an unknown stream kind', () => {
    expect(() => toStream({ ...streamRow, kind: 'duet' }, ['pekora'])).toThrow(
      /Invalid stream kind/,
    );
  });
});
