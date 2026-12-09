'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type MouseEvent, type SyntheticEvent, useSyncExternalStore } from 'react';

import { LocaleSwitch } from '@/components/SiteNav/LocaleSwitch';
import { Logo } from '@/components/ui/Logo';
import { DEFAULT_LOCALE, isLocale, type Locale } from '@/i18n/config';
import { cn } from '@/utils/cn';
import { withLocale } from '@/utils/locale-path';

export interface SiteFooterLabels {
  /** 「HoloSphere はファンが作った非公式サイトです。…」: `meta.siteDisclaimer`. */
  disclaimer: string;
  /** The links' name. */
  linksAria: string;
  /** The brand link's name. */
  home: string;
  music: string;
  talents: string;
  tags: string;
  /** The language switch's name. */
  language: string;
}

/** English, so the footer renders on its own (Storybook, tests). */
const DEFAULT_LABELS: SiteFooterLabels = {
  disclaimer:
    'HoloSphere is an unofficial fan site, not affiliated with COVER Corporation or hololive production. Numbers are collected daily from public YouTube data.',
  linksAria: 'Main pages',
  home: 'HoloSphere home',
  music: 'Music',
  talents: 'Talents',
  tags: 'Tags',
  language: 'Language',
};

export interface SiteFooterProps {
  lang?: Locale;
  labels?: SiteFooterLabels;
  /**
   * The page's path, for the language switch's links. Left out on the site, where
   * the links say the other language's home until they are used, and then go to the
   * same page in that language (see {@link SiteFooter}).
   */
  pathname?: string;
}

/** The same page in `locale`, from the address bar: path, query and section. */
const samePageIn = (locale: Locale) =>
  withLocale(window.location.pathname, locale) + window.location.search + window.location.hash;

/** The language link an event came from, if any. */
const languageLink = (event: SyntheticEvent) => {
  const link = (event.target as Element | null)?.closest?.('a[hreflang]');
  const locale = link?.getAttribute('hreflang');
  return link instanceof HTMLAnchorElement && locale && isLocale(locale) ? { link, locale } : null;
};

const LINK =
  'flex min-h-11 items-center rounded-control transition-colors hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus motion-reduce:transition-none';

/**
 * The site's footer (#445, HU-footer boards), after every page's `<main>`: the logo,
 * the line that says the site is unofficial, the three sections and the language
 * switch. No box and no background of its own, so a talent's page keeps its colour
 * to the bottom; one rule above it. On a phone it is one column, and at 320px the
 * language switch moves to its own line rather than overlap the links.
 *
 * Without `pathname` (on the site), the language links point at the other
 * language's home, and take the address bar's path when they are pointed at,
 * focused or clicked: no `usePathname()`, so no Suspense boundary. The site renders
 * it through {@link HydratedSiteFooter}.
 */
export function SiteFooter({
  lang = DEFAULT_LOCALE,
  labels = DEFAULT_LABELS,
  pathname,
}: SiteFooterProps) {
  const router = useRouter();
  const known = pathname !== undefined;
  // Before a new tab or a copied link can use the href, make it this page's.
  const retarget = (event: SyntheticEvent) => {
    const found = languageLink(event);
    if (!known && found) found.link.href = samePageIn(found.locale);
  };
  const go = (event: MouseEvent) => {
    const found = languageLink(event);
    if (known || !found) return;
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      found.link.href = samePageIn(found.locale);
      return;
    }
    // Before the link's own navigation: the switch still saves the choice.
    event.preventDefault();
    router.push(samePageIn(found.locale));
  };
  const links = [
    { id: 'music', href: `/${lang}/music`, label: labels.music },
    { id: 'talents', href: `/${lang}/talents`, label: labels.talents },
    { id: 'tags', href: `/${lang}/tags`, label: labels.tags },
  ];
  return (
    <footer data-testid="site-footer" className="mt-10 border-line border-t md:mt-12">
      <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-4 px-5 pt-7 pb-10 md:flex-row md:items-start md:justify-between md:gap-10 md:px-10 md:pt-8 md:pb-12">
        <div className="flex min-w-0 flex-col gap-3">
          <Link
            href={`/${lang}`}
            aria-label={labels.home}
            className="flex min-h-11 items-center self-start rounded-control focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
          >
            <Logo className="text-base" />
          </Link>
          <p
            data-testid="site-disclaimer"
            className="max-w-[40em] text-[13px] text-muted leading-[1.8]"
          >
            {labels.disclaimer}
          </p>
        </div>
        {/* The links on the left, the languages on the right; the languages wrap to
            their own line when there is no room. */}
        <div className="flex flex-wrap items-center justify-between gap-x-7 md:shrink-0 md:justify-end md:pt-0.5">
          <nav aria-label={labels.linksAria}>
            <ul className="flex items-center gap-5 md:gap-7">
              {links.map((link) => (
                <li key={link.id}>
                  <Link
                    href={link.href}
                    data-testid={`footer-${link.id}`}
                    className={cn(LINK, 'text-sm text-ink')}
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          {/* The links inside are what is used; this only fixes where they go. */}
          <div
            onPointerOverCapture={retarget}
            onFocusCapture={retarget}
            onTouchStartCapture={retarget}
            onClickCapture={go}
          >
            <LocaleSwitch lang={lang} pathname={pathname ?? `/${lang}`} label={labels.language} />
          </div>
        </div>
      </div>
    </footer>
  );
}

const subscribe = () => () => {};

/**
 * {@link SiteFooter} on the site: drawn in the browser once the page has hydrated,
 * so it adds nothing to the prerendered HTML.
 *
 * Why (#445): React outlines a finished Suspense boundary of the prerendered shell
 * once the shell passes 12,800 bytes, counting everything outside a boundary first,
 * and Next's resume then gives a streamed part the same id (`S:n`). A footer in the
 * shell pushed most pages past that line before the nav's boundary: the page's
 * content appeared twice, and the nav stayed hidden without JavaScript. The
 * disclaimer is still in every page's HTML, in the JSON-LD's publisher description.
 */
export function HydratedSiteFooter(props: Omit<SiteFooterProps, 'pathname'>) {
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  return hydrated ? <SiteFooter {...props} /> : null;
}
