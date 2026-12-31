import type { Metadata } from 'next';
import { IBM_Plex_Sans_JP } from 'next/font/google';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';

import { NavCommitSignal, NavProgress } from '@/components/NavProgress/NavProgress';
import { SiteFooter } from '@/components/SiteFooter/SiteFooter';
import { NavBrand } from '@/components/SiteNav/NavBrand';
import { SiteNav } from '@/components/SiteNav/SiteNav';
import { TalentThemeGuard } from '@/components/TalentTheme/TalentTheme';
import { VIEWER_ZONE_SCRIPT } from '@/domain/viewer-time';
import { isLocale, LOCALES, localeAlternates } from '@/i18n/config';
import { getDictionary } from '@/i18n/get-dictionary';
import { JsonLd } from '@/seo/JsonLd';
import { buildSiteJsonLd } from '@/seo/json-ld';
import { defaultOgImage, defaultTwitterImage } from '@/seo/share-image';
import { getSiteUrl, SITE_NAME, TITLE_TEMPLATE } from '@/site';

import '../globals.css';

/*
 * The Japanese glyphs ship as unicode-range slices, so the browser fetches just the ones a
 * page uses. `preload: false` keeps it so (#674): Google's CSS names no subset for most
 * slices, so Next takes those after `latin` for Latin, and every page preloaded some 200 files.
 */
const plex = IBM_Plex_Sans_JP({
  variable: '--font-plex',
  weight: ['300', '400', '500'],
  subsets: ['latin'],
  preload: false,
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
    // Resolve relative metadata URLs (the default OG/Twitter cards, the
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
    // Brand-level OG/Twitter fields only, with no `og:url`: every page sets its own
    // cards through `pageMetadata` (`src/seo/page-metadata.ts`). This block, with the
    // site's default card, is left for pages that set none, such as the not-found
    // page. The card's `alt` is in the page's language, like every other page's (#439).
    openGraph: {
      type: 'website',
      siteName: SITE_NAME,
      locale: ogLocale,
      alternateLocale,
      images: [defaultOgImage(lang)],
    },
    twitter: {
      card: 'summary_large_image',
      images: [defaultTwitterImage(lang)],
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

  // The site (an unofficial publisher) and its song search, on every page, for
  // search and AI engines. Each page adds its own nodes (`src/seo/json-ld.ts`).
  const siteJsonLd = buildSiteJsonLd({
    siteUrl: getSiteUrl(),
    locale: lang,
    description: dict.meta.rootDescription,
    disclaimer: dict.meta.siteDisclaimer,
  });

  // The same line as the JSON-LD's publisher description: the site is unofficial (#445).
  const footerLabels = {
    disclaimer: dict.meta.siteDisclaimer,
    linksAria: dict.footer.linksAria,
    home: dict.nav.home,
    music: dict.nav.music,
    talents: dict.nav.talents,
    lives: dict.nav.lives,
    tags: dict.nav.tags,
  };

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
        <JsonLd data={siteJsonLd} />
        {/* The bar at the top while a page loads (#490). It reads no request data, so it
            is in the shell and hydrates with it, before any link can be clicked. The
            signal that ends it reads the query, so it has a boundary of its own, which
            renders nothing while it waits. */}
        <NavProgress />
        <Suspense fallback={null}>
          <NavCommitSignal />
        </Suspense>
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
                <div className="flex h-19 items-center justify-between gap-3">
                  <NavBrand lang={lang} homeLabel={dict.nav.home} />
                </div>
              </div>
            </header>
          }
        >
          {/* Switches off a talent's colours left by a page someone left before React
              hydrated it (#305). It reads the path too, and is in the nav's Suspense:
              a click on the nav hydrates that whole boundary first, guard included. */}
          <TalentThemeGuard />
          <SiteNav lang={lang} labels={dict.nav} />
        </Suspense>
        {children}
        {/* On the server, so every page's HTML says the site is unofficial. Only its
            language switch reads the path, in a Suspense boundary of its own. */}
        <SiteFooter lang={lang} labels={footerLabels} />
      </body>
    </html>
  );
}
