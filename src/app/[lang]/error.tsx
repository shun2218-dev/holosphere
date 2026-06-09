'use client';

import { usePathname } from 'next/navigation';

import { DEFAULT_LOCALE, isLocale, type Locale } from '@/i18n/config';

/**
 * Route-level error boundary for the dashboard.
 *
 * With Cache Components, a serverless cache-miss re-runs the DB reads at request
 * time; a transient Postgres outage would otherwise surface as an unstyled
 * crash. This degrades gracefully and offers a retry (`reset` re-renders the
 * segment, re-attempting the data fetch).
 *
 * As a client `error.tsx`, this can't reach the server-only dictionary, so its
 * few strings live inline keyed by locale (the same inline-default pattern the
 * other client components use). Locale comes from the URL, so it matches the
 * surrounding `<html lang>`.
 */
const COPY: Record<Locale, { heading: string; body: string; retry: string }> = {
  en: {
    heading: 'is having a moment',
    body: 'We couldn’t load the fandom data right now. This is usually temporary.',
    retry: 'Try again',
  },
  ja: {
    heading: 'は少し不調です',
    body: 'ファンダムデータを読み込めませんでした。通常は一時的なものです。',
    retry: 'もう一度試す',
  },
};

export default function ErrorBoundary({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const pathname = usePathname();
  const seg = pathname.split('/')[1] ?? '';
  const copy = COPY[isLocale(seg) ? seg : DEFAULT_LOCALE];

  return (
    <main className="mx-auto flex min-h-[60vh] w-full max-w-6xl flex-1 flex-col items-center justify-center gap-4 bg-[#0b0b14] px-6 py-12 text-center text-white">
      <h1 className="text-2xl font-bold tracking-tight">
        Holo<span className="text-fuchsia-400">Sphere</span> {copy.heading}
      </h1>
      <p className="max-w-md text-white/60">{copy.body}</p>
      <button
        type="button"
        onClick={reset}
        className="rounded-full border border-white/20 bg-white/[0.06] px-5 py-2 text-sm font-medium transition hover:bg-white/[0.12]"
      >
        {copy.retry}
      </button>
    </main>
  );
}
