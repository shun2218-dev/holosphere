import type { Metadata } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';

import { SiteNav } from '@/components/SiteNav/SiteNav';
import { isLocale, LOCALES, localeAlternates } from '@/i18n/config';
import { getDictionary } from '@/i18n/get-dictionary';
import { getSiteUrl } from '@/site';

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
  return {
    // Resolve relative metadata URLs (notably the per-talent OG image) against the
    // absolute site origin so crawlers fetch them correctly.
    metadataBase: new URL(getSiteUrl()),
    title: dict.meta.rootTitle,
    description: dict.meta.rootDescription,
    // Self-canonical + hreflang map (en, ja, x-default) so search engines pair
    // the locale variants.
    alternates: localeAlternates(lang),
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

  return (
    <html lang={lang} className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        {/* SiteNav reads `usePathname()` — request-time data. Routes prerendered
            with concrete params resolve it at build time, but the on-demand
            talent pages (no `generateStaticParams`) prerender only a fallback
            shell, and Cache Components requires request-bound work to sit under
            a Suspense boundary there. The fallback mirrors the nav's frame so
            the shell doesn't shift when it resolves. */}
        <Suspense
          fallback={
            <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0b0b14]/80 backdrop-blur">
              <div className="mx-auto flex w-full max-w-6xl items-center gap-3 px-4 py-3 sm:gap-6 sm:px-6">
                <span className="text-sm font-bold tracking-tight text-white">
                  Holo<span className="text-fuchsia-400">Sphere</span>
                </span>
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
