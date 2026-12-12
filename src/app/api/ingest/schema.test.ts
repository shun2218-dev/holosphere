import { describe, expect, it } from 'vitest';

import { streamIngestSchema } from './schema';

const validCollab = {
  id: 's-100',
  title: 'Collab Minecraft',
  hostId: 'pekora',
  startedAt: '2024-03-04T11:00:00Z',
  durationMin: 180,
  kind: 'collab' as const,
  participantIds: ['pekora', 'marine'],
  tags: ['minecraft'],
};

describe('streamIngestSchema', () => {
  it('accepts a well-formed collab payload', () => {
    const result = streamIngestSchema.safeParse(validCollab);
    expect(result.success).toBe(true);
  });

  it('accepts a solo stream whose participants are exactly [hostId]', () => {
    const result = streamIngestSchema.safeParse({
      ...validCollab,
      kind: 'solo',
      participantIds: ['pekora'],
    });
    expect(result.success).toBe(true);
  });

  it('accepts an offset (non-UTC) ISO datetime', () => {
    const result = streamIngestSchema.safeParse({
      ...validCollab,
      startedAt: '2024-03-04T20:00:00+09:00',
    });
    expect(result.success).toBe(true);
  });

  it('rejects unknown keys (strict)', () => {
    const result = streamIngestSchema.safeParse({
      ...validCollab,
      evil: 'DROP TABLE',
    });
    expect(result.success).toBe(false);
  });

  it.each([
    ['empty id', { id: '' }],
    ['empty title', { title: '   ' }],
    ['empty hostId', { hostId: '' }],
  ])('rejects %s', (_label, patch) => {
    const result = streamIngestSchema.safeParse({ ...validCollab, ...patch });
    expect(result.success).toBe(false);
  });

  it('rejects a non-ISO startedAt', () => {
    const result = streamIngestSchema.safeParse({
      ...validCollab,
      startedAt: '2024-03-04 11:00',
    });
    expect(result.success).toBe(false);
  });

  it.each([
    ['zero', 0],
    ['negative', -30],
    ['fractional', 12.5],
  ])('rejects a %s durationMin', (_label, durationMin) => {
    const result = streamIngestSchema.safeParse({
      ...validCollab,
      durationMin,
    });
    expect(result.success).toBe(false);
  });

  it('rejects an unknown kind', () => {
    const result = streamIngestSchema.safeParse({
      ...validCollab,
      kind: 'panel',
    });
    expect(result.success).toBe(false);
  });

  it('rejects an empty participantIds array', () => {
    const result = streamIngestSchema.safeParse({
      ...validCollab,
      participantIds: [],
    });
    expect(result.success).toBe(false);
  });

  it('rejects participantIds that do not include the host', () => {
    const result = streamIngestSchema.safeParse({
      ...validCollab,
      participantIds: ['marine', 'noel'],
    });
    expect(result.success).toBe(false);
  });

  it('rejects an over-long participantIds array (resource cap)', () => {
    const participantIds = ['pekora', ...Array.from({ length: 256 }, (_, i) => `t-${i}`)];
    const result = streamIngestSchema.safeParse({
      ...validCollab,
      participantIds,
    });
    expect(result.success).toBe(false);
  });

  it('rejects an over-long tags array (resource cap)', () => {
    const tags = Array.from({ length: 65 }, (_, i) => `tag-${i}`);
    const result = streamIngestSchema.safeParse({ ...validCollab, tags });
    expect(result.success).toBe(false);
  });

  it('rejects a solo stream with more than just the host', () => {
    const result = streamIngestSchema.safeParse({
      ...validCollab,
      kind: 'solo',
      participantIds: ['pekora', 'marine'],
    });
    expect(result.success).toBe(false);
  });

  it('normalises tags into the controlled vocabulary (drops noise, adds a category)', () => {
    const result = streamIngestSchema.safeParse({
      ...validCollab,
      tags: ['gaming_stream', 'Minecraft', 'pekora', 'hololive'],
    });
    expect(result.success).toBe(true);
    // `gaming_stream`/`hololive` are noise, `pekora` is the host's own id, and no
    // valid category was supplied → `other` is prepended and `Minecraft` survives.
    if (result.success) expect(result.data.tags).toEqual(['other', 'Minecraft']);
  });

  it('folds tag spellings through the synonym seed, one tag per game (#383)', () => {
    const result = streamIngestSchema.safeParse({
      ...validCollab,
      tags: ['game', 'テトリス99', 'Tetris 99', 'Corpse Party (2021)'],
    });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.tags).toEqual(['game', 'Tetris 99', 'Corpse Party']);
  });

  it('keeps every other tag as before: 踊ってみた stays a sub-tag beside two categories', () => {
    const result = streamIngestSchema.safeParse({
      ...validCollab,
      tags: ['game', 'chatting', '踊ってみた'],
    });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.tags).toEqual(['game', 'chatting', '踊ってみた']);
  });

  it('does not rewrite short generic tags such as MC or Idol', () => {
    const result = streamIngestSchema.safeParse({
      ...validCollab,
      tags: ['chatting', 'MC', 'Idol'],
    });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.tags).toEqual(['chatting', 'MC', 'Idol']);
  });
});
