import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { cache, Suspense } from 'react';

import { Backdrop } from '@/components/Backdrop/Backdrop';
import {
  CrossBranchCovers,
  type CrossBranchGroupView,
} from '@/components/CrossBranchCovers/CrossBranchCovers';
import { type SongLiveItem, SongLives } from '@/components/SongLives/SongLives';
import {
  type SongVideoItem,
  SongVideos,
  shownSongVideos,
} from '@/components/SongVideos/SongVideos';
import { SongWall } from '@/components/SongWall/SongWall';
import { Breadcrumb } from '@/components/ui/Breadcrumb/Breadcrumb';
import { loadingPlaceholder } from '@/components/ui/loading-placeholder';
import { PageContainer } from '@/components/ui/PageContainer';
import { SummaryText } from '@/components/ui/SummaryText';
import { formatMusicDate } from '@/components/VideoCard/VideoCard';
import { LIVE_SETLISTS } from '@/data/live-setlists';
import { LIVES } from '@/data/lives';
import { getMusicCatalog, getTalents } from '@/db/queries';
import { JAPAN_TIME_ZONE } from '@/domain/japan-year';
import type { LocalizedText } from '@/domain/live/live';
import { shortLiveDates } from '@/domain/live/live-date';
import { livePath } from '@/domain/live/live-url';
import { songKeyOfTitle } from '@/domain/live/setlist-title';
import { buildSongLives, type SongLive } from '@/domain/live/song-lives';
import { crossBranchOf } from '@/domain/song/cross-branch';
import { anniversaryBadges } from '@/domain/song/song-anniversary';
import { collectSongHub, firstPostOf, hubVideos, type SongHub } from '@/domain/song/song-hub';
import { songKeyFromTag, songKeySegment, tagFromSongKey } from '@/domain/song/song-key';
import { pickSongArt } from '@/domain/song/song-stage';
import { parseSongHubSearchParams, type SongHubView, songHubHref } from '@/domain/song/song-url';
import { listSongVideos, SONG_KINDS } from '@/domain/song/song-videos';
import { buildSongWall, WALL_ART_COUNT } from '@/domain/song/song-wall';
import { buildSongSummary } from '@/domain/summary/song-summary';
import { STREAM_CATEGORIES } from '@/domain/tag/tags';
import { talentPath } from '@/domain/talent/talent-url';
import { BRANCH_LABELS } from '@/domain/types';
import { buildSongTagStoplist, isShorts, songDisplayKindOf } from '@/domain/video/music';
import { talentRef } from '@/domain/view/refs';
import { DEFAULT_LOCALE, isLocale, type Locale } from '@/i18n/config';
import { getDictionary } from '@/i18n/get-dictionary';
import { localizedTalentName, videoOwnerNames } from '@/i18n/talent-name';
import type { Dictionary } from '@/i18n/types';
import { canonicalTagForSongKey, KNOWN_SERIES } from '@/ingestion/tags';
import { JsonLd } from '@/seo/JsonLd';
import { buildBreadcrumbJsonLd, buildSongJsonLd } from '@/seo/json-ld';
import { fullTitle, pageMetadata } from '@/seo/page-metadata';
import { getSiteUrl, SITE_NAME } from '@/site';
import { cn } from '@/utils/cn';
import { displayTitleClass } from '@/utils/display-title';
import { formatCount } from '@/utils/format';
import { fillTemplate } from '@/utils/template';

import { livePeople } from '../../../lives/live-people';
import NotFound from '../../../not-found';

