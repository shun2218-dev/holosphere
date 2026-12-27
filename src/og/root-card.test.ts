import { describe, expect, it } from 'vitest';

import { LOCALES } from '@/i18n/config';

import { ROOT_CARD_COPY, rootCardText } from './root-card';
import { rootCardResponse } from './root-card-route';
import { SHARE_CARD_CACHE_CONTROL } from './share-card';

describe('root share card', () => {
  it('has its words in every locale', () => {
    for (const locale of LOCALES) {
      const copy = ROOT_CARD_COPY[locale];
      expect(copy.headline.every((line) => line.length > 0)).toBe(true);
      expect(copy.sub.length).toBeGreaterThan(0);
    }
  });

  it('says it is an unofficial fan site in every locale', () => {
    expect(ROOT_CARD_COPY.ja.foot).toContain('非公式');
    expect(ROOT_CARD_COPY.en.foot.toLowerCase()).toContain('unofficial');
  });

  it('has an alt that says what the card says: the name, the headline, unofficial', () => {
    for (const locale of LOCALES) {
      const { alt, headline, foot } = ROOT_CARD_COPY[locale];
      expect(alt).toContain('HoloSphere');
      expect(alt).toContain(headline.join(locale === 'en' ? ' ' : ''));
      expect(alt).toContain(foot);
    }
  });

  it('subsets the font to every character the card draws', () => {
    for (const locale of LOCALES) {
      const text = rootCardText(locale);
      const copy = ROOT_CARD_COPY[locale];
      for (const part of ['HoloSphere', ...copy.headline, copy.sub, copy.foot, 'holosphere']) {
        expect(text).toContain(part);
      }
    }
  });

  it('is served as a PNG with an explicit, day-long CDN cache', async () => {
    const res = await rootCardResponse(Promise.resolve({ lang: 'ja' }));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('image/png');
    expect(res.headers.get('cache-control')).toBe(SHARE_CARD_CACHE_CONTROL);
    expect(SHARE_CARD_CACHE_CONTROL).toContain('s-maxage=86400');
  });

  it('is a 404 for a locale the site does not have', async () => {
    const res = await rootCardResponse(Promise.resolve({ lang: 'de' }));
    expect(res.status).toBe(404);
  });
});
