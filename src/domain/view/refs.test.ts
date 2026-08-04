import { describe, expect, it } from 'vitest';

import { songRef, talentRef, UNKNOWN_TALENT_COLOR, videoRef, watchUrl } from './refs';

describe('talentRef', () => {
  it('carries the roster row through', () => {
    expect(talentRef('pekora', { name: '兎田ぺこら', color: '#65c3e8' })).toEqual({
      id: 'pekora',
      name: '兎田ぺこら',
      color: '#65c3e8',
    });
  });

  it('falls back to the id when the roster has no row (an ingested host we do not know)', () => {
    expect(talentRef('mystery-host')).toEqual({
      id: 'mystery-host',
      name: 'mystery-host',
      color: UNKNOWN_TALENT_COLOR,
    });
  });

  it('treats null and empty fields as missing, not as a blank label', () => {
    expect(talentRef('ghost', { name: '', color: null })).toEqual({
      id: 'ghost',
      name: 'ghost',
      color: UNKNOWN_TALENT_COLOR,
    });
  });
});

describe('watchUrl', () => {
  it('builds the canonical YouTube watch URL', () => {
    expect(watchUrl('dQw4w9WgXcQ')).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  });

  it('leaves ordinary video ids byte-identical (they contain no escapable characters)', () => {
    // Guards the migration: every board previously concatenated the id raw, so
    // encoding must be a no-op for real ids or existing hrefs would change.
    for (const id of ['abc123', 'a-b_c1', '_-XYZ09876543']) {
      expect(watchUrl(id)).toBe(`https://www.youtube.com/watch?v=${id}`);
    }
  });

  it('escapes a malformed id rather than emitting it into the query string', () => {
    expect(watchUrl('a&b=c')).toBe('https://www.youtube.com/watch?v=a%26b%3Dc');
  });
});

describe('videoRef', () => {
  it('derives the watch URL so callers never assemble it', () => {
    expect(videoRef('vid1', 'A stream title')).toEqual({
      id: 'vid1',
      title: 'A stream title',
      watchUrl: 'https://www.youtube.com/watch?v=vid1',
    });
  });
});

describe('songRef', () => {
  it('pairs the canonical key with the spelling to print', () => {
    expect(songRef('phony', 'フォニイ')).toEqual({ key: 'phony', displayName: 'フォニイ' });
  });

  it('carries the hub path when one is supplied', () => {
    expect(songRef('phony', 'フォニイ', '/ja/music/songs/phony')).toEqual({
      key: 'phony',
      displayName: 'フォニイ',
      href: '/ja/music/songs/phony',
    });
  });

  it('omits href entirely rather than storing undefined', () => {
    expect('href' in songRef('phony', 'フォニイ')).toBe(false);
  });
});
