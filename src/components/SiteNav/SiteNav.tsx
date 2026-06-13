'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { DEFAULT_LOCALE, LOCALE_NAMES, LOCALES, type Locale } from '@/i18n/config';

export interface SiteNavLabels {
  orbit: string;
  analytics: string;
  language: string;
}

/** English fallbacks so the nav renders standalone (Storybook, tests). */
const DEFAULT_LABELS: SiteNavLabels = {
  orbit: 'Orbit',
  analytics: 'Analytics',
  language: 'Language',
};

/** Swap the leading locale segment of a path, or prefix one if it's absent. */
function withLocale(pathname: string, locale: Locale): string {
  const segments = pathname.split('/');
  if (segments[1] && (LOCALES as readonly string[]).includes(segments[1])) {
    segments[1] = locale;
    return segments.join('/') || `/${locale}`;
  }
  return `/${locale}${pathname === '/' ? '' : pathname}`;
}

export interface SiteNavProps {
  /** Active locale, from the `[lang]` route segment. */
  lang?: Locale;
  /** Localized nav copy; falls back to English when omitted. */
  labels?: SiteNavLabels;
}

/**
 * Slim, sticky top navigation shared across routes. The brand wordmark is plain
 * text (the page's own `<h1>` is the real heading); the tabs switch between the
 * Orbit homepage and the Analytics dashboard, with `aria-current` marking the
 * active section. A language switcher on the right swaps the locale prefix and
 * remembers the choice via the `NEXT_LOCALE` cookie the proxy reads.
 *
 * Locale comes from the URL (`lang` prop) — never from `navigator.language` — so
 * the server and client render identically and there is no hydration mismatch.
 */
export function SiteNav({ lang = DEFAULT_LOCALE, labels = DEFAULT_LABELS }: SiteNavProps) {
  const pathname = usePathname();

  // Stable `id` drives the test id (`nav-orbit`); the visible `label` is localized.
  const links = [
    { id: 'orbit', href: `/${lang}`, label: labels.orbit },
    { id: 'analytics', href: `/${lang}/analytics`, label: labels.analytics },
  ] as const;

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0b0b14]/80 backdrop-blur">
      <nav
        aria-label="Primary"
        className="mx-auto flex w-full max-w-6xl items-center gap-3 px-4 py-3 sm:gap-6 sm:px-6"
      >
        <span className="text-sm font-bold tracking-tight text-white">
          Holo<span className="text-fuchsia-400">Sphere</span>
        </span>
        <ul className="flex items-center gap-1">
          {links.map((link) => {
            // Orbit matches exactly (its href is a prefix of every analytics path).
            const active =
              link.id === 'orbit' ? pathname === link.href : pathname.startsWith(link.href);
            return (
              <li key={link.id}>
                <Link
                  href={link.href}
                  aria-current={active ? 'page' : undefined}
                  data-testid={`nav-${link.id}`}
                  className={`rounded-full px-3 py-1 text-sm transition ${
                    active ? 'bg-white/10 text-white' : 'text-white/60 hover:text-white'
                  }`}
                >
                  {link.label}
                </Link>
              </li>
            );
          })}
        </ul>

        <div className="ml-auto flex items-center gap-1" role="group" aria-label={labels.language}>
          {LOCALES.map((locale) => {
            const active = locale === lang;
            return (
              <Link
                key={locale}
                href={withLocale(pathname, locale)}
                hrefLang={locale}
                aria-current={active ? 'true' : undefined}
                data-testid={`lang-${locale}`}
                // Persist the choice so a later bare-path visit resolves here.
                onClick={() => {
                  // biome-ignore lint/suspicious/noDocumentCookie: a single non-sensitive preference cookie; document.cookie is sync and universally supported, unlike the partially-supported async Cookie Store API.
                  document.cookie = `NEXT_LOCALE=${locale}; path=/; max-age=31536000; samesite=lax`;
                }}
                className={`rounded-full px-2.5 py-1 text-xs font-medium transition ${
                  active ? 'bg-white/10 text-white' : 'text-white/50 hover:text-white'
                }`}
              >
                {LOCALE_NAMES[locale]}
              </Link>
            );
          })}
        </div>
      </nav>
    </header>
  );
}
