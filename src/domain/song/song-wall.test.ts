import { describe, expect, it } from 'vitest';

import type { StageArt } from './song-stage';
import { buildSongWall, WALL_ART_COUNT } from './song-wall';

const art = (n: number, vertical: boolean): StageArt[] =>
  Array.from({ length: n }, (_, i) => ({ videoId: `${vertical}${i}`, hostId: `t${i}`, vertical }));
const sizes = (columns: StageArt[][]) => columns.map((column) => column.length);

describe('buildSongWall', () => {
  it('fills three even columns and stops at full height', () => {
    expect(sizes(buildSongWall(art(6, true)))).toEqual([2, 2, 2]);
    expect(sizes(buildSongWall(art(WALL_ART_COUNT, true)))).toEqual([2, 2, 2]);
  });

  it('takes more landscape pictures, because they are shorter', () => {
    expect(sizes(buildSongWall(art(WALL_ART_COUNT, false)))).toEqual([7, 7, 7]);
  });

  it('shows a few vertical pictures side by side, without the landscape ones', () => {
    expect(sizes(buildSongWall([...art(1, false), ...art(2, true)]))).toEqual([1, 1]);
    expect(sizes(buildSongWall(art(5, true)))).toEqual([1, 1, 1]);
  });

  it('shows one large picture when the few there are are landscape', () => {
    const few = art(5, false);
    expect(buildSongWall(few)).toEqual([[few[0]]]);
  });

  it('is empty without pictures', () => {
    expect(buildSongWall([])).toEqual([]);
  });
});