interface PageProps {
  params: Promise<{ lang: string; songKey: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

interface ResolvedSongHub {
  key: string;
  /** The key as requested — differs from `key` when the URL used an alias spelling. */
  requestedKey: string;
  hub: SongHub;
  roster: Awaited<ReturnType<typeof getTalents>>;
  /** Tags that aren't songs: what found the hub also finds its lives. */
  stoplist: ReadonlySet<string>;
  statsAsOf: string | null;
}

/**
 * Resolve the hub for a raw `[songKey]` segment: decode → canonicalize → group.
 * Returns `null` for malformed keys, stoplisted tags, and keys no video
 * carries — all three are a 404 (see `missing/page.tsx`). The grouping runs over the same `use cache`
 * reads as the catalog, so it adds no extra DB cost; React `cache()` makes the
 * page body and `generateMetadata` share one result per request (#438), so the
 * whole catalog is grouped once, not twice.
 */
const resolveSongHub = cache(async (rawSongKey: string): Promise<ResolvedSongHub | null> => {
  const requestedKey = tagFromSongKey(rawSongKey);
  if (!requestedKey) return null;
  // Alias-aware resolution (#200): a key derived from a known alias spelling
  // (romanization `odorupu`, kana drift `フォニィ`, a lyric mis-title
  // `踊ってない夜を知らない`) resolves to the canonical song's hub, so URLs
  // shared before the DB-level fold keep working. `canonicalTagForSongKey`
  // matches in song-key space (hyphenated multi-word aliases included) and is
  // a no-op for anything outside the curated synonym seed.
  const key = songKeyFromTag(canonicalTagForSongKey(requestedKey));
  if (!key) return null;

  const [catalog, roster] = await Promise.all([getMusicCatalog(), getTalents()]);

  // The SAME stoplist as the catalog's song grouping (Strict Lead rule from
  // #154): `KNOWN_SERIES` names are composed HERE — the domain layer never
  // imports ingestion code.
  const stoplist = buildSongTagStoplist({
    categories: STREAM_CATEGORIES,
    roster,
    seriesTags: KNOWN_SERIES.map((series) => series.canonical),
  });

  const hub = collectSongHub(catalog.videos, stoplist, key, canonicalTagForSongKey);
  if (!hub) return null;
  return { key, requestedKey, hub, roster, stoplist, statsAsOf: catalog.statsAsOf };
});

/** "1 video" / "{n} videos" — the dictionary's own singular/plural pair. */
function videosText(dict: Dictionary, count: number, locale: Locale): string {
  const sh = dict.music.songHub;
  if (count === 1) return sh.videoCountOne;
  return fillTemplate(sh.videoCountOther, { count: new Intl.NumberFormat(locale).format(count) });
}

function talentsText(dict: Dictionary, count: number, locale: Locale): string {
  const sh = dict.music.songHub;
  if (count === 1) return sh.talentCountOne;
  return fillTemplate(sh.talentCountOther, { count: new Intl.NumberFormat(locale).format(count) });
}

/** Never a song: a key of hyphens only normalizes to nothing, before any read. */
const SONG_KEY_SAMPLE = '-';

/**
 * One placeholder key, not one path per song: that would scale the build with
 * the catalog. Every real key is rendered on its first request, like the talent
 * pages. Cache Components needs at least one entry here before the page may read
 * `params` outside `<Suspense>` (#284). The placeholder is a 404 at build time.
 */
export function generateStaticParams() {
  return [{ songKey: SONG_KEY_SAMPLE }];
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { lang, songKey } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);

  // A malformed or unknown key is a 404. From here, not the page: see `missing/page.tsx`.
  const resolved = await resolveSongHub(songKey);
  if (!resolved) notFound();
  const { key, hub } = resolved;

  const videoCount = hub.originals.length + hub.covers.length;

  // Bespoke share card (issue #178): the song title + its "N videos · M talents"
  // reach, rendered by `/api/og/song` (relative — `metadataBase` resolves it).
  const ogImage = songOgImagePath(hub.displayName, videoCount, hub.talentCount, locale);

  // Bare song title — the layout template brands it (`フォニイ — HoloSphere`).
  return pageMetadata({
    locale,
    // Canonical uses the *canonical* key, so spelling/width variants of the
    // same song all point search engines at one URL.
    path: `/music/songs/${songKeySegment(key)}`,
    title: hub.displayName,
    description: songDescription(dict, hub, locale),
    image: { url: ogImage, alt: fullTitle(hub.displayName) },
  });
}

/** The page's description: the song, how many videos, and how many talents. */
function songDescription(dict: Dictionary, hub: SongHub, locale: Locale): string {
  return fillTemplate(dict.meta.songHubDescription, {
    name: hub.displayName,
    videos: videosText(dict, hub.originals.length + hub.covers.length, locale),
    talents: talentsText(dict, hub.talentCount, locale),
  });
}

/** Relative path to the song-hub OG image (`metadataBase` resolves it). */
function songOgImagePath(title: string, videos: number, talents: number, locale: Locale): string {
  const sp = new URLSearchParams({
    title,
    videos: String(videos),
    talents: String(talents),
    lang: locale,
  });
  return `/api/og/song?${sp.toString()}`;
}

/**
 * `/music/songs/[songKey]` — the song hub (epic #153, issue #156): one song,
 * with every video in posting order. The URL is the single source of truth
 * (`?sort= ?kind= ?all=`, plus `?shorts= ?karaoke=` from older links); data comes from the same two `use cache`
 * reads as the catalog, and everything else is pure `src/domain` derivation —
 * no per-request DB query, no YouTube API call, ever.
 *
 * Rendering: the hub is resolved once, before the `<Suspense>` boundary, so an
 * unknown key gets a real 404 status (#284): once the response streams, the
 * status is fixed at 200. The streamed part, which reads `searchParams`, is
 * handed that same hub and never looks it up again (#454). A second lookup
 * could disagree with the first if the catalog changed in between, and its
 * `notFound()` would then be a 404 page with a 200 status.
 */
export default async function SongHubPage({ params, searchParams }: PageProps) {
  const { songKey } = await params;
  const resolved = await resolveSongHub(songKey);
  if (!resolved) return <NotFound />;
  return (
    <Suspense
      fallback={
        <PageContainer gap="md" aria-busy="true" {...loadingPlaceholder}>
          <div className="h-5 w-40 animate-pulse rounded bg-white/10 motion-reduce:animate-none" />
          <div className="h-10 w-72 animate-pulse rounded bg-white/10 motion-reduce:animate-none" />
          <div className="h-11 w-96 max-w-full animate-pulse bg-white/5 motion-reduce:animate-none" />
          <div className="flex flex-col gap-4">
            {['a', 'b', 'c'].map((id) => (
              <div
                key={id}
                className="h-32 animate-pulse rounded-2xl border border-white/10 bg-white/[0.03] motion-reduce:animate-none"
              />
            ))}
          </div>
        </PageContainer>
      }
    >
      <SongHubContent params={params} searchParams={searchParams} resolved={resolved} />
    </Suspense>
  );
}

/** The streamed part of the page, drawn from the hub the page resolved. */
async function SongHubContent({
  params,
  searchParams,
  resolved,
}: PageProps & { resolved: ResolvedSongHub }) {
  const { lang } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);
  const sh = dict.music.songHub;
  const { key, requestedKey, hub, roster, stoplist, statsAsOf } = resolved;

