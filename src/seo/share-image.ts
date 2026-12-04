import type { Locale } from '@/i18n/config';

/**
 * The site's default share card, in one place. Pages that have no card of their own
 * (everything but a talent and a song) point here.
 *
 * It is the file-convention card (`src/app/[lang]/opengraph-image.tsx` and
 * `twitter-image.tsx`, drawn by `src/og/root-card.tsx`). Next adds those to a page's
 * metadata only while the page sets no `openGraph` of its own, and every page now
 * sets one (for `og:url`), so the URLs are named here.
 *
 * For #439 (the new logo and card): draw the new card in `root-card.tsx`. If social
 * sites must fetch it again, add a version query to the two URLs below. Nothing
 * else names them.
 */
export const SHARE_CARD_SIZE = { width: 1200, height: 630 } as const;

/** The `openGraph.images` entry for the default card. Relative: `metadataBase` resolves it. */
export function defaultOgImage(locale: Locale, alt: string) {
  return { url: `/${locale}/opengraph-image`, ...SHARE_CARD_SIZE, type: 'image/png', alt };
}

/** The `twitter.images` entry for the default card. */
export function defaultTwitterImage(locale: Locale, alt: string) {
  return { url: `/${locale}/twitter-image`, ...SHARE_CARD_SIZE, type: 'image/png', alt };
}
