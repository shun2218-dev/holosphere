import { describe, expect, it } from 'vitest';
import type { LinkBlockTalent } from './_generation-links';
import { buildStreamCandidate } from './candidate';
import { buildOverrideCandidate } from './override';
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

// Invented names and links. See `_generation-links.test.ts` for the rule itself.
describe('buildStreamCandidate: generation-mates in profile links (#336)', () => {
  const roster: LinkBlockTalent[] = [
    { id: 'host', name: 'Wendra Hollis', generation: 'id_gen3' },
    { id: 'lumi', name: 'Lumira Tesk', generation: 'id_gen3' },
    { id: 'quen', name: 'Quenby Orso', generation: 'id_gen3' },
  ];
  const ids = new Set(roster.map(({ id }) => id));
  const names = (id: string) => roster.filter((t) => t.id === id).map((t) => t.name);
  const links = '\n• Twitter:   / abcxyz\n• Instagram:   / abcxyz\n';
  const block = `【Lumira Tesk】${links}【Quenby Orso】${links}`;
  const meta = { participantIds: ['host', 'lumi', 'quen'], tags: ['game'] };
  const build = (
    description: string,
    { title = 'A quiet morning', omitted = false, withRoster = true } = {},
  ) =>
    buildStreamCandidate(
      { ...video, title, description },
      'host',
      { ...meta, descriptionOmitted: omitted },
      ids,
      names,
      roster.map(({ name }) => name),
      withRoster ? roster : undefined,
    );

  it('removes them, recomputes kind, and keeps the description', () => {
    const stream = build(block);
    expect(stream).toMatchObject({ participantIds: ['host'], kind: 'solo', description: block });
  });

  it('stays a collab when someone has evidence', () => {
    const stream = build(`fishing, @lumiratesk\n${block}`);
    expect(stream).toMatchObject({ participantIds: ['host', 'lumi'], kind: 'collab' });
  });

  it('reads the description past the 4,000 characters in the prompt', () => {
    const stream = build(`${block}${'z\n'.repeat(4000)}@lumiratesk`);
    expect(stream.participantIds).toEqual(['host', 'lumi']);
  });

  it('still applies the title filter', () => {
    const stream = build('', { title: 'Some Song by Lumira Tesk 踊ってみた' });
    expect(stream.participantIds).toEqual(['host', 'quen']);
  });

  it('does nothing when Gemini did not see the description', () => {
    expect(build(block, { omitted: true }).participantIds).toEqual(meta.participantIds);
  });

  it('does nothing without a roster, so manual overrides never use it', () => {
    expect(build(block, { withRoster: false }).participantIds).toEqual(meta.participantIds);
    const override = buildOverrideCandidate({ ...video, description: block }, 'host', [], ids);
    expect(override.participantIds).toEqual(['host']);
  });
});
