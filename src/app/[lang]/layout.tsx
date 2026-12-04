import type { Metadata } from 'next';
import { IBM_Plex_Sans_JP } from 'next/font/google';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';

import { NavBrand } from '@/components/SiteNav/NavBrand';
import { SiteNav } from '@/components/SiteNav/SiteNav';
import { VIEWER_ZONE_SCRIPT } from '@/domain/viewer-time';
import { isLocale, LOCALES, localeAlternates } from '@/i18n/config';
import { getDictionary } from '@/i18n/get-dictionary';
import { buildWebsiteJsonLd, serializeJsonLd } from '@/seo/json-ld';
import { getSiteUrl, SITE_NAME, TITLE_TEMPLATE } from '@/site';

import '../globals.css';

/*
 * `subsets` only picks what is preloaded. The Japanese glyphs ship as
 * unicode-range slices, so the browser fetches just the ones a page uses.
 */
const plex = IBM_Plex_Sans_JP({
  variable: '--font-plex',
  weight: ['300', '400', '500'],
  subsets: ['latin'],
});

interface LangParams {
  params: Promise<{ lang: string }>;
}

/**
 * Prerender every supported locale at build time. With `cacheComponents`, this
 * turns `/en` and `/ja` into static shells; the dataset reads stay behind the
 * shared `use cache` layer, so a second locale adds no database load.
 */
export function generateStaticParams() {
  return LOCALES.map((lang) => ({ lang }));
}

export async function generateMetadata({ params }: LangParams): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  const dict = await getDictionary(lang);
  const ogLocale = lang === 'ja' ? 'ja_JP' : 'en_US';
  const alternateLocale = lang === 'ja' ? 'en_US' : 'ja_JP';
  return {
    // Resolve relative metadata URLs (the file-based OG/Twitter cards, the
    // per-talent milestone image) against the absolute site origin so crawlers
    // fetch them correctly.
    metadataBase: new URL(getSiteUrl()),
    applicationName: SITE_NAME,
    // `default` is the home title; child segments supply a bare segment title and
    // the template brands it (e.g. `Analytics` → `Analytics — HoloSphere`).
    title: { default: dict.meta.rootTitle, template: TITLE_TEMPLATE },
    description: dict.meta.rootDescription,
    keywords: [
      'Hololive',
      'hololive production',
      'VTuber',
      'VTuber analytics',
      'stream analytics',
      'collaboration network',
      'HoloSphere',
      'ホロライブ',
    ],
    authors: [{ name: SITE_NAME }],
    creator: SITE_NAME,
    publisher: SITE_NAME,
    // Self-canonical + hreflang map (en, ja, x-default) so search engines pair
    // the locale variants.
    alternates: localeAlternates(lang),
    formatDetection: { telephone: false, email: false, address: false },
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        'max-image-preview': 'large',
        'max-snippet': -1,
        'max-video-preview': -1,
      },
    },
    appleWebApp: { capable: true, title: SITE_NAME, statusBarStyle: 'black-translucent' },
    // Brand-level OG/Twitter fields only — `og:title`/`og:description` are left to
    // Next's automatic fallback to each page's `title`/`description`, and the image
    // comes from the file-based `opengraph-image`/`twitter-image` cards. A page that
    // needs a bespoke card (the talent pages) redefines `openGraph.images`; pages
    // that don't (home, analytics) inherit this block and the root card.
    openGraph: {
      type: 'website',
      siteName: SITE_NAME,
      locale: ogLocale,
      alternateLocale,
    },
    twitter: {
      card: 'summary_large_image',
    },
  };
}

export default async function RootLayout({
  children,
  params,
}: Readonly<{ children: React.ReactNode } & LangParams>) {
  const { lang } = await params;
  // `next.config.ts` sends an unsupported `[lang]` to the 404 page before it gets
  // here. This is only a backstop, and it returns a 500, not a 404: Next renders
  // `not-found.tsx` inside this layout, which throws again (#316).
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);

  // `WebSite` structured data for search/AI engines — emitted as a standard
  // `application/ld+json` script (the Next-recommended way to ship JSON-LD).
  const websiteJsonLd = buildWebsiteJsonLd({
    siteUrl: getSiteUrl(),
    locale: lang,
    description: dict.meta.rootDescription,
  });

  return (
    // The head script may add `data-viewer-zone` before React hydrates (#431).
    <html lang={lang} className={`${plex.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        {/* Marks a viewer whose clock differs from Japan's, before the first paint, so
            the English pages keep room for their time only then. The HTML stays the
            same for everyone (Next's "Preventing Flash" guide). */}
        <script
          // biome-ignore lint/security/noDangerouslySetInnerHtml: a fixed string from our own code, no user input.
          dangerouslySetInnerHTML={{ __html: VIEWER_ZONE_SCRIPT }}
        />
      </head>
      <body className="relative isolate flex min-h-full flex-col">
        {/* JSON-LD must be inline; the payload is escaped by serializeJsonLd. */}
        <script
          type="application/ld+json"
          // biome-ignore lint/security/noDangerouslySetInnerHtml: required for inline JSON-LD; payload escaped by serializeJsonLd.
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(websiteJsonLd) }}
        />
        {/* SiteNav reads `usePathname()` — request-time data. Routes prerendered
            with concrete params resolve it at build time, but a route whose
            params are only known at request time prerenders a fallback shell,
            and Cache Components requires request-bound work to sit under a
            Suspense boundary there. The fallback mirrors the nav's frame so
            the shell doesn't shift when it resolves. */}
        <Suspense
          fallback={
            <header className="relative z-40">
              <div className="mx-auto w-full max-w-[1280px] px-5 md:px-10">
                <div className="flex items-center justify-between gap-3 py-4">
                  <NavBrand lang={lang} homeLabel={dict.nav.home} />
                </div>
              </div>
            </header>
          }
        >
          <SiteNav lang={lang} labels={dict.nav} />
        </Suspense>
        {children}
      </body>
    </html>
  );
}
