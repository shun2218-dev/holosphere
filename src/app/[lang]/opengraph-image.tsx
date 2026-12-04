import { DEFAULT_LOCALE, isLocale } from '@/i18n/config';
import { ROOT_OG_ALT, ROOT_OG_CONTENT_TYPE, ROOT_OG_SIZE, renderRootOgImage } from '@/og/root-card';

/**
 * The default share card (`/{lang}/opengraph-image`), in the page's language. Pages
 * without a card of their own point here (talents and songs draw their own).
 */
export const alt = ROOT_OG_ALT;
export const size = ROOT_OG_SIZE;
export const contentType = ROOT_OG_CONTENT_TYPE;

export default async function Image({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  return renderRootOgImage(isLocale(lang) ? lang : DEFAULT_LOCALE);
}
