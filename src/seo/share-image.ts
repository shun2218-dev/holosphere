import type { Locale } from '@/i18n/config';
import { rootCardAlt } from '@/og/root-card-copy';

/**
 * The site's default share card, in one place. Pages that have no card of their own
 * (everything but a talent and a song) point here.
 *
 * The card is drawn by `src/og/root-card.tsx` and served by two Route Handlers,
 * `src/app/[lang]/opengraph-image/route.ts` and `twitter-image/route.ts` (#439).
 * They are not Next's file convention, so Next adds them to no page: every page
 * names them here, with an `alt` in its own language, and the `[lang]` layout does
 * the same for pages without their own metadata (not-found).
 *
 * If social sites must fetch a changed card again, add a version query to the two
 * URLs below. Nothing else names them.
 */
export const SHARE_CARD_SIZE = { width: 1200, height: 630 } as const;

/**
 * The `openGraph.images` entry for the default card. Relative: `metadataBase`
 * resolves it. The `alt` describes the card, in `locale` (`src/og/root-card-copy.ts`).
 */
export function defaultOgImage(locale: Locale) {
  const alt = rootCardAlt(locale);
  return { url: `/${locale}/opengraph-image`, ...SHARE_CARD_SIZE, type: 'image/png', alt };
}

/** The `twitter.images` entry for the default card. */
export function defaultTwitterImage(locale: Locale) {
  const alt = rootCardAlt(locale);
  return { url: `/${locale}/twitter-image`, ...SHARE_CARD_SIZE, type: 'image/png', alt };
}
