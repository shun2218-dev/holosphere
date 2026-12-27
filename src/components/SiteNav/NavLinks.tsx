import Link from 'next/link';

import type { Locale } from '@/i18n/config';
import { cn } from '@/utils/cn';

export interface NavLinksLabels {
  talents: string;
  music: string;
  lives: string;
  tags: string;
}

export type NavLinkId = keyof NavLinksLabels;

export interface NavLinksProps {
  lang: Locale;
  labels: NavLinksLabels;
  /** Current path, from `usePathname()` in the parent client component. */
  pathname: string;
  /** Render only these links — the mobile bar and its menu split the set. */
  only?: readonly NavLinkId[];
  /**
   * Attach `data-testid="nav-<id>"`. Only the desktop bar passes this so the
   * test ids stay unique when the mobile panel is also in the DOM.
   */
  withTestIds?: boolean;
}

/**
 * The Music / Talents / Lives / Tags primary links — one per object with a collection
 * (`docs/OOUI_MODEL.md` §3). `Analytics` and `Orbit` are gone: they named a
 * purpose and a visualization, and both are now presentations of the talent
 * collection reached from the view switch on `/talents`. Pure + presentational
 * (path comes in as a prop) so it renders identically in the desktop bar and the
 * mobile disclosure panel. `aria-current="page"` marks the active section.
 *
 * Home is not a link here — the brand mark on the left is the way back to the
 * hub, the usual convention, and repeating it would spend nav width twice.
 */
export function NavLinks({ lang, labels, pathname, only, withTestIds = false }: NavLinksProps) {
  const all = [
    { id: 'music', href: `/${lang}/music`, label: labels.music },
    { id: 'talents', href: `/${lang}/talents`, label: labels.talents },
    { id: 'lives', href: `/${lang}/lives`, label: labels.lives },
    { id: 'tags', href: `/${lang}/tags`, label: labels.tags },
  ] as const;
  const links = only ? all.filter((link) => only.includes(link.id)) : all;

  return (
    <ul className="flex items-center gap-5 md:gap-7">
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
                'flex min-h-11 items-center rounded-control text-[15px] transition-colors hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus motion-reduce:transition-none',
                active ? 'text-accent underline decoration-1 underline-offset-8' : 'text-ink',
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
