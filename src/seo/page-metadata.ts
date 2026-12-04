import type { Metadata } from 'next';

import { type Locale, localeAlternates } from '@/i18n/config';
import { SITE_NAME, TITLE_TEMPLATE } from '@/site';

import { defaultOgImage, defaultTwitterImage, SHARE_CARD_SIZE } from './share-image';

export interface PageMetadataInput {
  locale: Locale;
  /** The path after the locale (`''` for home, `/talents/pekora`), already encoded. */
  path: string;
  /** The page's own title. The layout's template adds the site name to `<title>`. */
  title: string;
  /** True for a title that already names the site (home): no template. */
  absoluteTitle?: boolean;
  description: string;
  /** The page's own card. Without one, the site's default card. */
  image?: { url: string; alt: string };
  /** `alt` for the default card: the site's title in the page's language. */
  defaultImageAlt: string;
}

const OG_LOCALE: Record<Locale, string> = { ja: 'ja_JP', en: 'en_US' };

/** The title as `<title>` shows it, for the social cards, which no template reaches. */
export function fullTitle(title: string, absolute = false): string {
  return absolute ? title : TITLE_TEMPLATE.replace('%s', title);
}

/**
 * One page's metadata: title, description, canonical and hreflang (ja, en,
 * x-default), and the Open Graph and X cards with the page's own URL.
 *
 * `openGraph` is written in full because Next replaces it as a whole when a page
 * sets it: what the layout set (site name, locale) would otherwise be lost.
 */
export function pageMetadata({
  locale,
  path,
  title,
  absoluteTitle = false,
  description,
  image,
  defaultImageAlt,
}: PageMetadataInput): Metadata {
  const shown = fullTitle(title, absoluteTitle);
  const own = image && { url: image.url, ...SHARE_CARD_SIZE, alt: image.alt };
  const ogImage = own ?? defaultOgImage(locale, defaultImageAlt);
  const twitterImage = own ?? defaultTwitterImage(locale, defaultImageAlt);
  return {
    title: absoluteTitle ? { absolute: title } : title,
    description,
    alternates: localeAlternates(locale, path),
    openGraph: {
      type: 'website',
      siteName: SITE_NAME,
      locale: OG_LOCALE[locale],
      alternateLocale: Object.entries(OG_LOCALE)
        .filter(([other]) => other !== locale)
        .map(([, value]) => value),
      url: `/${locale}${path}`,
      title: shown,
      description,
      images: [ogImage],
    },
    twitter: {
      card: 'summary_large_image',
      title: shown,
      description,
      images: [twitterImage],
    },
  };
}
