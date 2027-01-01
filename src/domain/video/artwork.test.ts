import { describe, expect, it } from 'vitest';

import {
  artworkSources,
  backdropUrl,
  cropFrame,
  isMissingArtwork,
  phoneArtworkSources,
} from './artwork';

describe('artworkSources', () => {
  it('tries the largest file first and ends on one that always exists', () => {
    expect(artworkSources('abc', 'lg').map((s) => s.url)).toEqual([
      'https://i.ytimg.com/vi_webp/abc/maxresdefault.webp',
      'https://i.ytimg.com/vi_webp/abc/sddefault.webp',
      'https://i.ytimg.com/vi/abc/hqdefault.jpg',
    ]);
  });

  it('skips the largest file for small pictures', () => {
    expect(artworkSources('abc', 'md')[0].url).toContain('sddefault');
  });

  it('marks the 4:3 files as barred', () => {
    expect(artworkSources('abc', 'lg').map((s) => s.barred)).toEqual([false, true, true]);
  });

  it('has nothing to load without an id', () => {
    expect(artworkSources('', 'lg')).toEqual([]);
  });
});

describe('phoneArtworkSources', () => {
  it('tries the same files, with the largest one last', () => {
    expect(phoneArtworkSources('abc').map((s) => s.url)).toEqual([
      'https://i.ytimg.com/vi_webp/abc/sddefault.webp',
      'https://i.ytimg.com/vi/abc/hqdefault.jpg',
      'https://i.ytimg.com/vi_webp/abc/maxresdefault.webp',
    ]);
  });

  it('has nothing to load without an id', () => {
    expect(phoneArtworkSources('')).toEqual([]);
  });
});

describe('the smallest size', () => {
  it('starts with the smallest file whatever the screen, and ends on the same ones', () => {
    expect(artworkSources('abc', 'xs')).toEqual(phoneArtworkSources('abc', 'sm'));
    expect(artworkSources('', 'xs')).toEqual([]);
  });
});

describe('the small size', () => {
  const files = (sources: { url: string }[]) => sources.map(({ url }) => url.split('/').pop());

  it('starts with the smallest file on phones, and has the same files everywhere', () => {
    const phone = phoneArtworkSources('abc', 'sm');
    expect(files(phone)).toEqual(['mqdefault.jpg', 'hqdefault.jpg', 'sddefault.webp']);
    expect(files(artworkSources('abc', 'sm'))).toEqual([
      'sddefault.webp',
      'hqdefault.jpg',
      'mqdefault.jpg',
    ]);
    expect(phone[0].barred).toBe(false);
    expect(phoneArtworkSources('', 'sm')).toEqual([]);
  });
});

describe('backdropUrl / isMissingArtwork', () => {
  it('uses the small 16:9 file for backgrounds', () => {
    expect(backdropUrl('abc')).toBe('https://i.ytimg.com/vi/abc/mqdefault.jpg');
  });

  it('recognizes the 120px placeholder', () => {
    expect(isMissingArtwork(120)).toBe(true);
    expect(isMissingArtwork(320)).toBe(false);
  });
});

describe('cropFrame', () => {
  it('scales the picture by the crop and moves it by shares of the picture', () => {
    expect(cropFrame({ x: 640, y: 180, width: 320, squareY: 360 })).toEqual({
      width: '400%',
      x: '-50%',
      y: '-25%',
      squareY: '-50%',
    });
  });
});
