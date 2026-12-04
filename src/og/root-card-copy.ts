import type { Locale } from '@/i18n/config';

/**
 * The words on the site's default share card, and its `alt`, by locale (#439).
 * Not in the dictionaries: they are part of the picture. Kept apart from
 * `root-card.tsx` (which pulls in `next/og`) so page metadata can read the `alt`.
 *
 * The `alt` says what the picture says: the logo, the headline, and that this is an
 * unofficial fan site.
 */
export interface RootCardCopy {
  headline: [string, string];
  sub: string;
  foot: string;
  alt: string;
}

export const ROOT_CARD_COPY: Record<Locale, RootCardCopy> = {
  ja: {
    headline: ['タレントの歌と数字を、', 'ひとつの場所で。'],
    sub: '楽曲・再生数の伸び・コラボ・記念日',
    foot: 'ファンが作る非公式のサイト',
    alt: 'HoloSphere のロゴと「タレントの歌と数字を、ひとつの場所で。」の文字。ファンが作る非公式のサイト',
  },
  en: {
    headline: ['Talents’ songs and stats,', 'all in one place.'],
    sub: 'Songs · View growth · Collabs · Anniversaries',
    foot: 'An unofficial site made by fans',
    alt: 'The HoloSphere logo and “Talents’ songs and stats, all in one place.” An unofficial site made by fans',
  },
};

/** The default card's `alt` in `locale`. */
export function rootCardAlt(locale: Locale): string {
  return ROOT_CARD_COPY[locale].alt;
}
