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
  orbit: string;
  talents: string;
  music: string;
  analytics: string;
  language: string;
  /** Accessible name for the mobile hamburger toggle. */
  menu: string;
}

/** English fallbacks so the nav renders standalone (Storybook, tests). */
const DEFAULT_LABELS: SiteNavLabels = {
  home: 'HoloSphere home',
  orbit: 'Orbit',
  talents: 'Talents',
  music: 'Music',
  analytics: 'Analytics',
  language: 'Language',
  menu: 'Menu',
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
 * Slim, sticky top navigation shared across routes. A thin client orchestrator:
 * it reads `usePathname()` and the {@link useHeaderMenu} disclosure state, then
 * composes the presentational `NavBrand` / `NavLinks` / `LocaleSwitch` parts.
 *
 * Mobile-first: below `md` only the brand + a hamburger toggle sit in the top
 * row (no overflow), and the links + language switcher drop into a disclosure
 * panel. At `md`+ the full bar is inline. The desktop bar carries the test ids;
 * the panel does not, so each id resolves uniquely.
 */
export function SiteNav({ lang = DEFAULT_LOCALE, labels = DEFAULT_LABELS }: SiteNavProps) {
  const pathname = usePathname();
  const { open, toggle, menuId } = useHeaderMenu();
  const navLabels = {
    orbit: labels.orbit,
    talents: labels.talents,
    music: labels.music,
    analytics: labels.analytics,
  };

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0b0b14]/80 backdrop-blur">
      <nav aria-label="Primary" className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <div className="flex items-center justify-between gap-3 py-3">
          <NavBrand lang={lang} homeLabel={labels.home} />

          {/* Desktop: inline links + language switcher (md and up). */}
          <div className="hidden items-center gap-6 md:flex">
            <NavLinks lang={lang} labels={navLabels} pathname={pathname} withTestIds />
            <LocaleSwitch lang={lang} pathname={pathname} label={labels.language} withTestIds />
          </div>

          {/* Mobile: a single hamburger toggle (below md). */}
          <Button
            variant="icon"
            className="md:hidden"
            aria-label={labels.menu}
            aria-expanded={open}
            aria-controls={menuId}
            onClick={toggle}
          >
            <MenuIcon open={open} />
          </Button>
        </div>

        {/* Mobile disclosure panel. Always mounted (stable `aria-controls`
            target) but hidden until open and at md+, where the inline bar wins. */}
        <div id={menuId} className={cn('flex-col gap-4 pb-4 md:hidden', open ? 'flex' : 'hidden')}>
          <NavLinks lang={lang} labels={navLabels} pathname={pathname} orientation="vertical" />
          <LocaleSwitch
            lang={lang}
            pathname={pathname}
            label={labels.language}
            orientation="vertical"
          />
        </div>
      </nav>
    </header>
  );
}
