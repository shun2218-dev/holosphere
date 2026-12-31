'use client';

import { useEffect, useRef, useState, useTransition } from 'react';

import { Icon } from '@/components/ui/Icon';
import { StatusMessage } from '@/components/ui/StatusMessage';
import type { Locale } from '@/i18n/config';

/**
 * An error page is a client component, so it can't read the server-only dictionary:
 * its few strings are here.
 */
const COPY: Record<Locale, { heading: string; body: readonly string[]; retry: string }> = {
  en: {
    heading: 'This page couldn’t be shown',
    body: ['We couldn’t load the fandom data right now.', 'This is usually temporary.'],
    retry: 'Try again',
  },
  ja: {
    heading: 'ページを表示できませんでした',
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
 * Where the button was last pressed. When the retry fails too, Next puts a new
 * `PageError` in place of this one, so it can't be kept in the component's state.
 */
let retriedAt: string | null = null;

/** How long the text is held back, so a screen reader knows the area before it changes. */
const SAY_AFTER_MS = 100;

/**
 * A whole page failed (#528): `error.tsx`, and `global-error.tsx` when the layout did.
 * The same icon and red as `ErrorBand`, over the heading. Every failure is read out, a
 * retry's too, and the focus goes back to the button that was pressed.
 */
export function PageError({ lang, onRetry }: PageErrorProps) {
  const copy = COPY[lang];
  const [retrying, startRetry] = useTransition();
  const button = useRef<HTMLButtonElement>(null);
  const [turn, setTurn] = useState(0);
  const [said, setSaid] = useState(false);

  // The pressed button went away with the old component, and the focus with it.
  // Before the effect below, which forgets the press once a retry has ended.
  useEffect(() => {
    const again = retriedAt === window.location.href;
    if (again && document.activeElement === document.body) {
      button.current?.focus({ preventScroll: true });
    }
  }, []);

  // For a new component after a failed retry, and for one that stayed.
  useEffect(() => {
    setSaid(false);
    if (retrying) return;
    retriedAt = null;
    const timer = setTimeout(() => {
      setTurn((count) => count + 1);
      setSaid(true);
    }, SAY_AFTER_MS);
    return () => clearTimeout(timer);
  }, [retrying]);

  return (
    <main className="mx-auto flex min-h-[60vh] w-full max-w-[1280px] flex-1 flex-col items-center justify-center gap-4 px-5 py-12 text-center text-ink md:px-10">
      <Icon name="warning" size="xl" className="text-error forced-colors:text-[CanvasText]" />
      <h1 className="font-medium text-2xl tracking-tight">{copy.heading}</h1>
      <StatusMessage turn={turn} busy={!said}>
        <p className="max-w-md text-muted">
          {/* A line each, so no line ends in the middle of a word. */}
          {copy.body.map((sentence) => (
            <span key={sentence} className="block">
              {sentence}
            </span>
          ))}
        </p>
      </StatusMessage>
      <button
        ref={button}
        type="button"
        onClick={() => {
          if (retrying) return;
          retriedAt = window.location.href;
          startRetry(onRetry);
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
