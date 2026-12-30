import type { Metadata } from 'next';
import { cache } from 'react';

import { Backdrop } from '@/components/Backdrop/Backdrop';
import { MusicFacetBar } from '@/components/MusicFacetBar/MusicFacetBar';
import { MusicGrid, type MusicGridShortcut } from '@/components/MusicGrid/MusicGrid';
import { MusicPagination } from '@/components/MusicPagination/MusicPagination';
import { MusicSearchForm } from '@/components/MusicSearchForm/MusicSearchForm';
import { PageSuspense } from '@/components/PageLoading/PageSuspense';
import { SongMatch, type SongMatchData } from '@/components/SongMatch/SongMatch';
import { SongRankingCard, type SongRankingRow } from '@/components/SongRankingCard/SongRankingCard';
import { TalentMatches } from '@/components/TalentMatches/TalentMatches';
import { LIST_CHIPS, LIST_PAGE, LIST_SEARCH } from '@/components/ui/list-page';
import type { VideoCardData } from '@/components/VideoCard/VideoCard';
import { ROSTER_ORDER } from '@/data/roster-order';
import { videoOwnerIds } from '@/data/shared-channel';
import { getMusicCatalog, getMusicRankings, getTalents } from '@/db/queries';
import { JAPAN_TIME_ZONE } from '@/domain/japan-year';
import { primarySongKeyOf } from '@/domain/song/cover-counts';
import { anniversaryBadges } from '@/domain/song/song-anniversary';
import { heroArtOf, pickSongHero } from '@/domain/song/song-hero';
import { collectSongHub, firstPostOf, hubVideos } from '@/domain/song/song-hub';
import { buildPassedDownRows, passedDownSongs } from '@/domain/song/song-ranking';
import { searchSongKeys, videoIdsOfSongs } from '@/domain/song/song-search';
import { groupSongs } from '@/domain/song/song-tags';
import { songHubHref } from '@/domain/song/song-url';
import { currentRisingSongs } from '@/domain/song/stored-songs';
import { STREAM_CATEGORIES } from '@/domain/tag/tags';
import { filterTalents, groupTalentsByBranch } from '@/domain/talent/talent-directory';
import { talentPath } from '@/domain/talent/talent-url';
import {
  buildFacetCounts,
  buildSongTagStoplist,
  filterMusicItems,
  isDance,
  isShorts,
  paginate,
  songDisplayKindOf,
} from '@/domain/video/music';
import { musicCatalogHref, parseMusicSearchParams } from '@/domain/video/video-url';
import { DEFAULT_LOCALE, isLocale, type Locale } from '@/i18n/config';
import { getDictionary } from '@/i18n/get-dictionary';
import { localizedTalentName, videoOwnerNames } from '@/i18n/talent-name';
import type { Dictionary } from '@/i18n/types';
import { canonicalTagForSongKey, KNOWN_SERIES } from '@/ingestion/tags';
import { JsonLd } from '@/seo/JsonLd';
import { buildBreadcrumbJsonLd } from '@/seo/json-ld';
import { pageMetadata } from '@/seo/page-metadata';
import { getSiteUrl, SITE_NAME } from '@/site';
import { formatCount } from '@/utils/format';
import { fillTemplate } from '@/utils/template';

import { MusicCount, MusicHeader } from '../music-header';

interface PageProps {
  params: Promise<{ lang: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { lang } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);
  // Bare segment title — the layout template brands it (`Music — HoloSphere`).
  return pageMetadata({
    locale,
    path: '/music',
    title: dict.meta.musicTitle,
    description: dict.meta.musicDescription,
  });
}

/** Fallback dot color for a video whose host is missing from the roster. */
const UNKNOWN_TALENT_COLOR = '#a1a1aa';

/** How many songs each discovery board shows on desktop (mobile shows {@link MOBILE_BOARD_SIZE}). */
const RISING_BOARD_SIZE = 5;
/** Rows shown below the `sm` breakpoint on each discovery board (issue #159). */
const MOBILE_BOARD_SIZE = 3;
/** Singer names spelled out on a passed-down row before collapsing the rest into "+N". */
const MAX_VISIBLE_SINGERS = 3;
/** The large song match plus the links beside it. */
const SONG_MATCHES = 6;
const TALENT_MATCHES = 8;

