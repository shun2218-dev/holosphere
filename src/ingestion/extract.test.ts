import { describe, expect, it } from 'vitest';

import { STREAM_CATEGORIES } from '@/domain/tags';

import { buildExtractionPrompt, parseExtractedMetadata } from './extract';

const roster = new Map([
  ['pekora', 'Usada Pekora'],
  ['botan', 'Shishiro Botan'],
]);

describe('buildExtractionPrompt', () => {
  const prompt = buildExtractionPrompt(
    { title: '【Minecraft】building', description: 'collab with botan' },
    'pekora',
    roster,
  );

  it('lists every roster id with its display name', () => {
    expect(prompt).toContain('- pekora: Usada Pekora');
    expect(prompt).toContain('- botan: Shishiro Botan');
  });

  it('pins the host and embeds the controlled category vocabulary', () => {
    expect(prompt).toContain('The host of this stream is "pekora"');
    for (const category of STREAM_CATEGORIES) expect(prompt).toContain(category);
  });

  it('includes the video title and description', () => {
    expect(prompt).toContain('【Minecraft】building');
    expect(prompt).toContain('collab with botan');
  });

  it('caps an over-long description', () => {
    const long = buildExtractionPrompt(
      { title: 't', description: 'x'.repeat(10_000) },
      'pekora',
      roster,
    );
    expect(long).toContain('x'.repeat(4000));
    expect(long).not.toContain('x'.repeat(4001));
  });
});

describe('parseExtractedMetadata', () => {
  it('parses a plain JSON object', () => {
    expect(parseExtractedMetadata('{"participantIds":["pekora"],"tags":["game"]}')).toEqual({
      participantIds: ['pekora'],
      tags: ['game'],
    });
  });

  it('tolerates a ```json code fence', () => {
    expect(
      parseExtractedMetadata('```json\n{"participantIds":["pekora"],"tags":["game"]}\n```'),
    ).toEqual({
      participantIds: ['pekora'],
      tags: ['game'],
    });
  });

  it('drops non-string array entries defensively', () => {
    expect(parseExtractedMetadata('{"participantIds":["pekora",1,null],"tags":[]}')).toEqual({
      participantIds: ['pekora'],
      tags: [],
    });
  });

  it('throws on a non-object payload', () => {
    expect(() => parseExtractedMetadata('"nope"')).toThrow(/did not return a JSON object/);
  });
});
