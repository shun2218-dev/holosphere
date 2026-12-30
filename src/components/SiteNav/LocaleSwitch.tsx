import Link from 'next/link';

import { Icon } from '@/components/ui/Icon';
import { LOCALE_NAMES, LOCALES, type Locale } from '@/i18n/config';
import { cn } from '@/utils/cn';
import { setLocaleCookie, withLocale } from '@/utils/locale-path';

export interface LocaleSwitchProps {
  lang: Locale;
  /** Current path, from `usePathname()` in the parent client component. */
  pathname: string;
  /** The address's query without the "?", from `PageQuery`: the other language keeps it. */
  query?: string;
  /** `lg` at the bottom of the menu on a phone. */
  size?: 'md' | 'lg';
  className?: string;
}

/**
 * The language switch (#636): one link, to this page in the other language, with a globe
 * and that language's own name. It is muted and never underlined, so it can't be taken
 * for the page you are on. The same in the header, the menu and the footer.
 *
 * It persists the choice in the `NEXT_LOCALE` cookie the proxy reads. Locale comes from
 * the URL, never `navigator.language`, so server and client render identically.
 */
export function LocaleSwitch({
  lang,
  pathname,
  query = '',
  size = 'md',
  className,
}: LocaleSwitchProps) {
  const other = LOCALES.find((locale) => locale !== lang) ?? lang;
  return (
    <Link
      href={`${withLocale(pathname, other)}${query ? `?${query}` : ''}`}
      lang={other}
      hrefLang={other}
      // Persist the choice so a later bare-path visit resolves here.
      onClick={() => setLocaleCookie(other)}
      className={cn(
        'inline-flex min-h-11 items-center gap-[7px] text-muted text-sm transition-colors hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 motion-reduce:transition-none',
        size === 'lg' && 'max-md:text-base',
        className,
      )}
    >
      {/* The icon is as big as its own text size. */}
      <Icon
        name="globe"
        strokeWidth={1.5}
        className={cn('text-[18px]', size === 'lg' && 'max-md:text-[20px]')}
      />
      {LOCALE_NAMES[other]}
    </Link>
  );
}
