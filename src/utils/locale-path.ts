import { LOCALES, type Locale } from '@/i18n/config';

/**
 * Swap the leading locale segment of a path, or prefix one if it's absent.
 * `/en/analytics` + `ja` → `/ja/analytics`; `/analytics` + `en` → `/en/analytics`;
 * `/` + `en` → `/en`. Pure — safe to import anywhere.
 */
export function withLocale(pathname: string, locale: Locale): string {
  const segments = pathname.split('/');
  if (segments[1] && (LOCALES as readonly string[]).includes(segments[1])) {
    segments[1] = locale;
    return segments.join('/') || `/${locale}`;
  }
  return `/${locale}${pathname === '/' ? '' : pathname}`;
}

/**
 * Persist the chosen locale in the `NEXT_LOCALE` cookie the proxy reads, so a
 * later bare-path visit resolves here. Client-only — touches `document.cookie`.
 */
export function setLocaleCookie(locale: Locale): void {
  // biome-ignore lint/suspicious/noDocumentCookie: a single non-sensitive preference cookie; document.cookie is sync and universally supported, unlike the partially-supported async Cookie Store API.
  document.cookie = `NEXT_LOCALE=${locale}; path=/; max-age=31536000; samesite=lax`;
}
