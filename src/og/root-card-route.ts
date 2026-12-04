import { isLocale, LOCALES } from '@/i18n/config';

import { renderRootOgImage } from './root-card';

/**
 * Shared by the default share card's two addresses, `/{lang}/opengraph-image` and
 * `/{lang}/twitter-image` (#439). They are plain Route Handlers, not Next's
 * `opengraph-image` file convention: the convention's `alt` is one fixed string and
 * it overrides whatever a layout names, so a Japanese page would get an English
 * `og:image:alt`. Pages name the card themselves, with an `alt` in their language
 * (`src/seo/share-image.ts`, and the `[lang]` layout for pages such as not-found).
 */
export function rootCardParams() {
  return LOCALES.map((lang) => ({ lang }));
}

/** The card for the `[lang]` segment, or a 404 for a locale the site doesn't have. */
export async function rootCardResponse(params: Promise<{ lang: string }>): Promise<Response> {
  const { lang } = await params;
  if (!isLocale(lang)) return new Response('Not found', { status: 404 });
  return renderRootOgImage(lang);
}
