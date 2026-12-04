import { describe, expect, it } from 'vitest';

import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { fullTitle, pageMetadata } from './page-metadata';

describe('pageMetadata', () => {
  const meta = pageMetadata({
    locale: 'ja',
    path: '/talents/pekora',
    title: '兎田ぺこら',
    description: 'desc',
    defaultImageAlt: ja.meta.rootTitle,
  });

  it('is canonical to itself, with ja, en and x-default (= en)', () => {
    expect(meta.alternates).toEqual({
      canonical: '/ja/talents/pekora',
      languages: {
        en: '/en/talents/pekora',
        ja: '/ja/talents/pekora',
        'x-default': '/en/talents/pekora',
      },
    });
  });

  it('gives the cards the same title as <title>, and the page its own URL', () => {
    expect(meta.title).toBe('兎田ぺこら');
    expect(meta.openGraph).toMatchObject({
      type: 'website',
      siteName: 'HoloSphere',
      locale: 'ja_JP',
      alternateLocale: ['en_US'],
      url: '/ja/talents/pekora',
      title: '兎田ぺこら — HoloSphere',
      description: 'desc',
    });
    expect(meta.twitter).toMatchObject({
      card: 'summary_large_image',
      title: '兎田ぺこら — HoloSphere',
      description: 'desc',
    });
  });

  it('uses the default card, with alt text in the page language', () => {
    expect(meta.openGraph?.images).toEqual([
      {
        url: '/ja/opengraph-image',
        width: 1200,
        height: 630,
        type: 'image/png',
        alt: ja.meta.rootTitle,
      },
    ]);
    expect(meta.twitter?.images).toEqual([
      {
        url: '/ja/twitter-image',
        width: 1200,
        height: 630,
        type: 'image/png',
        alt: ja.meta.rootTitle,
      },
    ]);
  });

  it("uses the page's own card when it has one, on both cards", () => {
    const own = pageMetadata({
      locale: 'en',
      path: '/music/songs/idol',
      title: 'Idol',
      description: 'd',
      image: { url: '/api/og/song?title=Idol', alt: 'Idol — HoloSphere' },
      defaultImageAlt: en.meta.rootTitle,
    });
    const card = {
      url: '/api/og/song?title=Idol',
      width: 1200,
      height: 630,
      alt: 'Idol — HoloSphere',
    };
    expect(own.openGraph?.images).toEqual([card]);
    expect(own.twitter?.images).toEqual([card]);
    expect(own.openGraph).toMatchObject({ locale: 'en_US', alternateLocale: ['ja_JP'] });
  });

  it('keeps a title that already names the site as it is (home)', () => {
    const home = pageMetadata({
      locale: 'en',
      path: '',
      title: en.meta.rootTitle,
      absoluteTitle: true,
      description: en.meta.rootDescription,
      defaultImageAlt: en.meta.rootTitle,
    });
    expect(home.title).toEqual({ absolute: en.meta.rootTitle });
    expect(home.openGraph).toMatchObject({ url: '/en', title: en.meta.rootTitle });
    expect(home.alternates?.canonical).toBe('/en');
  });
});

describe('fullTitle', () => {
  it('brands a page title the way the layout template does', () => {
    expect(fullTitle('楽曲')).toBe('楽曲 — HoloSphere');
    expect(fullTitle('HoloSphere — x', true)).toBe('HoloSphere — x');
  });
});

describe('the meta copy', () => {
  it('fills every placeholder the pages pass, in both languages', () => {
    for (const dict of [ja, en]) {
      expect(dict.meta.talentDescription).toContain('{name}');
      expect(dict.meta.talentDescription).toContain('{affiliation}');
      expect(dict.meta.talentMusicDescription).toContain('{counts}');
      expect(dict.meta.talentMusicCountsBoth).toContain('{covers}');
      expect(dict.meta.talentMusicCountsBoth).toContain('{originals}');
      expect(dict.meta.tagDescription).toContain('{tag}');
    }
  });

  it('no longer describes views the site does not have', () => {
    for (const dict of [ja, en]) {
      expect(dict.meta.rootDescription).not.toMatch(/軌道|orbit/i);
      expect(dict.meta.talentDescription).not.toMatch(/内訳|content mix/);
    }
  });
});
