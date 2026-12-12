import { describe, expect, it } from 'vitest';
import type { Stream, Talent } from '../types';
import { buildTalentProfile } from './talent-profile';

const talent = (id: string, generation: Talent['generation'] = 'gen1'): Talent => ({
  id,
  name: id.toUpperCase(),
  generation,
  debutDate: '2020-01-01',
  birthday: null,
  color: '#ffffff',
});

const stream = (
  id: string,
  hostId: string,
  participantIds: string[],
  tags: string[],
  durationMin = 60,
  startedAt = '2024-01-01T00:00:00Z',
): Stream => ({
  id,
  title: id,
  hostId,
  startedAt,
  durationMin,
  kind: participantIds.length > 1 ? 'collab' : 'solo',
  participantIds,
  tags,
});

const talents = [talent('a'), talent('b'), talent('c')];

describe('buildTalentProfile', () => {
  it('aggregates hosted airtime, solo/collab split and averages', () => {
    const profile = buildTalentProfile(talent('a'), talents, [
      stream('s1', 'a', ['a'], ['game'], 60, '2024-01-01T00:00:00Z'),
      stream('s2', 'a', ['a', 'b'], ['chatting'], 120, '2024-03-01T00:00:00Z'),
      stream('s3', 'b', ['b'], ['game'], 90), // not hosted by a
    ]);

    expect(profile.hostedStreamCount).toBe(2);
    expect(profile.hostedMinutes).toBe(180);
    expect(profile.avgMinutes).toBe(90);
    expect(profile.soloCount).toBe(1);
    expect(profile.collabCount).toBe(1);
    expect(profile.firstStreamAt).toBe('2024-01-01T00:00:00Z');
    expect(profile.lastStreamAt).toBe('2024-03-01T00:00:00Z');
    expect(profile.branch).toBe('JP');
  });

  it('counts appearances as host or guest, and ranks collaborators', () => {
    const profile = buildTalentProfile(talent('a'), talents, [
      stream('s1', 'a', ['a', 'b'], ['game']), // a hosts, with b
      stream('s2', 'b', ['b', 'a'], ['game'], 60, '2024-01-02T00:00:00Z'), // a guests, with b
      stream('s3', 'c', ['c', 'a'], ['game']), // a guests, with c
    ]);

    expect(profile.appearanceCount).toBe(3);
    // Only the two on other channels are guest appearances.
    expect(profile.guestAppearanceCount).toBe(2);
    // b shared two sessions (on two days), c shared one.
    expect(profile.collaborators.map((c) => [c.talentId, c.sessions])).toEqual([
      ['b', 2],
      ['c', 1],
    ]);
    expect(profile.collaborators[0].name).toBe('B'); // resolved from the roster
    expect(profile.collaborators[0].generation).toBe('gen1');
  });

  it('leaves the generation empty for a collaborator outside the roster', () => {
    const profile = buildTalentProfile(
      talent('a'),
      [talent('a')],
      [stream('s1', 'a', ['a', 'x'], ['game'])],
    );
    expect(profile.collaborators).toEqual([
      {
        talentId: 'x',
        name: 'x',
        color: '#94a3b8',
        generation: null,
        sessions: 1,
        videos: 1,
        shorts: 0,
      },
    ]);
  });

  // #426: the count is sessions, not videos.
  it('counts one event streamed from several channels once, and Shorts apart', () => {
    const profile = buildTalentProfile(talent('a'), talents, [
      stream('a-view', 'a', ['a', 'b', 'c'], ['game'], 120, '2024-01-01T12:00:00Z'),
      stream('b-view', 'b', ['a', 'b', 'c'], ['game'], 120, '2024-01-01T12:02:00Z'),
      stream('c-view', 'c', ['a', 'b', 'c'], ['game'], 120, '2024-01-01T12:04:00Z'),
      stream('short', 'b', ['a', 'b'], ['shorts'], 1, '2024-01-05T12:00:00Z'),
    ]);
    expect(
      profile.collaborators.map(({ talentId, sessions, videos, shorts }) => ({
        talentId,
        sessions,
        videos,
        shorts,
      })),
    ).toEqual([
      { talentId: 'b', sessions: 1, videos: 4, shorts: 1 },
      { talentId: 'c', sessions: 1, videos: 3, shorts: 0 },
    ]);
    // The videos themselves still count as appearances (本).
    expect(profile.appearanceCount).toBe(4);
  });

  it('leaves out someone they only made Shorts with', () => {
    const profile = buildTalentProfile(talent('a'), talents, [
      stream('short', 'a', ['a', 'b'], [], 1),
    ]);
    expect(profile.collaborators).toEqual([]);
  });

  it('counts no guest appearances for someone who only hosts, even with guests', () => {
    const profile = buildTalentProfile(talent('a'), talents, [
      stream('s1', 'a', ['a', 'b'], ['game']),
      stream('s2', 'a', ['a'], ['game']),
    ]);
    expect(profile.appearanceCount).toBe(2);
    expect(profile.guestAppearanceCount).toBe(0);
  });

  it('summarises the category mix and top games over hosted streams only', () => {
    const profile = buildTalentProfile(talent('a'), talents, [
      stream('s1', 'a', ['a'], ['game', 'Minecraft']),
      stream('s2', 'a', ['a'], ['game', 'Minecraft']),
      stream('s3', 'a', ['a'], ['singing_stream']),
      stream('s4', 'b', ['b'], ['game', 'Apex']), // hosted by b — excluded
    ]);

    expect(profile.categories.map((c) => [c.category, c.count])).toEqual([
      ['game', 2],
      ['singing_stream', 1],
    ]);
    expect(profile.topGames).toEqual([{ tag: 'Minecraft', count: 2 }]);
  });

  it('counts games and topics, not format tags such as 初見 and 同時視聴 (#380)', () => {
    const profile = buildTalentProfile(talent('a'), talents, [
      stream('s1', 'a', ['a'], ['game', 'Minecraft', '初見']),
      stream('s2', 'a', ['a'], ['game', '同時視聴', '初見']),
      stream('s3', 'a', ['a'], ['chatting', '雑談', '縦型']),
      stream('s4', 'a', ['a'], ['game', 'Minecraft', 'コラボ']),
    ]);
    expect(profile.topGames).toEqual([{ tag: 'Minecraft', count: 2 }]);
    // The streams themselves still count in the category mix.
    expect(profile.hostedStreamCount).toBe(4);
  });

  it('counts two spellings of one game as one game, and a video with both once (#383)', () => {
    const profile = buildTalentProfile(talent('a'), talents, [
      stream('s1', 'a', ['a'], ['game', 'Tetris 99']),
      stream('s2', 'a', ['a'], ['game', 'テトリス99']),
      stream('s3', 'a', ['a'], ['game', 'Tetris 99', 'テトリス99']),
      stream('s4', 'a', ['a'], ['game', 'Corpse Party (2021)']),
      stream('s5', 'a', ['a'], ['game', 'Corpse Party']),
      stream('s6', 'a', ['a'], ['game', 'Tetris Effect']), // a different game
    ]);
    expect(profile.topGames).toEqual([
      { tag: 'Tetris 99', count: 3 },
      { tag: 'Corpse Party', count: 2 },
      { tag: 'Tetris Effect', count: 1 },
    ]);
  });

  it('has no games when every tag is a format', () => {
    const profile = buildTalentProfile(talent('a'), talents, [
      stream('s1', 'a', ['a'], ['game', '初見', '同時視聴']),
    ]);
    expect(profile.topGames).toEqual([]);
  });

  it('handles a talent with no streams', () => {
    const profile = buildTalentProfile(talent('a'), talents, []);
    expect(profile.hostedStreamCount).toBe(0);
    expect(profile.avgMinutes).toBeNull();
    expect(profile.firstStreamAt).toBeNull();
    expect(profile.collaborators).toEqual([]);
    expect(profile.topGames).toEqual([]);
  });

  it('respects the collaborator and top-game limits', () => {
    const many = Array.from({ length: 12 }, (_, i) => talent(`g${i}`));
    const streams = many.map((g, i) => stream(`s${i}`, 'a', ['a', g.id], ['game', `Game${i}`]));
    const profile = buildTalentProfile(talent('a'), [talent('a'), ...many], streams, {
      collaboratorsLimit: 3,
      topGamesLimit: 2,
    });
    expect(profile.collaborators).toHaveLength(3);
    expect(profile.topGames).toHaveLength(2);
  });
});
