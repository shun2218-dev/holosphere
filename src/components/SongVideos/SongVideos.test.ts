import { describe, expect, it } from 'vitest';

import { groupSongVideos, shownSongVideos } from './SongVideos';

/** `w` is a wide video, `t` a Short. */
const list = (shapes: string) =>
  [...shapes].map((shape, index) => ({ id: `${shape}${index}`, vertical: shape === 't' }));
const MORE = '/ja/music/songs/x?all=1';

const numbers = (shapes: string, allHref: string | null = MORE) =>
  groupSongVideos(list(shapes), allHref).map(({ shape, total, shown, onPhone }) => [
    shape,
    total,
    shown.length,
    onPhone,
  ]);

describe('groupSongVideos', () => {
  it('puts the wide videos first, each shape in the given order', () => {
    const groups = groupSongVideos(list('twtw'), null);
    expect(groups.map(({ shown }) => shown.map(({ id }) => id))).toEqual([
      ['w1', 'w3'],
      ['t0', 't2'],
    ]);
  });

  it('shows 8 wide videos and 7 Shorts first, 4 and 3 on a phone', () => {
    expect(numbers('wt'.repeat(20))).toEqual([
      ['wide', 20, 8, 4],
      ['tall', 20, 7, 3],
    ]);
  });

  it('shows more Shorts when there is nothing else', () => {
    expect(numbers('t'.repeat(20))).toEqual([['tall', 20, 14, 6]]);
    expect(numbers('w'.repeat(20))).toEqual([['wide', 20, 8, 4]]);
  });

  it('counts only what there is', () => {
    expect(numbers('wt')).toEqual([
      ['wide', 1, 1, 1],
      ['tall', 1, 1, 1],
    ]);
    expect(numbers('')).toEqual([]);
  });

  it('shows every video when there is no link to the rest', () => {
    expect(numbers('wt'.repeat(20), null)).toEqual([
      ['wide', 20, 20, 20],
      ['tall', 20, 20, 20],
    ]);
  });
});

describe('shownSongVideos', () => {
  it('lists what is on screen, in the order of the screen', () => {
    expect(shownSongVideos(list('twtw'), MORE).map(({ id }) => id)).toEqual([
      'w1',
      'w3',
      't0',
      't2',
    ]);
    expect(shownSongVideos(list('wt'.repeat(20)), MORE)).toHaveLength(15);
  });
});
