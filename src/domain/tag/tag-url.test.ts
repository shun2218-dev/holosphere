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

describe('a tag’s link and its page', () => {
  it.each([
    'Ace Attorney 2',
    'AC/DC',
    '100%',
    'C#',
    'What?',
    '歌枠',
    'a&b=c',
    '50%2F50',
    '50%25',
    '~',
    '~25',
    '~7E%',
    '＃１',
    '.',
    '..',
    '...',
    '~2E',
    '~2E~2E',
    '~7E2E',
  ])('agree on %s', (tag) => {
    const path = tagPath('ja', tag);
    const url = new URL(path, 'https://example.com');
    expect(url.pathname).toBe(path);
    expect(url.pathname.split('/')).toHaveLength(4);
    expect(url.search + url.hash).toBe('');
    const segment = url.pathname.split('/')[3];
    expect(tagFromParam(segment)).toBe(tag);
    // Next may already have decoded it.
    expect(tagFromParam(decodeURIComponent(segment))).toBe(tag);
  });

  it('never has an encoded %, which Next answers with a 500', () => {
    expect(tagPath('ja', '100% Orange Juice')).toBe('/ja/tags/100~25%20Orange%20Juice');
  });

  it('are different for every tag that looks like an escaped one', () => {
    const tags = ['.', '..', '...', '~2E', '~2E~2E', '~7E2E', '~7E2E~7E2E', '%2E', '%2E%2E', '．'];
    expect(new Set(tags.map((tag) => tagPath('ja', tag))).size).toBe(tags.length);
  });

  it('escape a dot only when there is nothing else', () => {
    expect(tagPath('en', '.')).toBe('/en/tags/~2E');
    expect(tagPath('en', '..')).toBe('/en/tags/~2E~2E');
    expect(tagPath('en', '...')).toBe('/en/tags/...');
    expect(tagPath('en', 'Ver. 1.0')).toBe('/en/tags/Ver.%201.0');
    expect(tagFromParam('a~2E')).toBe('a~2E');
    expect(tagFromParam('~2E~2E~2E')).toBe('~2E~2E~2E');
  });

  it('still reads a link with a bare ~ from before it was escaped', () => {
    expect(tagFromParam('a~b')).toBe('a~b');
  });
});
