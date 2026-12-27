'use client';

import { useTransition } from 'react';

import { Icon } from '@/components/ui/Icon';
import type { Locale } from '@/i18n/config';

/**
 * An error page is a client component, so it can't read the server-only dictionary:
 * its few strings are here.
 */
const COPY: Record<Locale, { heading: string; body: readonly string[]; retry: string }> = {
  en: {
    heading: 'is having a moment',
    body: ['We couldn’t load the fandom data right now.', 'This is usually temporary.'],
    retry: 'Try again',
  },
  ja: {
    heading: 'は少し不調です',
    body: ['データを読み込めませんでした。', '一時的な不具合の可能性があります。'],
    retry: 'もう一度試す',
  },
};

export interface PageErrorProps {
  lang: Locale;
  /** Loads the page again. */
  onRetry: () => void | Promise<void>;
}

/**
 * A whole page failed (#528): `error.tsx`, and `global-error.tsx` when the layout did.
 * The same icon and red as `ErrorBand`, over the heading.
 */
export function PageError({ lang, onRetry }: PageErrorProps) {
  const copy = COPY[lang];
  const [retrying, startRetry] = useTransition();
  return (
    <main className="mx-auto flex min-h-[60vh] w-full max-w-[1280px] flex-1 flex-col items-center justify-center gap-4 px-5 py-12 text-center text-ink md:px-10">
      <Icon name="warning" size="xl" className="text-error forced-colors:text-[CanvasText]" />
      <h1 className="font-medium text-2xl tracking-tight">HoloSphere {copy.heading}</h1>
      <p className="max-w-md text-muted">
        {/* A line each, so no line ends in the middle of a word. */}
        {copy.body.map((sentence) => (
          <span key={sentence} className="block">
            {sentence}
          </span>
        ))}
      </p>
      <button
        type="button"
        onClick={() => {
          if (!retrying) startRetry(onRetry);
        }}
        aria-busy={retrying || undefined}
        className="mt-2 inline-flex min-h-12 items-center justify-center px-6 text-sm shadow-[inset_0_0_0_1px_rgb(255_255_255/0.5)] hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
      >
        <span className="relative">
          {copy.retry}
          <span
            aria-hidden="true"
            className="link-pending-ring"
            data-pending={retrying ? '' : undefined}
          />
        </span>
      </button>
    </main>
  );
}
