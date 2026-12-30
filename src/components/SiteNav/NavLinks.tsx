import Link from 'next/link';

import type { Locale } from '@/i18n/config';
import { SECTION_NAMES } from '@/i18n/section-names';
import { cn } from '@/utils/cn';

import { isInSection } from './site-menu';

export interface NavLinksLabels {
  talents: string;
  music: string;
  lives: string;
}

export interface NavLinksProps {
  lang: Locale;
  labels: NavLinksLabels;
  /** Current path, from `usePathname()` in the parent client component. */
  pathname: string;
}

/**
 * The links that stay in the header: Music, Talents and Lives, or only the first two on a
 * phone (#636). Everything else is in the menu (`SiteMenu`). `aria-current="page"` marks
 * the active section. The words are English on both sites; on the Japanese one the
 * Japanese word is read out after it (#650).
 *
 * Home is not a link here — the brand mark on the left is the way back to the
 * hub, the usual convention, and repeating it would spend nav width twice.
 */
export function NavLinks({ lang, labels, pathname }: NavLinksProps) {
  const links = [
    { id: 'music', href: `/${lang}/music`, label: labels.music },
    { id: 'talents', href: `/${lang}/talents`, label: labels.talents },
    { id: 'lives', href: `/${lang}/lives`, label: labels.lives },
  ] as const;

  return (
    <ul className="flex items-center gap-5 md:gap-7">
      {links.map((link) => {
        const active = isInSection(pathname, link.href);
        return (
          <li key={link.id} className={link.id === 'lives' ? 'max-md:hidden' : undefined}>
            <Link
              href={link.href}
              aria-current={active ? 'page' : undefined}
              data-testid={`nav-${link.id}`}
              className={cn(
                'relative flex min-h-11 items-center whitespace-nowrap rounded-label text-[15px] transition-colors hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus motion-reduce:transition-none',
                active ? 'text-accent underline decoration-1 underline-offset-8' : 'text-ink',
              )}
            >
              {lang === 'ja' ? (
                <>
                  <span lang="en">{SECTION_NAMES[link.id]}</span>{' '}
                  <span className="sr-only">{link.label}</span>
                </>
              ) : (
                link.label
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