  const view = parseSongHubSearchParams(await searchParams);

  // An alias URL is served at its canonical address instead (#200): one hub,
  // one public URL — search engines and shared links converge on the
  // canonical key. 308 keeps the view params via `songHubHref`.
  if (key !== requestedKey) {
    permanentRedirect(songHubHref(locale, key, view));
  }

  const group = hubVideos(hub);
  const number = new Intl.NumberFormat(locale);
  const talentsById = new Map(roster.map((talent) => [talent.id, talent]));
  const nameOf = (id: string): string => {
    const talent = talentsById.get(id);
    return talent ? localizedTalentName(talent, locale) : id;
  };

  // Facts about the whole song: the filters and the order never change them.
  // The same choice as search, also when videos share a time (#313).
  const first = firstPostOf(hub);
  // The whole song's numbers, as the buttons, the first video's card and the views
  // order show them (#445).
  const summary = buildSongSummary(
    hub.displayName,
    group,
    hub.talentCount,
    dict.summary.song,
    {
      number: (value) => number.format(value),
      date: (iso) => formatMusicDate(iso, locale),
      views: (value) => formatCount(value, locale),
      name: (video) => videoOwnerNames(video, nameOf, locale),
    },
    locale,
  );
  const art = pickSongArt(group, WALL_ART_COUNT);

