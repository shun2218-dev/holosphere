'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { DEFAULT_LOCALE, isLocale, type Locale } from '@/i18n/config';

/**
 * Shown inside the layout when a page calls `notFound()`. Next's built-in 404
 * follows the OS colour scheme, so on a light-mode machine it was a white page.
 *
 * `not-found` receives no params, so the locale comes from the URL and the few
 * strings live inline, like `error.tsx`.
 */
const COPY: Record<Locale, { heading: string; home: string }> = {
  en: { heading: 'This page could not be found.', home: 'Back to home' },
  ja: { heading: 'ページが見つかりません。', home: 'ホームへ戻る' },
};

export default function NotFound() {
  const seg = usePathname().split('/')[1] ?? '';
  const lang = isLocale(seg) ? seg : DEFAULT_LOCALE;
  const copy = COPY[lang];

  return (
    <main className="mx-auto flex w-full max-w-[1280px] flex-1 flex-col items-start gap-6 px-5 py-16 md:px-10">
      <h1 className="font-light text-4xl leading-tight tracking-[-0.03em]">{copy.heading}</h1>
      <Link
        href={`/${lang}`}
        className="inline-flex min-h-12 items-center rounded-control bg-accent px-6 font-medium text-on-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-4"
      >
        {copy.home}
      </Link>
    </main>
  );
}
