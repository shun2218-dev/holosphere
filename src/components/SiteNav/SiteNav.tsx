'use client';

import { usePathname } from 'next/navigation';
import { useId, useState } from 'react';

import { IconButton } from '@/components/ui/IconButton';
import { dialogCommand, useHeaderMenu } from '@/hooks/useHeaderMenu';
import { DEFAULT_LOCALE, type Locale } from '@/i18n/config';

import { LocaleSwitch } from './LocaleSwitch';
import { MenuLines } from './MenuLines';
import { NavBrand } from './NavBrand';
import { NavLinks } from './NavLinks';
import { PageQuery } from './PageQuery';
import { SiteMenu } from './SiteMenu';

export interface SiteNavLabels {
  /** Accessible name for the brand mark, which links to the home hub. */
  home: string;
  talents: string;
  music: string;
  lives: string;
  tags: string;
  /** In the menu only: the other pages and views of each section. */
  songs: string;
  activity: string;
  collab: string;
  calendar: string;
  branches: string;
  /** The menu's name, and its button's. */
  menu: string;
  closeMenu: string;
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
  songs: 'All songs',
  activity: 'Activity',
  collab: 'Collaborations',
  calendar: 'Calendar',
  branches: 'Branches',
  menu: 'Menu',
  closeMenu: 'Close menu',
  main: 'Primary',
};

export interface SiteNavProps {
  /** Active locale, from the `[lang]` route segment. */
  lang?: Locale;
  /** Localized nav copy; falls back to English when omitted. */
  labels?: SiteNavLabels;
}

/**
 * Top navigation shared across routes: the logo, the main sections, the other language
 * and the button of the menu, which has the whole site (#636). On a phone Lives and the
 * language are only in the menu. It scrolls away with the page (#300).
 *
 * It has no background of its own, so a page's artwork can run up behind it. While the
 * menu is open, the logo stays, dimmed like the page, and the rest is hidden: the menu's
 * × lies over the button (`.site-header` in `globals.css`).
 */
export function SiteNav({ lang = DEFAULT_LOCALE, labels = DEFAULT_LABELS }: SiteNavProps) {
  const pathname = usePathname();
  // Null until the scripts have read it (`PageQuery`).
  const [knownQuery, setQuery] = useState<string | null>(null);
  const query = knownQuery ?? '';
  const menuId = useId();
  const { triggerRef, onOpenClick, ...menu } = useHeaderMenu(
    knownQuery === null ? null : `${pathname}?${knownQuery}`,
  );

  return (
    <header className="site-header relative z-40">
      <PageQuery onChange={setQuery} />
      <nav aria-label={labels.main} className="mx-auto w-full max-w-[1280px] px-5 md:px-10">
        <div className="flex h-19 items-center justify-between gap-3">
          <NavBrand lang={lang} homeLabel={labels.home} />
          <div className="flex items-center gap-4 md:gap-7">
            <div className="site-header-fade flex items-center gap-7">
              <NavLinks lang={lang} labels={labels} pathname={pathname} />
              <LocaleSwitch
                lang={lang}
                pathname={pathname}
                query={query}
                className="relative before:absolute before:left-0 before:h-4 before:w-px before:bg-white/28 max-md:hidden md:pl-7"
              />
            </div>
            {/* Not every browser could open it without scripts; the footer has every section. */}
            <div className="site-header-swap -mr-2 noscript:hidden">
              <IconButton
                ref={triggerRef}
                aria-label={labels.menu}
                aria-haspopup="dialog"
                aria-expanded={menu.open}
                aria-controls={menuId}
                onClick={onOpenClick}
                {...dialogCommand(menuId, 'show-modal')}
              >
                <MenuLines />
              </IconButton>
            </div>
          </div>
        </div>
      </nav>
      <SiteMenu
        id={menuId}
        lang={lang}
        labels={labels}
        pathname={pathname}
        query={query}
        menu={menu}
      />
    </header>
  );
}
