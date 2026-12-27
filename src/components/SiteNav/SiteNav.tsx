'use client';

import { usePathname } from 'next/navigation';

import { Button } from '@/components/ui/Button';
import { useHeaderMenu } from '@/hooks/useHeaderMenu';
import { DEFAULT_LOCALE, type Locale } from '@/i18n/config';
import { cn } from '@/utils/cn';

import { LocaleSwitch } from './LocaleSwitch';
import { NavBrand } from './NavBrand';
import { NavLinks } from './NavLinks';

export interface SiteNavLabels {
  /** Accessible name for the brand mark, which links to the home hub. */
  home: string;
  talents: string;
  music: string;
  lives: string;
  tags: string;
  language: string;
  /** Accessible name for the mobile hamburger toggle. */
  menu: string;
  /** Accessible name for the whole bar. */
  main: string;
}

/** English fallbacks so the nav renders standalone (Storybook, tests). */
const DEFAULT_LABELS: SiteNavLabels = {
  home: 'HoloSphere home',
  talents: 'Talents',
  music: 'Music',
  lives: 'Lives',
  tags: 'Tags',
  language: 'Language',
  menu: 'Menu',
  main: 'Primary',
};

export interface SiteNavProps {
  /** Active locale, from the `[lang]` route segment. */
  lang?: Locale;
  /** Localized nav copy; falls back to English when omitted. */
  labels?: SiteNavLabels;
}

/** Three-line ☰ that morphs into an ✕ when the menu is open. */
function MenuIcon({ open }: { open: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    >
      {open ? (
        <>
          <line x1="5" y1="5" x2="19" y2="19" />
          <line x1="19" y1="5" x2="5" y2="19" />
        </>
      ) : (
        <>
          <line x1="3" y1="6" x2="21" y2="6" />
          <line x1="3" y1="12" x2="21" y2="12" />
          <line x1="3" y1="18" x2="21" y2="18" />
        </>
      )}
    </svg>
  );
}

/**
 * Top navigation shared across routes. A thin client orchestrator: it reads
 * `usePathname()` and the {@link useHeaderMenu} disclosure state, then composes
 * the presentational `NavBrand` / `NavLinks` / `LocaleSwitch` parts.
 *
 * It has no background of its own, so a page's artwork can run up behind it.
 * Below `md` the two main sections stay in the bar; Lives, Tags and the language
 * switch move into the menu. At `md`+ everything is inline. The desktop bar carries the
 * test ids; the mobile parts do not, so each id resolves uniquely.
 */
export function SiteNav({ lang = DEFAULT_LOCALE, labels = DEFAULT_LABELS }: SiteNavProps) {
  const pathname = usePathname();
  const { open, toggle, menuId, triggerRef } = useHeaderMenu();
  const { talents, music, lives, tags } = labels;
  const navLabels = { talents, music, lives, tags };

  return (
    <header className="relative z-40">
      <nav aria-label={labels.main} className="mx-auto w-full max-w-[1280px] px-5 md:px-10">
        <div className="flex items-center justify-between gap-3 py-4">
          <NavBrand lang={lang} homeLabel={labels.home} />

          {/* Desktop: every link + the language switcher (md and up). */}
          <div className="hidden items-center gap-7 md:flex">
            <NavLinks lang={lang} labels={navLabels} pathname={pathname} withTestIds />
            <LocaleSwitch lang={lang} pathname={pathname} label={labels.language} withTestIds />
          </div>

          {/* Mobile: the two main sections + a menu toggle (below md). */}
          <div className="flex items-center gap-4 md:hidden">
            <NavLinks
              lang={lang}
              labels={navLabels}
              pathname={pathname}
              only={['music', 'talents']}
            />
            <Button
              ref={triggerRef}
              className="-mr-3"
              aria-label={labels.menu}
              aria-expanded={open}
              aria-controls={menuId}
              onClick={toggle}
            >
              <MenuIcon open={open} />
            </Button>
          </div>
        </div>

        {/* Mobile disclosure panel. Always mounted (stable `aria-controls`
            target) but hidden until open and at md+, where the inline bar wins. */}
        <div
          id={menuId}
          className={cn('items-center justify-between pb-4 md:hidden', open ? 'flex' : 'hidden')}
        >
          <NavLinks lang={lang} labels={navLabels} pathname={pathname} only={['lives', 'tags']} />
          <LocaleSwitch lang={lang} pathname={pathname} label={labels.language} />
        </div>
      </nav>
    </header>
  );
}
