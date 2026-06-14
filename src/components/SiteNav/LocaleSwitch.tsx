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
  /** `horizontal` (desktop bar) or `vertical` (mobile panel). */
  orientation?: 'horizontal' | 'vertical';
  /** Attach `data-testid="lang-<locale>"` — desktop bar only (unique ids). */
  withTestIds?: boolean;
}

/**
 * Language switcher: each locale links to the same path with its prefix swapped
 * (via {@link withLocale}) and persists the choice in the `NEXT_LOCALE` cookie
 * the proxy reads. Locale comes from the URL, never `navigator.language`, so
 * server and client render identically.
 */
export function LocaleSwitch({
  lang,
  pathname,
  label,
  orientation = 'horizontal',
  withTestIds = false,
}: LocaleSwitchProps) {
  const vertical = orientation === 'vertical';

  return (
    <div
      className={cn('flex items-center gap-1', vertical && 'flex-wrap')}
      role="group"
      aria-label={label}
    >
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
              'rounded-full px-2.5 py-1 text-xs font-medium transition',
              active ? 'bg-white/10 text-white' : 'text-white/50 hover:text-white',
            )}
          >
            {LOCALE_NAMES[locale]}
          </Link>
        );
      })}
    </div>
  );
}
