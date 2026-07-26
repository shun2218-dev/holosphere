import Link from 'next/link';

import type { Locale } from '@/i18n/config';
import { cn } from '@/utils/cn';

export interface NavLinksLabels {
  orbit: string;
  talents: string;
  music: string;
  analytics: string;
}

export interface NavLinksProps {
  lang: Locale;
  labels: NavLinksLabels;
  /** Current path, from `usePathname()` in the parent client component. */
  pathname: string;
  /** `horizontal` (desktop bar) or `vertical` (mobile panel). */
  orientation?: 'horizontal' | 'vertical';
  /**
   * Attach `data-testid="nav-<id>"`. Only the desktop bar passes this so the
   * test ids stay unique when the mobile panel is also in the DOM.
   */
  withTestIds?: boolean;
}

/**
 * The Orbit / Talents / Music / Analytics primary links. Pure + presentational
 * (path comes in as a prop) so it renders identically in the desktop bar and the
 * mobile disclosure panel. `aria-current="page"` marks the active section.
 */
export function NavLinks({
  lang,
  labels,
  pathname,
  orientation = 'horizontal',
  withTestIds = false,
}: NavLinksProps) {
  const vertical = orientation === 'vertical';
  const links = [
    { id: 'orbit', href: `/${lang}`, label: labels.orbit },
    { id: 'talents', href: `/${lang}/talents`, label: labels.talents },
    { id: 'music', href: `/${lang}/music`, label: labels.music },
    { id: 'analytics', href: `/${lang}/analytics`, label: labels.analytics },
  ] as const;

  return (
    <ul className={cn('flex items-center gap-1', vertical && 'flex-col items-stretch')}>
      {links.map((link) => {
        // Orbit matches exactly (its href is a prefix of every analytics path).
        const active =
          link.id === 'orbit' ? pathname === link.href : pathname.startsWith(link.href);
        return (
          <li key={link.id}>
            <Link
              href={link.href}
              aria-current={active ? 'page' : undefined}
              data-testid={withTestIds ? `nav-${link.id}` : undefined}
              className={cn(
                'block rounded-full text-sm transition',
                vertical ? 'px-4 py-2' : 'px-3 py-1',
                active ? 'bg-white/10 text-white' : 'text-white/60 hover:text-white',
              )}
            >
              {link.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
