import { describe, expect, it } from 'vitest';

import { talentPath, talentPathBare } from './talent-url';

describe('talentPath', () => {
  it('builds a locale-prefixed talent detail path', () => {
    expect(talentPath('en', 'pekora')).toBe('/en/talents/pekora');
    expect(talentPath('ja', 'fubuki')).toBe('/ja/talents/fubuki');
  });

  it('URL-encodes the talent id', () => {
    expect(talentPath('en', 'a b/c')).toBe('/en/talents/a%20b%2Fc');
  });
});

describe('talentPathBare', () => {
  it('builds a locale-less path (the proxy negotiates the locale)', () => {
    expect(talentPathBare('pekora')).toBe('/talents/pekora');
  });

  it('URL-encodes the talent id', () => {
    expect(talentPathBare('a b')).toBe('/talents/a%20b');
  });
});
