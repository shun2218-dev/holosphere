import { describe, expect, it } from 'vitest';

import { LOCALES } from '@/i18n/config';

import { ROOT_CARD_COPY, rootCardText } from './root-card';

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

  it('subsets the font to every character the card draws', () => {
    for (const locale of LOCALES) {
      const text = rootCardText(locale);
      const copy = ROOT_CARD_COPY[locale];
      for (const part of ['HoloSphere', ...copy.headline, copy.sub, copy.foot, 'holosphere']) {
        expect(text).toContain(part);
      }
    }
  });
});
