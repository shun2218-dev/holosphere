'use client';

import { IBM_Plex_Sans_JP } from 'next/font/google';
import { useSyncExternalStore } from 'react';

import { PageError } from '@/components/PageError/PageError';
import { Logo } from '@/components/ui/Logo';
import { DEFAULT_LOCALE, isLocale } from '@/i18n/config';
import { SITE_NAME } from '@/site';

import './globals.css';

/** The same options as the layout, which this page replaces; `font.test.ts` checks them. */
const plex = IBM_Plex_Sans_JP({
  variable: '--font-plex',
  weight: ['300', '400', '500'],
  subsets: ['latin'],
  preload: false,
});

/** Never settles, so the button shows that it is trying again until the page is replaced. */
const reload = () => {
  window.location.reload();
  return new Promise<void>(() => {});
};

const never = () => () => {};

/** Reads the address itself: this page is outside the router, so `usePathname` is empty. */
const langOfAddress = () => {
  const seg = window.location.pathname.split('/')[1] ?? '';
  return isLocale(seg) ? seg : DEFAULT_LOCALE;
};

/**
 * Shown when the root layout itself fails (#528), in place of Next's own page. It has
 * its own `<html>`, styles and font. For the same reason as above, Next's `retry` can't
 * fetch the page again here, so the button reloads it, and the logo is a plain link.
 */
export default function GlobalError() {
  const lang = useSyncExternalStore(never, langOfAddress, () => DEFAULT_LOCALE);
  return (
    <html lang={lang} className={`${plex.variable} h-full antialiased`}>
      <body className="relative isolate flex min-h-full flex-col">
        <title>{SITE_NAME}</title>
        <header className="mx-auto w-full max-w-[1280px] px-5 py-4 md:px-10">
          <a href={`/${lang}`} className="focus-box inline-flex before:rounded-label">
            <Logo className="text-[18px]" />
          </a>
        </header>
        <PageError lang={lang} onRetry={reload} />
      </body>
    </html>
  );
}
