import { describe, expect, it } from 'vitest';

import { withLocale } from './locale-path';

describe('withLocale', () => {
  it('swaps an existing leading locale segment', () => {
    expect(withLocale('/en/analytics', 'ja')).toBe('/ja/analytics');
    expect(withLocale('/ja/analytics/foo', 'en')).toBe('/en/analytics/foo');
  });

  it('handles a locale-only path (the homepage)', () => {
    expect(withLocale('/en', 'ja')).toBe('/ja');
  });

  it('prefixes the locale when the first segment is not a locale', () => {
    expect(withLocale('/analytics', 'en')).toBe('/en/analytics');
  });

  it('prefixes the locale for the bare root path', () => {
    expect(withLocale('/', 'en')).toBe('/en');
  });
});
