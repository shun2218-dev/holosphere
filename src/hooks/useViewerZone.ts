'use client';

import { useMemo, useSyncExternalStore } from 'react';

import { offsetMinutes, type ViewerZone, viewerZone } from '@/domain/viewer-time';
import type { Locale } from '@/i18n/config';

const never = () => () => {};

function browserTimeZone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? null;
  } catch {
    return null;
  }
}

/** How often an open page checks the viewer's offset again. */
export const OFFSET_CHECK_MS = 60 * 60 * 1000;

/**
 * Tells React to check the offset again: every hour, and when the tab comes back into
 * view. A page left open across a daylight saving change then moves to the new offset
 * (#449 review).
 */
function subscribeToClock(onChange: () => void) {
  const timer = setInterval(onChange, OFFSET_CHECK_MS);
  const onVisible = () => {
    if (document.visibilityState === 'visible') onChange();
  };
  document.addEventListener('visibilitychange', onVisible);
  return () => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisible);
  };
}

/** The zone's offset now, or null when it can't be read. */
function offsetNow(timeZone: string): number | null {
  try {
    return offsetMinutes(timeZone, new Date());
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
 * clock reads the same as Japan's. Its offset is checked again every hour and when the
 * tab comes back into view.
 *
 * `override` is for stories and tests: a time zone to use instead of the browser's
 * (null for none). Left out, the browser's is used.
 */
export function useViewerZone(locale: Locale, override?: string | null): ViewerZone | null {
  const detected = useSyncExternalStore(never, browserTimeZone, () => null);
  const timeZone = locale === 'en' ? (override === undefined ? detected : override) : null;
  // A number, so React re-renders only when the offset actually changes. `new Date()`
  // is read only once there is a zone: never on the server, nor while hydrating.
  const offset = useSyncExternalStore(
    timeZone ? subscribeToClock : never,
    () => (timeZone ? offsetNow(timeZone) : null),
    () => null,
  );
  return useMemo(
    () => (timeZone && offset !== null ? viewerZone(timeZone, new Date()) : null),
    // `offset` is what changes across daylight saving time; the name stays the same.
    [timeZone, offset],
  );
}
