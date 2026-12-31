import Link from 'next/link';
import { type CSSProperties, type MouseEvent, useId } from 'react';

import { IconButton } from '@/components/ui/IconButton';
import { dialogCommand, type HeaderMenu } from '@/hooks/useHeaderMenu';
import type { Locale } from '@/i18n/config';
import { cn } from '@/utils/cn';

import { LocaleSwitch } from './LocaleSwitch';
import { MenuLines } from './MenuLines';
import { NavBrand } from './NavBrand';
import {
  isInSection,
  type MenuLink,
  menuBranches,
  menuHrefOf,
  menuSections,
  type SiteMenuLabels,
} from './site-menu';

export interface SiteMenuProps {
  /** The dialog's id, for the button's `aria-controls`. */
  id: string;
  lang: Locale;
  labels: SiteMenuLabels & { home: string; menu: string; closeMenu: string; branches: string };
  pathname: string;
  /** The address's query, for the view shown (`?view=`) and the language switch. */
  query: string;
  menu: Omit<HeaderMenu, 'open' | 'triggerRef' | 'onOpenClick'>;
}

const LINK =
  'transition-colors hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 motion-reduce:transition-none';
/** An invisible area at least 44px each way to press, centred on the word (#521). */
const PRESS =
  'relative before:absolute before:left-[calc(50%-max(50%,22px))] before:w-[max(100%,44px)]';
/** Exactly this page. */
const HERE = 'text-accent underline decoration-1 underline-offset-8';

/** Which group it is, for the moment it comes in. */
const step = (index: number) => ({ '--step': index }) as CSSProperties;

function Under({
  links,
  here,
  labelledBy,
  className,
}: {
  links: readonly MenuLink[];
  here: string;
  labelledBy?: string;
  className: string;
}) {
  return (
    <ul aria-labelledby={labelledBy} className={cn('flex flex-wrap', className)}>
      {links.map((link) => (
        <li key={link.href}>
          <Link
            href={link.href}
            aria-current={link.href === here ? 'page' : undefined}
            className={cn(
              LINK,
              PRESS,
              'before:inset-y-0 md:before:-inset-y-1',
              'flex min-h-11 items-center whitespace-nowrap text-base md:min-h-9',
              link.href === here && HERE,
            )}
          >
            {link.label}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/**
 * The site's contents, in a drawer from the right (#636). It is a modal `<dialog>` as big
 * as the window: the drawer, the dark rest (its `::before`, which closes it when pressed),
 * and the ×, which starts exactly over the header's button and so seems to be that button.
 * The drawer has a logo of its own; the header's stays where it is, under the dark.
 *
 * The section you are in has the accent; a line is under exactly the page or view shown.
 * The motion is in `globals.css` (`.site-menu`).
 */
export function SiteMenu({ id, lang, labels, pathname, query, menu }: SiteMenuProps) {
  const branchesId = useId();
  const here = menuHrefOf(lang, pathname, query);
  const sections = menuSections(lang, labels);

  // Any link closes it, also one to the page shown. So does the page behind: a press on
  // the dialog itself, and nothing in it.
  const onClick = (event: MouseEvent<HTMLDialogElement>) => {
    const target = event.target as Element;
    if (target === event.currentTarget || target.closest('a')) menu.close();
  };

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape and the × do it from the keyboard.
    <dialog
      ref={menu.dialogRef}
      id={id}
      aria-label={labels.menu}
      // While it slides out it is still drawn, and must not be pressed or focused. Not
      // inert from the start: the browser may open it before React runs, and the `open`
      // it then has is not a mistake in the server's HTML.
      inert={menu.leaving}
      suppressHydrationWarning
      onClick={onClick}
      onClose={menu.onClosed}
      className="site-menu"
      data-testid="site-menu"
    >
      <div className="site-menu-bar pointer-events-none absolute inset-x-0 top-0 z-10">
        <div className="mx-auto flex h-19 w-full max-w-[1280px] items-center justify-end px-5 md:px-10">
          <div className="site-menu-close pointer-events-auto -mr-2">
            <IconButton
              ref={menu.closeRef}
              aria-label={labels.closeMenu}
              onClick={menu.onCloseClick}
              {...dialogCommand(id, 'close')}
            >
              <MenuLines />
            </IconButton>
          </div>
        </div>
      </div>
      <div className="site-menu-panel absolute inset-y-0 right-0 bg-menu pt-19">
        <div className="absolute top-0 left-6 flex h-19 items-center md:left-8">
          <NavBrand lang={lang} homeLabel={labels.home} inMenu />
        </div>
        <div className="flex h-full flex-col overflow-y-auto overscroll-contain pt-1 pr-5 pb-5 pl-6 md:pr-10 md:pl-8">
          <ul>
            {sections.map((section, index) => (
              <li
                key={section.href}
                className={cn(
                  'site-menu-item border-line border-b pt-2.5',
                  section.under.length > 0 ? 'pb-1.5' : 'pb-3',
                )}
                style={step(index)}
              >
                <Link
                  href={section.href}
                  aria-current={section.href === here ? 'page' : undefined}
                  className={cn(
                    LINK,
                    PRESS,
                    'block w-fit text-[22px] leading-9 tracking-[-0.01em] before:-inset-y-1',
                    section.href === here
                      ? HERE
                      : isInSection(pathname, section.href) && 'text-accent',
                  )}
                >
                  {section.english ? (
                    <>
                      <span lang="en">{section.english}</span>{' '}
                      <span className="text-sm tracking-normal">{section.label}</span>
                    </>
                  ) : (
                    section.label
                  )}
                </Link>
                {section.under.length > 0 ? (
                  <Under links={section.under} here={here} className="gap-x-5 md:gap-x-6" />
                ) : null}
              </li>
            ))}
            <li className="site-menu-item pt-3.5 pb-1.5" style={step(sections.length)}>
              <p id={branchesId} className="text-muted text-sm leading-6">
                {labels.branches}
              </p>
              <Under
                links={menuBranches(lang)}
                here={here}
                labelledBy={branchesId}
                // Close enough for one line from a 390px phone up.
                className="gap-x-2.5 md:gap-x-4.5"
              />
            </li>
          </ul>
          <div className="site-menu-item mt-auto pt-2.5 pb-1.5" style={step(sections.length + 1)}>
            <LocaleSwitch lang={lang} pathname={pathname} query={query} size="lg" />
          </div>
        </div>
      </div>
    </dialog>
  );
}
