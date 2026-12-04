'use client';

import { useMemo, useSyncExternalStore } from 'react';

import { type ViewerZone, viewerZone } from '@/domain/viewer-time';
import type { Locale } from '@/i18n/config';

const never = () => () => {};

function browserTimeZone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? null;
  } catch {
    return null;
  }
}

/**
 * The viewer's time zone on the English site (#431), or null.
 *
 * It is null on the server and while React hydrates, so the first HTML (and the cached
 * pages it comes from) stays in Japan time and matches what the browser hydrates. It is
 * also null on the Japanese site, which stays in Japan time, and for a viewer whose
 * clock reads the same as Japan's.
 *
 * `override` is for stories and tests: a time zone to use instead of the browser's
 * (null for none). Left out, the browser's is used.
 */
export function useViewerZone(locale: Locale, override?: string | null): ViewerZone | null {
  const detected = useSyncExternalStore(never, browserTimeZone, () => null);
  const timeZone = override === undefined ? detected : override;
  // `new Date()` only once there is a zone: never on the server, nor while hydrating.
  return useMemo(
    () => (locale === 'en' && timeZone ? viewerZone(timeZone, new Date()) : null),
    [locale, timeZone],
  );
}
