import { describe, expect, it } from 'vitest';

import { MAX_TAGS, normalizeTags, STREAM_CATEGORIES } from './tags';

describe('normalizeTags', () => {
  it('canonicalises a category and keeps a specific sub-tag', () => {
    expect(normalizeTags(['game', 'Minecraft'])).toEqual(['game', 'Minecraft']);
  });

  it('falls back to "other" when no main category is present', () => {
    expect(normalizeTags(['Minecraft'])).toEqual(['other', 'Minecraft']);
  });

  it('drops format/SEO boilerplate (the gaming_stream family, stream, live)', () => {
    expect(normalizeTags(['gaming_stream', 'game', 'live'])).toEqual(['game']);
  });

  it('miscategorised real-world events collapse to "other" + sub-tag', () => {
    // A horse-race betting stream that the model mislabelled `gaming_stream`.
    expect(normalizeTags(['gaming_stream', '日本ダービー'])).toEqual(['other', '日本ダービー']);
  });

  it('caps the whole array at MAX_TAGS, categories first', () => {
    const out = normalizeTags(['game', 'chatting', 'Minecraft', 'Hardcore']);
    expect(out).toHaveLength(MAX_TAGS);
    expect(out).toEqual(['game', 'chatting', 'Minecraft']);
  });

  it('keeps at most two categories', () => {
    expect(normalizeTags(['game', 'chatting', '3d'])).toEqual(['game', 'chatting']);
  });

  it('de-duplicates case-insensitively, preserving the first spelling', () => {
    expect(normalizeTags(['Minecraft', 'minecraft', 'MINECRAFT'])).toEqual(['other', 'Minecraft']);
  });

  it('keeps `dance` as a category and pairs it with `cover` for 歌って踊ってみた (#189)', () => {
    expect(normalizeTags(['dance', 'オドループ'])).toEqual(['dance', 'オドループ']);
    expect(normalizeTags(['cover', 'dance', 'ray'])).toEqual(['cover', 'dance', 'ray']);
  });

  it('strips a talent’s own id passed via selfIds', () => {
    expect(normalizeTags(['game', 'pekora'], ['pekora'])).toEqual(['game']);
  });

  it('strips hololive / VTuber boilerplate', () => {
    expect(normalizeTags(['singing_stream', 'hololive', 'VTuber'])).toEqual(['singing_stream']);
  });

  it('does not translate generic Japanese words (keeps them as sub-tags)', () => {
    expect(normalizeTags(['game', '金策'])).toEqual(['game', '金策']);
  });

  it('never emits an empty array', () => {
    expect(normalizeTags([])).toEqual(['other']);
    expect(normalizeTags(['stream', 'live', 'hololive'])).toEqual(['other']);
  });

  it('only ever emits canonical categories from STREAM_CATEGORIES', () => {
    const out = normalizeTags(['GAME']);
    expect(STREAM_CATEGORIES).toContain(out[0]);
  });
});
