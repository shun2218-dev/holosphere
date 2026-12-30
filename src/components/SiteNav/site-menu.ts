import { branchPath } from '@/domain/branch/branch-param';
import { livesPath, parseLiveChoice } from '@/domain/live/live-url';
import { parseTalentView, talentViewHref } from '@/domain/talent/talent-view';
import { BRANCH_LABELS, BRANCHES } from '@/domain/types';
import type { Locale } from '@/i18n/config';
import { SECTION_NAMES, type Section } from '@/i18n/section-names';

export interface SiteMenuLabels {
  music: string;
  songs: string;
  talents: string;
  activity: string;
  collab: string;
  lives: string;
  calendar: string;
  tags: string;
}

export interface MenuLink {
  href: string;
  label: string;
}

export interface MenuSection extends MenuLink {
  /** The section in English, before its Japanese word (#650). Only on the Japanese site. */
  english?: string;
  /** The other pages and views of the section. */
  under: MenuLink[];
}

/** The site's contents, as the menu lists them (#636). */
export function menuSections(lang: Locale, labels: SiteMenuLabels): MenuSection[] {
  const english = (section: Section) => (lang === 'ja' ? { english: SECTION_NAMES[section] } : {});
  return [
    {
      href: `/${lang}/music`,
      label: labels.music,
      ...english('music'),
      under: [{ href: `/${lang}/music/songs`, label: labels.songs }],
    },
    {
      href: talentViewHref(lang, 'roster'),
      label: labels.talents,
      ...english('talents'),
      under: [
        { href: talentViewHref(lang, 'activity'), label: labels.activity },
        { href: talentViewHref(lang, 'collab'), label: labels.collab },
      ],
    },
    {
      href: livesPath(lang),
      label: labels.lives,
      ...english('lives'),
      under: [{ href: livesPath(lang, { view: 'calendar' }), label: labels.calendar }],
    },
    { href: `/${lang}/tags`, label: labels.tags, ...english('tags'), under: [] },
  ];
}

/** Each branch's page. A branch's name is the same in both languages. */
export function menuBranches(lang: Locale): MenuLink[] {
  return BRANCHES.map((branch) => ({
    href: branchPath(lang, branch),
    label: `hololive ${BRANCH_LABELS[branch]}`,
  }));
}

/**
 * The menu's link to the page shown: its path, and which view of it. What only narrows a
 * page (`?q=`, `?branch=`) or picks someone on it (`?talent=`) is still the same page.
 */
export function menuHrefOf(lang: Locale, pathname: string, query: string): string {
  const view = new URLSearchParams(query).get('view') ?? undefined;
  if (pathname === talentViewHref(lang, 'roster')) {
    return talentViewHref(lang, parseTalentView(view));
  }
  if (pathname === livesPath(lang)) {
    return livesPath(lang, { view: parseLiveChoice({ view }, []).view });
  }
  return pathname;
}

/** Whether a page is in a section: the section's own page, or one under its path. */
export const isInSection = (pathname: string, href: string) =>
  pathname === href || pathname.startsWith(`${href}/`);
