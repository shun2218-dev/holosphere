import { describe, expect, it } from 'vitest';

import { tagFromParam, tagPath } from './tag-url';

describe('tagPath', () => {
  it('builds a locale-prefixed path', () => {
    expect(tagPath('en', 'minecraft')).toBe('/en/tags/minecraft');
  });

  it('encodes a Japanese tag', () => {
    expect(tagPath('ja', '歌枠')).toBe(`/ja/tags/${encodeURIComponent('歌枠')}`);
  });

  it('encodes characters that would otherwise split the path or start a query', () => {
    expect(tagPath('en', 'a/b')).toBe('/en/tags/a%2Fb');
    expect(tagPath('en', 'a?b')).toBe('/en/tags/a%3Fb');
    expect(tagPath('en', '#shorts')).toBe('/en/tags/%23shorts');
  });
});

describe('tagFromParam', () => {
  it('round-trips what tagPath produced', () => {
    for (const tag of ['minecraft', '歌枠', 'a/b', '#shorts']) {
      const segment = tagPath('en', tag).split('/').pop() as string;
      expect(tagFromParam(segment)).toBe(tag);
    }
  });

  it('trims surrounding whitespace', () => {
    expect(tagFromParam('%20minecraft%20')).toBe('minecraft');
  });

  it('returns null for a malformed encoding rather than throwing', () => {
    expect(tagFromParam('%E0%A4%A')).toBeNull();
  });

  it('returns null for an empty or whitespace-only segment', () => {
    expect(tagFromParam('')).toBeNull();
    expect(tagFromParam('%20')).toBeNull();
  });
});
