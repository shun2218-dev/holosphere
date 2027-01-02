import { describe, expect, it } from 'vitest';

import { buildTagView } from '../tag/tag-view';
import type { StreamFacts } from '../types';
import { RECENT_VIDEOS_SHOWN } from './recent-videos';
import { buildTalentGames } from './talent-games';

let day = 0;
/** Each one a day older than the one before. */
const video = (id: string, tags: string[], overrides: Partial<StreamFacts> = {}): StreamFacts => {
  day += 1;
  return {
    id,
    title: `title of ${id}`,
    hostId: 'a',
    startedAt: new Date(Date.UTC(2026, 11, 1) - day * 86_400_000).toISOString(),
    durationMin: 120,
    kind: 'solo',
    participantIds: ['a'],
    tags,
    ...overrides,
  };
};

/** What 「最近の動画」 shows: none of these is a game. */
const recent = () =>
  Array.from({ length: RECENT_VIDEOS_SHOWN }, (_, i) =>
    video(`recent-${i}`, ['chatting'], { startedAt: `2026-12-1${i}T00:00:00.000Z` }),
  );

const many = (tag: string, count: number) =>
  Array.from({ length: count }, (_, i) => video(`${tag}-${i}`, ['game', tag]));

const names = (games: readonly { tag: string; count: number }[]) =>
  games.map(({ tag, count }) => [tag, count]);

describe('buildTalentGames (#707)', () => {
  it('gives the four most played their newest stream, and lists the rest up to eight', () => {
    const own = [
      ...recent(),
      ...Array.from({ length: 10 }, (_, i) => many(`Game ${i}`, 10 - i)).flat(),
    ];
    // The order given doesn't matter.
    const { top, others } = buildTalentGames(own.toReversed());
    expect(top.map(({ tag, count, video: { id } }) => [tag, count, id])).toEqual([
      ['Game 0', 10, 'Game 0-0'],
      ['Game 1', 9, 'Game 1-0'],
      ['Game 2', 8, 'Game 2-0'],
      ['Game 3', 7, 'Game 3-0'],
    ]);
    expect(names(others)).toEqual([
      ['Game 4', 6],
      ['Game 5', 5],
      ['Game 6', 4],
      ['Game 7', 3],
    ]);
    // Only what the page shows: this is saved with it.
    expect(Object.keys(top[0].video).sort()).toEqual(['durationMin', 'id', 'startedAt', 'title']);
  });

  it('counts only tags on game videos that can be a game', () => {
    const { top, others } = buildTalentGames([
      ...recent(),
      video('a', ['chatting', 'Cooking']),
      video('b', ['game', '料理']),
      video('c', ['game', '初見', '同時視聴']),
      video('d', ['game', '#ホロマイクラ人狼RPG']),
      video('e', ['game', 'Sakura Miko', 'さくらみこ']),
      video('f', ['singing_stream', 'Minecraft']),
      video('g', ['game', 'shorts', 'Minecraft']),
      video('h', ['game', 'Minecraft']),
    ]);
    expect(top.map(({ tag, count, video: { id } }) => [tag, count, id])).toEqual([
      ['Minecraft', 2, 'h'],
    ]);
    expect(others).toEqual([]);
  });

  it('takes the next newest when the newest is a Short or in 最近の動画', () => {
    const own = [
      video('in-recent', ['game', 'RUST'], { startedAt: '2026-12-20T00:00:00.000Z' }),
      ...recent(),
      video('short', ['game', 'shorts', 'RUST'], { durationMin: 1 }),
      video('brief', ['game', 'RUST'], { durationMin: 1 }),
      video('stream', ['game', 'RUST']),
      video('older', ['game', 'RUST']),
    ];
    expect(buildTalentGames(own).top.map((game) => [game.count, game.video.id])).toEqual([
      [5, 'stream'],
    ]);
  });

  it('leaves out every video that shares the time of the last of 最近の動画', () => {
    // The database may put either of them sixth.
    const startedAt = '2026-12-10T00:00:00.000Z';
    const own = [
      ...recent().slice(1),
      video('A0', ['game', 'RUST'], { startedAt }),
      video('a0', ['game', 'RUST'], { startedAt }),
      video('older', ['game', 'RUST']),
    ];
    expect(buildTalentGames(own).top.map((game) => game.video.id)).toEqual(['older']);
  });

  it('never shows one video for two games', () => {
    const { top } = buildTalentGames([
      ...recent(),
      video('both', ['game', 'RUST', 'SEKIRO']),
      video('rust', ['game', 'RUST']),
      video('sekiro', ['game', 'SEKIRO']),
    ]);
    expect(top.map(({ tag, video: { id } }) => [tag, id])).toEqual([
      ['RUST', 'both'],
      ['SEKIRO', 'sekiro'],
    ]);
  });

  it('lists a game without a stream to show as text, and the next game takes its place', () => {
    const shorts = Array.from({ length: 9 }, (_, i) =>
      video(`s${i}`, ['game', 'shorts', 'Tetris']),
    );
    const own = [
      ...recent(),
      ...shorts,
      ...['A', 'B', 'C', 'D', 'E'].flatMap((tag, i) => many(tag, 8 - i)),
    ];
    const { top, others } = buildTalentGames(own);
    expect(names(top)).toEqual([
      ['A', 8],
      ['B', 7],
      ['C', 6],
      ['D', 5],
    ]);
    expect(names(others)).toEqual([
      ['Tetris', 9],
      ['E', 4],
    ]);
  });

  it('counts the spellings that share a tag page as one game, and a video with both once', () => {
    const own = [
      ...recent(),
      video('1', ['game', 'ARK']),
      video('2', ['game', 'ARK: Survival Evolved']),
      video('3', ['game', 'ARK', 'ARK: Survival Evolved']),
      video('4', ['game', 'SEKIRO']),
      video('5', ['game', 'SEKIRO']),
      video('6', ['game', 'Sekiro']),
      video('7', ['game', 'ARK: Survival Ascended']),
    ];
    const { top } = buildTalentGames(own);
    expect(names(top)).toEqual([
      ['ARK: Survival Evolved', 3],
      ['SEKIRO', 3],
      ['ARK: Survival Ascended', 1],
    ]);
    // The page each one links to has as many.
    for (const { tag, count } of top) {
      expect(buildTagView(own, [], tag).streamCount).toBe(count);
    }
  });

  it('is empty without game videos', () => {
    expect(buildTalentGames([])).toEqual({ top: [], others: [] });
    expect(buildTalentGames(recent())).toEqual({ top: [], others: [] });
    expect(buildTalentGames([...recent(), video('x', ['game'])])).toEqual({ top: [], others: [] });
  });
});
