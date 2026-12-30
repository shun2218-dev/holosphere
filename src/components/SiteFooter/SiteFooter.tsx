import Link from 'next/link';
import { Suspense } from 'react';

import { SectionName } from '@/components/SiteNav/SectionName';
import { Logo } from '@/components/ui/Logo';
import { DEFAULT_LOCALE, type Locale } from '@/i18n/config';
import { cn } from '@/utils/cn';

import { FooterLocaleSwitchAt, LiveFooterLocaleSwitch } from './FooterLocaleSwitch';

export interface SiteFooterLabels {
  /** 「HoloSphere はファンが作った非公式サイトです。…」: `meta.siteDisclaimer`. */
  disclaimer: string;
  /** The links' name. */
  linksAria: string;
  /** The brand link's name. */
  home: string;
  music: string;
  talents: string;
  lives: string;
  tags: string;
}

/** English, so the footer renders on its own (Storybook, tests). */
const DEFAULT_LABELS: SiteFooterLabels = {
  disclaimer:
    'HoloSphere is an unofficial fan site, not affiliated with COVER Corporation or hololive production. Numbers are collected daily from public YouTube data.',
  linksAria: 'Main pages',
  home: 'HoloSphere home',
  music: 'Music',
  talents: 'Talents',
  lives: 'Lives',
  tags: 'Tags',
};

export interface SiteFooterProps {
  lang?: Locale;
  labels?: SiteFooterLabels;
  /**
   * The page's path, for the language switch. Left out on the site, where the
   * switch reads it from the router (see {@link SiteFooter}).
   */
  pathname?: string;
}

const LINK =
  'relative flex min-h-11 items-center rounded-label transition-colors hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus motion-reduce:transition-none';

/**
 * The site's footer (#445, HU-footer boards), after every page's `<main>`: the logo,
 * the line that says the site is unofficial, the four sections (in English on both
 * sites, #650) and the other language. It is how anyone without JavaScript reaches every section (#636). No box and no background of its own, so a talent's page keeps its colour
 * to the bottom; one rule above it. On a phone it is one column, and at 320px the
 * language switch moves to its own line rather than overlap the links.
 *
 * A server component, so the line that says the site is unofficial is in every
 * page's HTML. Only the language switch reads the path: on a route whose params
 * are known at build time the prerendered page has its real links; on one whose
 * params are only known at request time, the shell has the other language's home
 * until the streamed rest brings them.
 */
export function SiteFooter({
  lang = DEFAULT_LOCALE,
  labels = DEFAULT_LABELS,
  pathname,
}: SiteFooterProps) {
  const links = [
    { id: 'music', href: `/${lang}/music`, label: labels.music },
    { id: 'talents', href: `/${lang}/talents`, label: labels.talents },
    { id: 'lives', href: `/${lang}/lives`, label: labels.lives },
    { id: 'tags', href: `/${lang}/tags`, label: labels.tags },
  ] as const;
  return (
    <footer data-testid="site-footer" className="mt-10 border-line border-t md:mt-12">
      <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-4 px-5 pt-7 pb-10 md:flex-row md:items-start md:justify-between md:gap-10 md:px-10 md:pt-8 md:pb-12">
        <div className="flex min-w-0 flex-col gap-3">
          <Link
            href={`/${lang}`}
            aria-label={labels.home}
            className="flex min-h-11 items-center self-start rounded-label focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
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
        {/* The links on the left, the other language on the right; it wraps to
            its own line when there is no room. */}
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
                    <SectionName lang={lang} section={link.id} label={link.label} />
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          {pathname !== undefined ? (
            <FooterLocaleSwitchAt lang={lang} pathname={pathname} />
          ) : (
            <Suspense fallback={<FooterLocaleSwitchAt lang={lang} pathname={`/${lang}`} />}>
              <LiveFooterLocaleSwitch lang={lang} />
            </Suspense>
          )}
        </div>
      </div>
    </footer>
  );
}
