import { describe, expect, it } from 'vitest';

import { ARTWORK_HEIGHT, ARTWORK_WIDTH } from '@/domain/video/artwork';

import { TALENTS } from './hololive';
import { TALENT_PICTURES } from './talent-pictures';

describe('TALENT_PICTURES', () => {
  it('lists each talent once, and only talents in the roster', () => {
    const ids = TALENT_PICTURES.map((picture) => picture.talentId);
    expect(new Set(ids).size).toBe(ids.length);
    const roster = new Set(TALENTS.map((talent) => talent.id));
    expect(ids.filter((id) => !roster.has(id))).toEqual([]);
  });

  it('never uses one video for two talents', () => {
    const videos = TALENT_PICTURES.map((picture) => picture.videoId);
    expect(new Set(videos).size).toBe(videos.length);
  });

  it.each(
    TALENT_PICTURES.map((picture) => [picture.talentId, picture] as const),
  )('has a video id, and a sharp crop inside the picture, for %s', (_, { videoId, crop }) => {
    expect(videoId).toMatch(/^[\w-]{11}$/);
    const { x, y, width, squareY } = crop;
    const height = (width * 4) / 3;
    expect(x).toBeGreaterThanOrEqual(0);
    expect(y).toBeGreaterThanOrEqual(0);
    expect(x + width).toBeLessThanOrEqual(ARTWORK_WIDTH);
    expect(y + height).toBeLessThanOrEqual(ARTWORK_HEIGHT);
    // The square is inside the 3:4 part.
    expect(squareY).toBeGreaterThanOrEqual(y);
    expect(squareY + width).toBeLessThanOrEqual(y + height);
    // UI_SPEC §1.2: at least 65% of the picture's height.
    expect(height).toBeGreaterThanOrEqual(ARTWORK_HEIGHT * 0.65);
  });
});