  // Request-time "today" for the anniversary badges — derived in this
  // Suspense-bound body, never inside a `use cache` read.
  const now = new Date();
  const { videos, counts, total } = listSongVideos(group, view);
  const items: SongVideoItem[] = videos.map((video) => ({
    id: video.id,
    title: video.title,
    vertical: isShorts(video),
    kind: songDisplayKindOf(video),
    talents: [...new Set([video.hostId, ...video.participantIds])].map((id) => ({
      id,
      name: nameOf(id),
      href: talentsById.has(id) ? talentPath(locale, id) : null,
    })),
    startedAt: video.startedAt,
    viewCount: video.viewCount,
    // A view milestone would only repeat the view count.
    badges: anniversaryBadges(video, now).filter((badge) => badge.kind === 'anniversary'),
  }));

  // Changing the kind or the order starts from the first videos again.
  const hrefWith = (patch: Partial<SongHubView>) =>
    songHubHref(locale, key, { ...view, all: undefined, ...patch });
  const chips = [
    {
      key: 'all',
      label: fillTemplate(sh.videos.all, { count: number.format(total) }),
      // Already selected, it changes nothing, so it also keeps the list open.
      href: view.kind ? hrefWith({ kind: undefined }) : songHubHref(locale, key, view),
      selected: !view.kind,
    },
    ...SONG_KINDS.filter((kind) => counts[kind] > 0 || view.kind === kind).map((kind) => ({
      key: kind,
      label: fillTemplate(sh.videos.withCount, {
        label: dict.music.card[kind],
        count: number.format(counts[kind]),
      }),
      href: hrefWith({ kind: view.kind === kind ? undefined : kind }),
      selected: view.kind === kind,
    })),
  ];
  const isFiltered = Boolean(view.kind || view.shorts || view.karaoke);
  const allHref = view.all ? null : songHubHref(locale, key, { ...view, all: true });

  // ---- Cross-branch discovery (issue #176) --------------------------------
  // Grouped over the WHOLE song group (every version, view-filter-independent)
  // — the song's cross-branch reach is a stable fact, not a function of the
  // current Shorts/karaoke toggle. Empty (single-branch) → the section is absent.
  const crossBranchGroups: CrossBranchGroupView[] = crossBranchOf(
    [...hub.originals, ...hub.covers],
    roster,
  ).map((group) => ({
    branch: group.branch,
    branchLabel: BRANCH_LABELS[group.branch],
    versionCount: group.versionCount,
    talents: group.talents.map((entry) => {
      const talent = talentsById.get(entry.id);
      return talentRef(
        entry.id,
        { name: talent ? localizedTalentName(talent, locale) : entry.id, color: entry.color },
        talentPath(locale, entry.id),
      );
    }),
  }));

  // ---- Lives (#505) --------------------------------------------------------
  // The setlists are a list kept by hand, so nothing more is read. A title is this song
  // exactly when the live's page would link it here.
  const songLives = buildSongLives(
    LIVES,
    LIVE_SETLISTS,
    (title) => songKeyOfTitle(title, stoplist, canonicalTagForSongKey) === key,
  );
  const personOf = await livePeople(locale);
  const textOf = (places: readonly LocalizedText[]) =>
    places.map((place) => place[locale]).join(sh.lives.join);
  const toLiveItem = ({
    live,
    days,
    places,
    isMedley,
    singers,
    unknownIn,
  }: SongLive): SongLiveItem => ({
    slug: live.slug,
    href: livePath(locale, live.slug),
    title: live.title,
    date: shortLiveDates(days).join(sh.lives.join),
    startDate: days[0].startDate,
    place: textOf(places) || null,
    isMedley,
    singers:
      singers === null
        ? []
        : singers.kind === 'named'
          ? singers.people.map(({ performer, cities }) => ({
              person: personOf(performer),
              cities: textOf(cities) || null,
            }))
          : fillTemplate(sh.lives[singers.kind], { count: singers.count }),
    unknown:
      singers !== null && unknownIn.length === 0
        ? null
        : `${sh.lives.singersUnknown}${
            unknownIn.length > 0
              ? fillTemplate(sh.lives.inPlaces, { places: textOf(unknownIn) })
              : ''
          }`,
  });

