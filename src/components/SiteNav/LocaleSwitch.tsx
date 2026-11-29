import Link from 'next/link';

import { LOCALE_NAMES, LOCALES, type Locale } from '@/i18n/config';
import { cn } from '@/utils/cn';
import { setLocaleCookie, withLocale } from '@/utils/locale-path';

export interface LocaleSwitchProps {
  lang: Locale;
  /** Current path, from `usePathname()` in the parent client component. */
  pathname: string;
  /** Accessible group name (localized "Language"). */
  label: string;
  /** Attach `data-testid="lang-<locale>"` — desktop bar only (unique ids). */
  withTestIds?: boolean;
}

/**
 * Language switcher: each locale links to the same path with its prefix swapped
 * (via {@link withLocale}) and persists the choice in the `NEXT_LOCALE` cookie
 * the proxy reads. Locale comes from the URL, never `navigator.language`, so
 * server and client render identically.
 */
export function LocaleSwitch({ lang, pathname, label, withTestIds = false }: LocaleSwitchProps) {
  return (
    <div className="flex items-center gap-1" role="group" aria-label={label}>
      {LOCALES.map((locale) => {
        const active = locale === lang;
        return (
          <Link
            key={locale}
            href={withLocale(pathname, locale)}
            hrefLang={locale}
            aria-current={active ? 'true' : undefined}
            data-testid={withTestIds ? `lang-${locale}` : undefined}
            // Persist the choice so a later bare-path visit resolves here.
            onClick={() => setLocaleCookie(locale)}
            className={cn(
              'flex min-h-11 min-w-11 items-center justify-center rounded-control px-2 text-[13px] transition-colors hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus motion-reduce:transition-none',
              active ? 'text-ink underline decoration-1 underline-offset-8' : 'text-muted',
            )}
          >
            {LOCALE_NAMES[locale]}
          </Link>
        );
      })}
    </div>
  );
}
