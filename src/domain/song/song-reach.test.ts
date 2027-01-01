import { expect, it } from 'vitest';

import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { songReach } from './song-reach';

it('says how many videos and how many talents (#531)', () => {
  expect(songReach(ja.songs, 53, 33)).toBe('動画53本、33人');
  expect(songReach(en.songs, 12, 9)).toBe('12 versions · 9 singers');
});

it('uses the singular for one and the plural for zero and two (#362)', () => {
  expect(songReach(en.songs, 1, 1)).toBe('1 version · 1 singer');
  expect(songReach(en.songs, 2, 1)).toBe('2 versions · 1 singer');
  expect(songReach(en.songs, 0, 0)).toBe('0 versions · 0 singers');
});