/** The day in Japan, like the cards (#309). */
const formatMusicDay = (iso: string, locale: Locale): string =>
  new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: JAPAN_TIME_ZONE,
  }).format(new Date(iso));

/**
 * `/music` — the catalog page (epic #153, issue #155). The URL is the single
 * source of truth (`?q= ?type= ?mode= ?shorts= ?karaoke= ?branch= ?page=`), so
 * the whole pipeline is: parse URL → cached reads → pure in-memory derivation.
 *
 * Rendering: the header/shell prerenders statically (locale params come from
 * the layout's `generateStaticParams`); only {@link MusicCatalog} and the
 * count beside the title read `searchParams` and are request-bound, so they sit under `<Suspense>`
 * exactly like the talent page's params-bound content (Cache Components'
 * blocking-route rule).
 *
 * Data: `getMusicCatalog()` + `getTalents()` only — both `use cache` reads.
 * Search/facets/paging/song-grouping are pure `src/domain` derivations, so
 * arbitrary `?q=` never mints new cache keys and there is **no** per-request DB
 * query or YouTube API call anywhere on this path.
 */
export default async function MusicPage({ params, searchParams }: PageProps) {
  const { lang } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);

  return (
    <main className={LIST_PAGE}>
      <JsonLd
        data={buildBreadcrumbJsonLd(getSiteUrl(), [
          { name: SITE_NAME, path: `/${locale}` },
          { name: dict.meta.musicTitle, path: `/${locale}/music` },
        ])}
      />
      <MusicHeader
        locale={locale}
        dict={dict}
        view="videos"
        count={<VideoCount locale={locale} dict={dict} searchParams={searchParams} />}
      />
      <PageSuspense>
        <MusicCatalog locale={locale} dict={dict} searchParams={searchParams} />
      </PageSuspense>
    </main>
  );
}

interface CatalogProps {
  locale: Locale;
  dict: Dictionary;
  searchParams: PageProps['searchParams'];
}

/**
 * The videos the address asks for. `cache` works this out once per request for its two
 * readers, the count beside the title and the list: both pass the same promise.
 */
const findVideos = cache(async (searchParams: PageProps['searchParams']) => {
  const { filter, page } = parseMusicSearchParams(await searchParams);
  // Cached (`use cache`) reads of the DB: the whole-slice catalog and the roster.
  const [catalog, roster] = await Promise.all([getMusicCatalog(), getTalents()]);

  // Dance covers (踊ってみた) carry the ambiguous `cover` category tag but are neither
  // 歌ってみた nor オリジナル曲, so they are excluded from the catalog grid + facet counts
  // (issue #185). Applied HERE, not inside `filterMusicItems`, because the song hub shares
  // that helper and must keep dance versions (with a 踊ってみた label). `songGroups` below
  // still uses the full slice, so the "see other covers (N)" figure and the passed-down board
  // stay consistent with the hub.
  const catalogVideos = catalog.videos.filter((video) => !isDance(video));

  // Song-name tags = tags minus the stoplist (categories + format markers +
  // series + talent names). `KNOWN_SERIES` names are composed HERE — the domain
  // layer never imports ingestion code (issue #154 layering rule).
  const stoplist = buildSongTagStoplist({
    categories: STREAM_CATEGORIES,
    roster,
    seriesTags: KNOWN_SERIES.map((series) => series.canonical),
  });

  // Every song in the *whole* slice, not the current filter, so the (N) behind
  // "see other covers" (self included) is stable across views. Search and the
  // passed-down board use it too, so the catalog is grouped only once.
  const songGroups = groupSongs(catalog.videos, stoplist, canonicalTagForSongKey);
  const matchedKeys = searchSongKeys(filter.q, songGroups, canonicalTagForSongKey);
  const songVideoIds = videoIdsOfSongs(songGroups, matchedKeys);

  // Filter/counts use the RAW roster: `filterMusicItems` searches both `name`
  // and `nameJp` itself, so pre-localizing here would only *lose* the romanized
  // name from ja-locale search. Display names are localized per card below.
  const filtered = filterMusicItems(catalogVideos, filter, roster, songVideoIds);
  return {
    filter,
    page,
    statsAsOf: catalog.statsAsOf,
    roster,
    catalogVideos,
    stoplist,
    songGroups,
    matchedKeys,
    songVideoIds,
    filtered,
  };
});

