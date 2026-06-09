import type { Metadata } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import { notFound } from 'next/navigation';

import { SiteNav } from '@/components/SiteNav/SiteNav';
import { isLocale, LOCALES } from '@/i18n/config';
import { getDictionary } from '@/i18n/get-dictionary';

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
    title: dict.meta.rootTitle,
    description: dict.meta.rootDescription,
    alternates: {
      canonical: `/${lang}`,
      // hreflang map so search engines pair the two locale variants.
      languages: { en: '/en', ja: '/ja' },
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

  return (
    <html lang={lang} className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <SiteNav lang={lang} labels={dict.nav} />
        {children}
      </body>
    </html>
  );
}
