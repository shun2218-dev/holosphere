import Link from 'next/link';

import type { Locale } from '@/i18n/config';
import { cn } from '@/utils/cn';

export interface NavLinksLabels {
  talents: string;
  music: string;
  tags: string;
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
 * The Talents / Music / Tags primary links — one per object with a collection
 * (`docs/OOUI_MODEL.md` §3). `Analytics` and `Orbit` are gone: they named a
 * purpose and a visualization, and both are now presentations of the talent
 * collection reached from the view switch on `/talents`. Pure + presentational
 * (path comes in as a prop) so it renders identically in the desktop bar and the
 * mobile disclosure panel. `aria-current="page"` marks the active section.
 *
 * Home is not a link here — the brand mark on the left is the way back to the
 * hub, the usual convention, and repeating it would spend nav width twice.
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
    { id: 'talents', href: `/${lang}/talents`, label: labels.talents },
    { id: 'music', href: `/${lang}/music`, label: labels.music },
    { id: 'tags', href: `/${lang}/tags`, label: labels.tags },
  ] as const;

  return (
    <ul className={cn('flex items-center gap-1', vertical && 'flex-col items-stretch')}>
      {links.map((link) => {
        // Every section owns a path prefix now (the hub sits at `/${lang}` and is
        // reached via the brand mark), so prefix matching is right for all of them.
        const active = pathname.startsWith(link.href);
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
