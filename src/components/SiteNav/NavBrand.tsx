import Link from 'next/link';

import { Logo } from '@/components/ui/Logo';
import { DEFAULT_LOCALE, type Locale } from '@/i18n/config';
import { cn } from '@/utils/cn';

export interface NavBrandProps {
  /** Active locale; the brand links to that locale's hub. */
  lang?: Locale;
  /** Accessible name for the link (defaults to English so the nav stands alone). */
  homeLabel?: string;
  className?: string;
  /** The one in the menu, which always has room for the whole logo (#636). */
  inMenu?: boolean;
}

/**
 * The HoloSphere brand lockup in the header — the {@link Logo} mark and wordmark
 * (the page's own `<h1>` remains the real heading). Shared by the live `SiteNav`,
 * its menu and the layout's `<Suspense>` fallback so the header frames never drift.
 * `shrink-0` keeps it intact while other row items collapse on narrow viewports;
 * narrower than 360px it shows the mark only, so the nav links still fit (#439),
 * and `focus-box` keeps a 44px box to tap centred on the 28px mark (#521).
 *
 * Since the home hub landed (epic #222, issue #225) the brand is also the way
 * back to it — the usual convention, and it keeps Home out of the nav's link
 * row, which would otherwise spend width naming the same destination twice.
 */
export function NavBrand({
  lang = DEFAULT_LOCALE,
  homeLabel = 'HoloSphere home',
  className,
  inMenu = false,
}: NavBrandProps) {
  return (
    <Link
      href={`/${lang}`}
      aria-label={homeLabel}
      data-testid={inMenu ? 'menu-brand' : 'nav-brand'}
      className="focus-box flex before:rounded-label"
    >
      <Logo markOnlyWhenNarrow={!inMenu} className={cn('shrink-0 text-[18px]', className)} />
    </Link>
  );
}
