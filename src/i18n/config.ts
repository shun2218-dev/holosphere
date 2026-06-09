/**
 * Locale configuration — the single source of truth for which languages the app
 * supports. Kept dependency-free and free of `server-only` so it can be imported
 * from the proxy, server components, client components, and tests alike.
 */

export const LOCALES = ['en', 'ja'] as const;

export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = 'en';

/** Endonyms for the language switcher — the same in any UI, so not translated. */
export const LOCALE_NAMES: Record<Locale, string> = {
  en: 'English',
  ja: '日本語',
};

/** Narrow an arbitrary string to a supported `Locale`. */
export function isLocale(value: string): value is Locale {
  return (LOCALES as readonly string[]).includes(value);
}

/**
 * Build the `alternates` block for a page's metadata: a self-canonical URL plus a
 * full hreflang map (every locale + `x-default`). `pathAfterLocale` is the path
 * *after* the locale segment — `''` for the home page, `'/analytics'`, etc.
 */
export function localeAlternates(locale: Locale, pathAfterLocale = '') {
  return {
    canonical: `/${locale}${pathAfterLocale}`,
    languages: {
      ...Object.fromEntries(LOCALES.map((l) => [l, `/${l}${pathAfterLocale}`])),
      'x-default': `/${DEFAULT_LOCALE}${pathAfterLocale}`,
    },
  };
}
