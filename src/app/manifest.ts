import type { MetadataRoute } from 'next';

import { BRAND_NAVY } from '@/brand/mark';
import { DEFAULT_LOCALE } from '@/i18n/config';
import { getDictionary } from '@/i18n/get-dictionary';
import { SITE_NAME } from '@/site';

/**
 * The web manifest, `/manifest.webmanifest` (#454). Next links it from every page.
 *
 * `display: 'browser'`, as the owner chose: added to a home screen, the site keeps
 * the browser's address bar and tabs, so it stays a website, not an app window.
 * The colours are the site's navy; the icons are logo B, built from
 * `src/brand/icons/` by `scripts/brand/build-icons.mjs` into `public/`. The
 * description is the home page's, in the default locale.
 */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const dict = await getDictionary(DEFAULT_LOCALE);
  return {
    name: SITE_NAME,
    short_name: SITE_NAME,
    description: dict.meta.rootDescription,
    lang: DEFAULT_LOCALE,
    start_url: '/',
    display: 'browser',
    theme_color: BRAND_NAVY,
    background_color: BRAND_NAVY,
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
