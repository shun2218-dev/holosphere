import type { MetadataRoute } from 'next';

import { BRANCH_PARAM } from '@/domain/branch/branch-param';
import { songKeySegment } from '@/domain/song/song-key';
import { BRANCHES } from '@/domain/types';
import { DEFAULT_LOCALE, LOCALES } from '@/i18n/config';

/**
 * Pure builder for the sitemap entries — kept out of `src/app/sitemap.ts` (which
 * only reads the data) so the URL/hreflang logic is unit-testable without spinning
 * up the cached query layer, mirroring how the OG route splits `params.ts` from
 * `route.tsx`.
 *
 * Every page is locale-prefixed (`/` redirects to `/en` or `/ja` in the proxy),
 * so each locale variant gets its own `<url>` entry, and every entry carries the
 * full hreflang map (all locales + `x-default`, which points at the default
 * locale) — the form Google expects for hreflang-via-sitemap.
 *
 * Only pages that exist are listed, at their canonical URL: no `?view=` or other
 * query, no retired route, no alias (each of those redirects or points its
 * canonical elsewhere).
 */

type ChangeFrequency = NonNullable<MetadataRoute.Sitemap[number]['changeFrequency']>;

/**
 * Which date says when a page last changed. `music`: the nightly song rollup, the
 * last time the song lists and gains on home, `/music` and `/music/songs` were
 * rebuilt. `none`: no date. A song page or a talent's music page has no change
 * time of its own: the rollup's time moves every night even when that page's
 * videos and numbers stayed the same, and the site-wide newest video would stamp
 * every talent, tag and branch page with the same time, as if each had just changed.
 */
type Freshness = 'music' | 'none';

interface PageDef {
  /** Path *after* the locale segment: `''` for home, `'/music'`, etc. Encoded. */
  path: string;
  changeFrequency: ChangeFrequency;
  priority: number;
  freshness: Freshness;
}

/** One sitemap file may hold at most this many URLs (sitemaps.org, Google). */
export const MAX_SITEMAP_URLS = 50_000;

/** Static, always-present pages. */
const STATIC_PAGES: readonly PageDef[] = [
  // Home leads with the songs and the songs gaining views.
  { path: '', changeFrequency: 'daily', priority: 1, freshness: 'music' },
  // The roster directory. Its `?view=collab` / `?view=activity` presentations
  // are deliberately absent: a presentation is not a separate page, and listing
  // it would compete with the collection's own canonical URL. `/analytics` and
  // `/orbit` used to be listed here and now 308 to those presentations.
  { path: '/talents', changeFrequency: 'daily', priority: 0.8, freshness: 'none' },
  { path: '/music', changeFrequency: 'daily', priority: 0.8, freshness: 'music' },
  { path: '/music/songs', changeFrequency: 'daily', priority: 0.7, freshness: 'music' },
  // The tag overview. Individual tag views are NOT enumerated — that vocabulary
  // is unbounded and grows with every ingest.
  { path: '/tags', changeFrequency: 'daily', priority: 0.6, freshness: 'none' },
  // Past lives: kept by hand in `src/data/lives.ts`, a few new ones a month.
  { path: '/lives', changeFrequency: 'weekly', priority: 0.6, freshness: 'none' },
  // One page per branch. A closed vocabulary of three, so these are enumerable
  // here rather than derived — unlike tags, whose vocabulary is unbounded and
  // therefore deliberately absent from the sitemap.
  ...BRANCHES.map((branch) => ({
    path: `/branches/${BRANCH_PARAM[branch]}`,
    changeFrequency: 'weekly' as ChangeFrequency,
    priority: 0.5,
    freshness: 'none' as Freshness,
  })),
];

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
  /** Talents with something on their music page ({@link talentsWithMusic}) → `/talents/<id>/music`. */
  talentMusicIds?: readonly string[];
  /** Every past live → `/lives/<slug>`. */
  liveSlugs?: readonly string[];
  /** Every song with a page, most covered first → `/music/songs/<key>`. */
  songKeys?: readonly string[];
  /** When home, `/music` and `/music/songs` last changed: the nightly song rollup. */
  musicUpdatedAt?: string | null;
}

/**
 * The talents whose music page has something on it, in roster order: those on a
 * music-catalog video, and those with only karaoke streams (歌枠), which the catalog
 * leaves out but their music page lists (#428, #454). Only a talent the catalog
 * misses is asked `hasKaraoke`, so the karaoke read runs for a few talents, not
 * the whole roster.
 */
export async function talentsWithMusic(
  talentIds: readonly string[],
  onCatalog: ReadonlySet<string>,
  hasKaraoke: (talentId: string) => Promise<boolean>,
): Promise<string[]> {
  const listed = await Promise.all(
    talentIds.map(async (id) => onCatalog.has(id) || (await hasKaraoke(id))),
  );
  return talentIds.filter((_, index) => listed[index]);
}

export function buildSitemapEntries({
  siteUrl,
  talentIds,
  talentMusicIds = [],
  liveSlugs = [],
  songKeys = [],
  musicUpdatedAt = null,
}: SitemapInput): MetadataRoute.Sitemap {
  const base = siteUrl.replace(/\/+$/, '');
  const encode = encodeURIComponent;
  const pages: PageDef[] = [
    ...STATIC_PAGES,
    ...talentIds.map((id) => ({
      path: `/talents/${encode(id)}`,
      changeFrequency: 'weekly' as const,
      priority: 0.6,
      freshness: 'none' as const,
    })),
    ...talentMusicIds.map((id) => ({
      path: `/talents/${encode(id)}/music`,
      changeFrequency: 'weekly' as const,
      priority: 0.5,
      freshness: 'none' as const,
    })),
    ...liveSlugs.map((slug) => ({
      path: `/lives/${encode(slug)}`,
      changeFrequency: 'monthly' as const,
      priority: 0.5,
      freshness: 'none' as const,
    })),
  ];
  // Songs go last and are the ones cut if the file would be too long: the most
  // covered come first, so the cut drops the songs one talent has sung. With about
  // 3,000 songs today, that is far away.
  const room = Math.max(0, Math.floor(MAX_SITEMAP_URLS / LOCALES.length) - pages.length);
  for (const key of songKeys.slice(0, room)) {
    pages.push({
      path: `/music/songs/${songKeySegment(key)}`,
      changeFrequency: 'weekly',
      priority: 0.5,
      freshness: 'none',
    });
  }

  const updatedAt: Record<Freshness, string | null> = { music: musicUpdatedAt, none: null };
  const entries: MetadataRoute.Sitemap = [];
  for (const page of pages) {
    const languages = languagesFor(base, page.path);
    const lastModified = updatedAt[page.freshness];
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