  const statsAsOfText = statsAsOf
    ? fillTemplate(dict.music.footer.dataAsOf, {
        date: new Intl.DateTimeFormat(locale, {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
          timeZone: JAPAN_TIME_ZONE,
        }).format(new Date(statsAsOf)),
      })
    : null;

  // The song and the videos on screen, as their cards show them (#440, #441).
  const siteUrl = getSiteUrl();
  const songPath = songHubHref(locale, key);
  const structuredData = [
    buildSongJsonLd({
      siteUrl,
      path: songPath,
      name: hub.displayName,
      description: songDescription(dict, hub, locale),
      recordings: shownSongVideos(items, allHref),
    }),
    buildBreadcrumbJsonLd(siteUrl, [
      { name: SITE_NAME, path: `/${locale}` },
      { name: dict.meta.musicTitle, path: `/${locale}/music` },
      { name: dict.songs.title, path: `/${locale}/music/songs` },
      { name: hub.displayName, path: songPath },
    ]),
  ];

  return (
    <PageContainer gap="lg">
      {structuredData.map((data) => (
        <JsonLd key={data['@type']} data={data} />
      ))}
      {art[0] ? <Backdrop art={[art[0]]} /> : null}

      <div className="flex flex-col gap-8 lg:flex-row lg:items-center lg:gap-12">
        <header className="flex min-w-0 flex-1 flex-col items-start">
          <Breadcrumb
            href={`/${locale}/music`}
            label={sh.backToMusic}
            navLabel={dict.nav.breadcrumb}
            testId="back-to-music"
          />
          <h1
            className={cn(
              'mt-5 font-light text-accent [overflow-wrap:anywhere]',
              displayTitleClass(hub.displayName),
            )}
            data-testid="song-hub-title"
          >
            {hub.displayName}
          </h1>
          {/* What the page holds, in place of the counts (#445): 16px on a phone, 18px from
            lg, at most 30em wide. */}
          <p className="mt-5 max-w-[30em] leading-[1.7] lg:text-lg" data-testid="song-hub-summary">
            <SummaryText summary={summary} />
          </p>
          {first ? (
            <a
              href={`https://www.youtube.com/watch?v=${first.id}`}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="song-watch-first"
              className="mt-6 inline-flex min-h-12 items-center bg-accent px-6 font-medium text-on-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-4"
            >
              {sh.watchFirst}
            </a>
          ) : null}
        </header>
        <div className="w-full shrink-0 lg:w-[60%]">
          <SongWall columns={buildSongWall(art)} />
        </div>
      </div>

      <SongVideos
        videos={items}
        sort={view.sort}
        sortHref={hrefWith({ sort: view.sort === 'views' ? 'chrono' : 'views' })}
        chips={chips}
        clearHref={
          isFiltered ? hrefWith({ kind: undefined, shorts: undefined, karaoke: undefined }) : null
        }
        allHref={allHref}
        asOf={statsAsOfText}
        locale={locale}
        labels={sh.videos}
        cardLabels={dict.music.card}
        anniversaryLabels={dict.music.anniversary}
      />

      <SongLives lives={songLives.map(toLiveItem)} labels={sh.lives} />

      <CrossBranchCovers groups={crossBranchGroups} labels={sh.crossBranch} />

      <p className="text-muted text-xs" data-testid="song-hub-caveat">
        {sh.footer.caveat}
      </p>
    </PageContainer>
  );
}
