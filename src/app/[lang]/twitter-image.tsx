import { DEFAULT_LOCALE, isLocale } from '@/i18n/config';
import { ROOT_OG_ALT, ROOT_OG_CONTENT_TYPE, ROOT_OG_SIZE, renderRootOgImage } from '@/og/root-card';

/**
 * The default `summary_large_image` card (`/{lang}/twitter-image`). The same card
 * as the Open Graph image, so X unfurls the site the same way.
 */
export const alt = ROOT_OG_ALT;
export const size = ROOT_OG_SIZE;
export const contentType = ROOT_OG_CONTENT_TYPE;

export default async function Image({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  return renderRootOgImage(isLocale(lang) ? lang : DEFAULT_LOCALE);
}
