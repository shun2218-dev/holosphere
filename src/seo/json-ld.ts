import { watchUrl } from '@/domain/view/refs';
import type { Locale } from '@/i18n/config';
import { SITE_NAME } from '@/site';

/**
 * Structured data (Schema.org JSON-LD) for search and AI engines (#440, #441).
 *
 * Every builder takes only what its page shows: the same names, links and numbers
 * the page renders, passed in by the page. Nothing here reads data. That keeps the
 * structured data from saying more than the page, and lets the tests check that
 * the numbers match.
 *
 * URLs are absolute. Paths passed in are already encoded and include the locale.
 */

const CONTEXT = 'https://schema.org';

const originOf = (siteUrl: string) => siteUrl.replace(/\/+$/, '');

/** The site as a publisher. One node, the same `@id` on every page. */
export const organizationId = (siteUrl: string) => `${originOf(siteUrl)}/#organization`;

export interface SiteJsonLdInput {
  /** Absolute site origin (trailing slash ok). */
  siteUrl: string;
  locale: Locale;
  /** What the site is, in the page's language. */
  description: string;
  /** That the site is a fan site, not COVER's, in the page's language. */
  disclaimer: string;
}

/**
 * The site itself: an `Organization` (the publisher, unofficial) and a `WebSite`
 * with the song search the home page and `/music` have (`/music?q=`).
 */
export function buildSiteJsonLd({ siteUrl, locale, description, disclaimer }: SiteJsonLdInput) {
  const origin = originOf(siteUrl);
  return {
    '@context': CONTEXT,
    '@graph': [
      {
        '@type': 'Organization',
        '@id': organizationId(siteUrl),
        name: SITE_NAME,
        url: origin,
        description: disclaimer,
      },
      {
        '@type': 'WebSite',
        '@id': `${origin}/${locale}#website`,
        name: SITE_NAME,
        url: `${origin}/${locale}`,
        description,
        inLanguage: locale,
        publisher: { '@id': organizationId(siteUrl) },
        potentialAction: {
          '@type': 'SearchAction',
          target: {
            '@type': 'EntryPoint',
            urlTemplate: `${origin}/${locale}/music?q={search_term_string}`,
          },
          'query-input': 'required name=search_term_string',
        },
      },
    ] as const,
  };
}

/** One step of a breadcrumb trail: its name as shown, and its path (with the locale). */
export interface Crumb {
  name: string;
  path: string;
}

/** `BreadcrumbList`: where the page sits, from home down to itself. */
export function buildBreadcrumbJsonLd(siteUrl: string, crumbs: readonly Crumb[]) {
  const origin = originOf(siteUrl);
  return {
    '@context': CONTEXT,
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((crumb, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: crumb.name,
      item: `${origin}${crumb.path}`,
    })),
  };
}

/** `ItemList`: the entries a page lists, in the order it lists them. */
export function buildItemListJsonLd(
  siteUrl: string,
  { name, items }: { name: string; items: readonly Crumb[] },
) {
  const origin = originOf(siteUrl);
  return {
    '@context': CONTEXT,
    '@type': 'ItemList',
    name,
    numberOfItems: items.length,
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      url: `${origin}${item.path}`,
    })),
  };
}

export interface TalentJsonLdInput {
  siteUrl: string;
  /** The talent page's path. */
  path: string;
  name: string;
  /**
   * The branch as the page shows it, e.g. `hololive JP`. Null for someone who
   * graduated or ended their activities: they are no longer a member.
   */
  branch: string | null;
  /** Their YouTube channel, which the page links to. */
  channelUrl: string | null;
}

/**
 * A talent's page: a `ProfilePage` about a `Person`. Only their name, their branch
 * (while they are a member) and their channel, which the page's header shows.
 */
export function buildTalentJsonLd({ siteUrl, path, name, branch, channelUrl }: TalentJsonLdInput) {
  const url = `${originOf(siteUrl)}${path}`;
  return {
    '@context': CONTEXT,
    '@type': 'ProfilePage',
    url,
    publisher: { '@id': organizationId(siteUrl) },
    mainEntity: {
      '@type': 'Person',
      name,
      url,
      ...(branch ? { memberOf: { '@type': 'Organization', name: branch } } : {}),
      ...(channelUrl ? { sameAs: [channelUrl] } : {}),
    },
  };
}

/**
 * One video of a song, as its card shows it: the song page passes the same items
 * it gives the cards (`SongVideoItem`).
 */
export interface SongRecording {
  /** YouTube video id: the card links to the video. */
  id: string;
  title: string;
  /** `dance` is a dance cover with no singing: not a recording of the song. */
  kind: string;
  /** Everyone named on the card, with their page (with the locale) if they have one. */
  talents: readonly { name: string; href: string | null }[];
  /** When it was posted (ISO-8601). */
  startedAt: string;
  /** The views the card shows. Null when hidden. */
  viewCount: number | null;
}

export interface SongJsonLdInput {
  siteUrl: string;
  /** The song page's path. */
  path: string;
  name: string;
  description: string;
  recordings: readonly SongRecording[];
}

/**
 * A song page: the song as a `MusicComposition`, and each video listed on the page
 * as a `MusicRecording` of it, with the views its card shows. Dance covers without
 * singing are listed on the page but are not recordings of the song, as the site
 * doesn't count them as songs (#425).
 */
export function buildSongJsonLd({ siteUrl, path, name, description, recordings }: SongJsonLdInput) {
  const origin = originOf(siteUrl);
  return {
    '@context': CONTEXT,
    '@type': 'MusicComposition',
    name,
    url: `${origin}${path}`,
    description,
    recordedAs: recordings
      .filter((recording) => recording.kind !== 'dance')
      .map((recording) => ({
        '@type': 'MusicRecording',
        name: recording.title,
        url: watchUrl(recording.id),
        datePublished: recording.startedAt,
        byArtist: recording.talents.map((talent) => ({
          '@type': 'Person',
          name: talent.name,
          ...(talent.href ? { url: `${origin}${talent.href}` } : {}),
        })),
        ...(recording.viewCount === null
          ? {}
          : {
              interactionStatistic: {
                '@type': 'InteractionCounter',
                interactionType: 'https://schema.org/WatchAction',
                userInteractionCount: recording.viewCount,
              },
            }),
      })),
  };
}

/**
 * Serialize JSON-LD for embedding in a `<script type="application/ld+json">`.
 * Escapes `<` so the payload can never close the script element early (the
 * standard guard against breaking out of an inline script).
 */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}