/** Beside the title without a search. With one, the videos have a heading of their own. */
async function VideoCount({ locale, dict, searchParams }: CatalogProps) {
  const { filter, filtered } = await findVideos(searchParams);
  if (filter.q) return null;
  const { countOne, countOther } = dict.music;
  return <MusicCount count={filtered.length} one={countOne} other={countOther} locale={locale} />;
}

async function MusicCatalog({ locale, dict, searchParams }: CatalogProps) {
  const {
    filter,
    page,
    statsAsOf: statsDate,
    roster,
    catalogVideos,
    stoplist,
    songGroups,
    matchedKeys,
    songVideoIds,
    filtered,
  } = await findVideos(searchParams);
  // The nightly rising snapshot (#159). The boards show only without a search.
  const rankings = filter.q ? null : await getMusicRankings();
  const counts = buildFacetCounts(catalogVideos, filter, roster, songVideoIds);
  const { items, page: currentPage, totalPages, totalCount } = paginate(filtered, page);

  const talentsById = new Map(roster.map((talent) => [talent.id, talent]));
  const nameOf = (id: string): string => {
    const talent = talentsById.get(id);
    return talent ? localizedTalentName(talent, locale) : id;
  };
  const number = new Intl.NumberFormat(locale);

  // The songs and talents this search is about. They ignore the filters: they
  // answer "what is this", and the video list below answers "which videos".
  const songMatches = matchedKeys.slice(0, SONG_MATCHES).flatMap((key) => {
    const videos = songGroups.get(key)?.videos ?? [];
    const hub = collectSongHub(videos, stoplist, key, canonicalTagForSongKey);
    return hub ? [{ key, hub }] : [];
  });
  const [topMatch, ...otherMatches] = songMatches;
  let songMatch: SongMatchData | null = null;
  const songVideos = topMatch ? hubVideos(topMatch.hub) : [];
  // The same choice as the song page, also when videos share a time (#313).
  const firstVideo = topMatch ? firstPostOf(topMatch.hub) : null;
  if (topMatch && firstVideo) {
    const { key, hub } = topMatch;
    // The same video as at the top of the song's page (#616).
    const hero = pickSongHero(songVideos);
    // An original that isn't the first is named itself, so the text fits its picture. A
    // cover is the first poster's own, so the text still names their first post.
    const original =
      hero && hero.id !== firstVideo.id && songDisplayKindOf(hero) === 'original' ? hero : null;
    const named = original ?? firstVideo;
    songMatch = {
      title: hub.displayName,
      href: songHubHref(locale, key),
      summary: fillTemplate(dict.music.results.songSummary, {
        talents: number.format(hub.talentCount),
        videos: number.format(songVideos.length),
      }),
      post: fillTemplate(dict.music.results[original ? 'songOriginal' : 'songFirst'], {
        name: videoOwnerNames(named, nameOf, locale),
        date: formatMusicDay(named.startedAt, locale),
      }),
      art: heroArtOf(hero),
    };
  }
  const talentMatches = filter.q?.trim()
    ? groupTalentsByBranch(filterTalents(roster, { q: filter.q }), ROSTER_ORDER)
        .flatMap((group) => group.talents)
        .slice(0, TALENT_MATCHES)
        .map((talent) => ({
          id: talent.id,
          name: localizedTalentName(talent, locale),
          color: talent.color,
          href: talentPath(locale, talent.id),
        }))
    : [];
  // Request-time "today" for the anniversary badges — this catalog body is the
  // dynamic (Suspense-bound) grid, never a `use cache` read.
  const now = new Date();
  const cards: VideoCardData[] = items.map((video) => {
    // The host first: on a shared channel, a video of both names both (#532).
    const [ownerId, coOwnerId] = videoOwnerIds(video);
    const songKey = primarySongKeyOf(video, stoplist, canonicalTagForSongKey);
    return {
      id: video.id,
      title: video.title,
      // Badge kind: 踊ってみた reads as dance, else the stored cover/original category.
      kind: songDisplayKindOf(video),
      talentName: nameOf(ownerId),
      talentId: ownerId,
      talentColor: talentsById.get(ownerId)?.color ?? UNKNOWN_TALENT_COLOR,
      ...(coOwnerId ? { coOwner: { id: coOwnerId, name: nameOf(coOwnerId) } } : {}),
      startedAt: video.startedAt,
      durationMin: video.durationMin,
      viewCount: video.viewCount,
      songKey,
      coverCount: songKey ? (songGroups.get(songKey)?.videos.length ?? 0) : 0,
      // A view milestone would only repeat the view count on the card.
      badges: anniversaryBadges(video, now).filter((badge) => badge.kind === 'anniversary'),
    };
  });

  // Encouraging empty-state shortcuts: only the moves that would actually widen
  // this view (drop filters / include the default-hidden slices / clear search).
  const emptyShortcuts: MusicGridShortcut[] = [];
  if (totalCount === 0) {
    emptyShortcuts.push({ label: dict.music.grid.resetAll, href: musicCatalogHref(locale) });
    if ((filter.shorts ?? 'exclude') === 'exclude') {
      emptyShortcuts.push({
        label: dict.music.grid.includeShorts,
        href: musicCatalogHref(locale, { ...filter, shorts: 'include' }),
      });
    }
    if (!filter.karaoke) {
      emptyShortcuts.push({
        label: dict.music.grid.includeKaraoke,
        href: musicCatalogHref(locale, { ...filter, karaoke: true }),
      });
    }
    if (filter.q) {
      emptyShortcuts.push({
        label: dict.music.grid.clearSearch,
        href: musicCatalogHref(locale, { ...filter, q: undefined }),
      });
    }
  }

  const statsAsOf = statsDate
    ? fillTemplate(dict.music.footer.dataAsOf, {
        date: new Intl.DateTimeFormat(locale, {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
          timeZone: JAPAN_TIME_ZONE,
        }).format(new Date(statsDate)),
      })
    : null;

  // Now Rising: Music (#159) — the top rising songs by recent view growth, each linking to its hub
  // (play is hub → version, within 3 taps). Metric + provenance notes are localized here so the card
  // stays a thin renderer; the "since tracking began" note carries the young-history caveat.
  const risingRows: SongRankingRow[] = currentRisingSongs(
    rankings?.rising7d ?? [],
    canonicalTagForSongKey,
  )
    .slice(0, RISING_BOARD_SIZE)
    .map((entry) => ({
      songKey: entry.songKey,
      displayName: entry.displayName,
      href: songHubHref(locale, entry.songKey),
      metricIcon: 'caret-up',
      metric: fillTemplate(dict.music.rising.viewsGained, {
        count: formatCount(entry.viewsGained, locale),
      }),
    }));
  const risingSince = rankings?.observationStart
    ? fillTemplate(dict.music.rising.since, {
        date: formatMusicDay(rankings.observationStart, locale),
      })
    : null;
  const risingAsOf = rankings?.computedAt
    ? fillTemplate(dict.music.rising.computedAt, {
        date: formatMusicDay(rankings.computedAt, locale),
      })
    : null;

  // 歌い継がれた曲 / Passed down (#159) — songs ordered only by how widely they've been covered; each
  // row lists its first hosts in first-sung order (no rank on any talent, hard gate G3) plus the
  // sample size (N versions · M singers). M counts everyone who took part, like the song pages, and
  // "+N more" is the rest of that same number.
  const passedRows: SongRankingRow[] = buildPassedDownRows(
    // Shown on every page without a search, like the rising songs.
    filter.q ? [] : passedDownSongs(songGroups, stoplist, canonicalTagForSongKey),
  ).map((row) => {
    const visible = row.singerIds.slice(0, MAX_VISIBLE_SINGERS);
    const shown = visible
      .map((id) => {
        const singer = talentsById.get(id);
        return singer ? localizedTalentName(singer, locale) : id;
      })
      .join(locale === 'ja' ? '、' : ', ');
    const overflow = row.talentCount - visible.length;
    return {
      songKey: row.songKey,
      displayName: row.displayName,
      href: songHubHref(locale, row.songKey),
      metric: `${fillTemplate(dict.music.passedDown.versions, { count: row.videoCount })}${locale === 'ja' ? '、' : ', '}${fillTemplate(
        dict.music.passedDown.singers,
        { count: row.talentCount },
      )}`,
      detail:
        overflow > 0
          ? `${shown} ${fillTemplate(dict.music.passedDown.moreSingers, { count: overflow })}`
          : shown,
    };
  });

  const videosHeading = fillTemplate(dict.music.results.videos, {
    count: number.format(totalCount),
  });
  const backdrop =
    songMatch?.art ??
    (items[0] ? { videoId: items[0].id, vertical: isShorts(items[0]) } : undefined);

  return (
    <>
      {backdrop ? <Backdrop art={[backdrop]} /> : null}
      <MusicSearchForm
        lang={locale}
        filter={filter}
        labels={dict.music.search}
        result={videosHeading}
        className={LIST_SEARCH}
      />

      {songMatch || talentMatches.length > 0 ? (
        <div className="mt-10 flex flex-col gap-10">
          {songMatch ? (
            <SongMatch
              song={songMatch}
              others={otherMatches.map(({ key, hub }) => ({
                title: hub.displayName,
                href: songHubHref(locale, key),
              }))}
              othersLabel={dict.music.results.otherSongs}
            />
          ) : null}
          <TalentMatches heading={dict.music.results.talents} talents={talentMatches} />
        </div>
      ) : null}

      <section aria-labelledby="music-videos" className={filter.q ? 'mt-10' : undefined}>
        {/* Shown only after a search, when it comes below the songs and the talents. Without
            one, the title says the count. */}
        <h2
          id="music-videos"
          className={filter.q ? 'font-light text-2xl tabular-nums tracking-[-0.02em]' : 'sr-only'}
          data-testid="music-video-count"
        >
          {videosHeading}
        </h2>
        <MusicFacetBar
          lang={locale}
          filter={filter}
          counts={counts}
          labels={dict.music.facets}
          locale={locale}
          className={LIST_CHIPS}
        />
        <div className="mt-5 flex flex-col gap-5">
          <MusicGrid
            videos={cards}
            locale={locale}
            labels={dict.music.grid}
            cardLabels={dict.music.card}
            anniversaryLabels={dict.music.anniversary}
            emptyShortcuts={emptyShortcuts}
          />
          <MusicPagination
            lang={locale}
            filter={filter}
            page={currentPage}
            totalPages={totalPages}
            labels={dict.music.pagination}
            locale={locale}
          />
        </div>
      </section>

      {/* Discovery boards (#159): only when nothing is searched, below the videos. */}
      {filter.q ? null : (
        <div className="mt-10 grid gap-6 lg:grid-cols-2">
          <SongRankingCard
            testId="music-rising"
            heading={dict.music.rising.heading}
            sub={dict.music.rising.sub}
            rows={risingRows}
            emptyText={dict.music.rising.empty}
            since={risingSince}
            dataAsOf={risingAsOf}
            listAria={dict.music.rising.listAria}
            mobileVisible={MOBILE_BOARD_SIZE}
          />
          <SongRankingCard
            testId="music-passed-down"
            heading={dict.music.passedDown.heading}
            sub={dict.music.passedDown.sub}
            rows={passedRows}
            emptyText={dict.music.passedDown.empty}
            listAria={dict.music.passedDown.listAria}
            mobileVisible={MOBILE_BOARD_SIZE}
          />
        </div>
      )}
      <footer className="mt-10 flex flex-col gap-1 text-xs text-muted">
        {statsAsOf && <p data-testid="music-as-of">{statsAsOf}</p>}
        <p data-testid="music-caveat">{dict.music.footer.caveat}</p>
      </footer>
    </>
  );
}
