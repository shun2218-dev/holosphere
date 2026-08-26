import type { Metadata } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';

import { NavBrand } from '@/components/SiteNav/NavBrand';
import { SiteNav } from '@/components/SiteNav/SiteNav';
import { isLocale, LOCALES, localeAlternates } from '@/i18n/config';
import { getDictionary } from '@/i18n/get-dictionary';
import { buildWebsiteJsonLd, serializeJsonLd } from '@/seo/json-ld';
import { getSiteUrl, SITE_NAME, TITLE_TEMPLATE } from '@/site';

import '../globals.css';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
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
  // An unsupported `[lang]` (anything the proxy didn't route to en/ja) 404s
  // instead of rendering an untranslated shell.
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);

  // `WebSite` structured data for search/AI engines — emitted as a standard
  // `application/ld+json` script (the Next-recommended way to ship JSON-LD).
  const websiteJsonLd = buildWebsiteJsonLd({
    siteUrl: getSiteUrl(),
    locale: lang,
    description: dict.meta.rootDescription,
  });

  /*
   * `data-theme="dark"` pins the sashigane tokens to their dark values. This site
   * is dark-only and has no light design; without the attribute the tokens follow
   * `prefers-color-scheme`, so on a machine set to light every migrated surface
   * inverts while the call sites still holding raw values do not.
   */
  return (
    <html
      lang={lang}
      data-theme="dark"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {/* JSON-LD must be inline; the payload is escaped by serializeJsonLd. */}
        <script
          type="application/ld+json"
          // biome-ignore lint/security/noDangerouslySetInnerHtml: required for inline JSON-LD; payload escaped by serializeJsonLd.
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(websiteJsonLd) }}
        />
        {/* SiteNav reads `usePathname()` — request-time data. Routes prerendered
            with concrete params resolve it at build time, but the on-demand
            talent pages (no `generateStaticParams`) prerender only a fallback
            shell, and Cache Components requires request-bound work to sit under
            a Suspense boundary there. The fallback mirrors the nav's frame so
            the shell doesn't shift when it resolves. */}
        <Suspense
          fallback={
            <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0b0b14]/80 backdrop-blur">
              <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
                <div className="flex items-center justify-between gap-3 py-3">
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
