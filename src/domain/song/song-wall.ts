/**
 * Arranges a song's pictures beside its title. Pure layout, no measuring: a
 * vertical picture is 16/9 as tall as its column is wide, a landscape one 9/16.
 */

import type { StageArt } from './song-stage';

/** Enough pictures to fill a wall, even when most are landscape. */
export const WALL_ART_COUNT = 24;

const COLUMNS = 3;
/** A wall needs this many pictures, or its columns end too early. */
const WALL_MIN = 6;
/** Tallest the wall is ever shown, in column widths, with room for the offsets. */
const FULL_HEIGHT = 3.5;

const heightOf = (art: StageArt) => (art.vertical ? 16 / 9 : 9 / 16);

/**
 * The pictures as columns, filled shortest first so they stay even.
 *
 *   - Plenty of pictures: three columns, up to the wall's full height.
 *   - Only a few: up to three vertical ones side by side.
 *   - A few, all landscape: just the first, as one large picture.
 */
export function buildSongWall(art: readonly StageArt[]): StageArt[][] {
  if (art.length === 0) return [];
  if (art.length < WALL_MIN) {
    const vertical = art.filter((a) => a.vertical).slice(0, COLUMNS);
    return vertical.length > 0 ? vertical.map((a) => [a]) : [[art[0]]];
  }

  const columns = Array.from({ length: COLUMNS }, () => ({ art: [] as StageArt[], height: 0 }));
  for (const picture of art) {
    const shortest = columns.reduce((a, b) => (b.height < a.height ? b : a));
    if (shortest.height >= FULL_HEIGHT) break;
    shortest.art.push(picture);
    shortest.height += heightOf(picture);
  }
  return columns.map((column) => column.art);
}
