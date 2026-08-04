import type { MetadataRoute } from 'next';

import { BRANCH_PARAM } from '@/domain/branch/branch-param';
import { BRANCHES } from '@/domain/types';
import { DEFAULT_LOCALE, LOCALES } from '@/i18n/config';

/**
 * Pure builder for the sitemap entries — kept out of `src/app/sitemap.ts` (which
 * only reads the roster from the DB) so the URL/hreflang logic is unit-testable
 * without spinning up the cached query layer, mirroring how the OG route splits
 * `params.ts` from `route.tsx`.
 *
 * Every page is locale-prefixed (`/` redirects to `/en` or `/ja` in the proxy),
 * so each locale variant gets its own `<url>` entry, and every entry carries the
 * full hreflang map (all locales + `x-default`, which points at the default
 * locale) — the form Google expects for hreflang-via-sitemap.
 */

type ChangeFrequency = NonNullable<MetadataRoute.Sitemap[number]['changeFrequency']>;

interface PageDef {
  /** Path *after* the locale segment: `''` for home, `'/analytics'`, etc. */
  path: string;
  changeFrequency: ChangeFrequency;
  priority: number;
}

/** Static, always-present pages. */
const STATIC_PAGES: readonly PageDef[] = [
  { path: '', changeFrequency: 'weekly', priority: 1 },
  // Dashboards are recomputed by the nightly analytics job.
  { path: '/analytics', changeFrequency: 'daily', priority: 0.8 },
  // The roster directory changes only when a talent joins or graduates.
  { path: '/talents', changeFrequency: 'weekly', priority: 0.8 },
  // The collaboration map + activity timeline, redrawn as streams are ingested.
  { path: '/orbit', changeFrequency: 'weekly', priority: 0.8 },
  // The tag overview. Individual tag views are NOT enumerated — that vocabulary
  // is unbounded and grows with every ingest.
  { path: '/tags', changeFrequency: 'daily', priority: 0.7 },
  // One page per branch. A closed vocabulary of four, so these are enumerable
  // here rather than derived — unlike tags, whose vocabulary is unbounded and
  // therefore deliberately absent from the sitemap.
  ...BRANCHES.map((branch) => ({
    path: `/branches/${BRANCH_PARAM[branch]}`,
    changeFrequency: 'weekly' as ChangeFrequency,
    priority: 0.5,
  })),
];

/** Per-talent detail page defaults. */
const TALENT_CHANGE_FREQUENCY: ChangeFrequency = 'weekly';
const TALENT_PRIORITY = 0.6;

/** The hreflang map for one path: every locale plus an `x-default`. */
function languagesFor(base: string, path: string): Record<string, string> {
  const languages: Record<string, string> = {};
  for (const locale of LOCALES) languages[locale] = `${base}/${locale}${path}`;
  languages['x-default'] = `${base}/${DEFAULT_LOCALE}${path}`;
  return languages;
}

export interface SitemapInput {
  /** Absolute site origin, e.g. `https://holosphere.app` (trailing slash ok). */
  siteUrl: string;
  /** Talent ids (kebab-case handles) → `/talents/<id>` pages. */
  talentIds: readonly string[];
  /** Optional `lastModified` applied to every entry. */
  lastModified?: string | Date;
}

export function buildSitemapEntries({
  siteUrl,
  talentIds,
  lastModified,
}: SitemapInput): MetadataRoute.Sitemap {
  const base = siteUrl.replace(/\/+$/, '');
  const pages: PageDef[] = [
    ...STATIC_PAGES,
    ...talentIds.map((id) => ({
      path: `/talents/${id}`,
      changeFrequency: TALENT_CHANGE_FREQUENCY,
      priority: TALENT_PRIORITY,
    })),
  ];

  const entries: MetadataRoute.Sitemap = [];
  for (const page of pages) {
    const languages = languagesFor(base, page.path);
    for (const locale of LOCALES) {
      entries.push({
        url: `${base}/${locale}${page.path}`,
        ...(lastModified ? { lastModified } : {}),
        changeFrequency: page.changeFrequency,
        priority: page.priority,
        alternates: { languages },
      });
    }
  }
  return entries;
}
