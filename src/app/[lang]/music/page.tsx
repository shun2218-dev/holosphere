import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';

import { MusicFacetBar } from '@/components/MusicFacetBar/MusicFacetBar';
import { MusicGrid, type MusicGridShortcut } from '@/components/MusicGrid/MusicGrid';
import { MusicPagination } from '@/components/MusicPagination/MusicPagination';
import { MusicSearchForm } from '@/components/MusicSearchForm/MusicSearchForm';
import { SongRankingCard, type SongRankingRow } from '@/components/SongRankingCard/SongRankingCard';
import { PageContainer } from '@/components/ui/PageContainer';
import { PageHeader } from '@/components/ui/PageHeader';
import type { VideoCardData } from '@/components/VideoCard/VideoCard';
import { getMostCoveredSongs, getMusicCatalog, getMusicRankings, getTalents } from '@/db/queries';
import { coverCountsBySongKey, primarySongKeyOf } from '@/domain/song/cover-counts';
import { anniversaryBadges } from '@/domain/song/song-anniversary';
import { buildPassedDownRows } from '@/domain/song/song-ranking';
import { songHubHref } from '@/domain/song/song-url';
import { STREAM_CATEGORIES } from '@/domain/tag/tags';
import {
  buildFacetCounts,
  buildSongTagStoplist,
  filterMusicItems,
  isDance,
  paginate,
  songDisplayKindOf,
} from '@/domain/video/music';
import { musicCatalogHref, parseMusicSearchParams } from '@/domain/video/video-url';
import { DEFAULT_LOCALE, isLocale, type Locale, localeAlternates } from '@/i18n/config';
import { getDictionary } from '@/i18n/get-dictionary';
import { localizedTalentName } from '@/i18n/talent-name';
import type { Dictionary } from '@/i18n/types';
import { KNOWN_SERIES } from '@/ingestion/tags';
import { fillTemplate } from '@/utils/template';

interface PageProps {
  params: Promise<{ lang: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { lang } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);
  // Bare segment title — the layout template brands it (`Music — HoloSphere`);
  // OG/Twitter inherit the layout's brand block + root card (see analytics/page).
  return {
    title: dict.meta.musicTitle,
    description: dict.meta.musicDescription,
    alternates: localeAlternates(locale, '/music'),
  };
}

/** Fallback dot color for a video whose host is missing from the roster. */
const UNKNOWN_TALENT_COLOR = '#a1a1aa';

/** How many songs each discovery board shows on desktop (mobile shows {@link MOBILE_BOARD_SIZE}). */
const RISING_BOARD_SIZE = 5;
/** Rows shown below the `sm` breakpoint on each discovery board (issue #159). */
const MOBILE_BOARD_SIZE = 3;
/** Singer names spelled out on a passed-down row before collapsing the rest into "+N". */
const MAX_VISIBLE_SINGERS = 3;

const formatCompact = (value: number, locale: Locale): string =>
  new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(value);

const formatMusicDay = (iso: string, locale: Locale): string =>
  new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'short', day: 'numeric' }).format(
    new Date(iso),
  );

/**
 * `/music` — the catalog page (epic #153, issue #155). The URL is the single
 * source of truth (`?q= ?type= ?mode= ?shorts= ?karaoke= ?branch= ?page=`), so
 * the whole pipeline is: parse URL → cached reads → pure in-memory derivation.
 *
 * Rendering: the header/shell prerenders statically (locale params come from
 * the layout's `generateStaticParams`); only {@link MusicCatalog} — the part
 * that reads `searchParams` — is request-bound, so it sits under `<Suspense>`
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
    <PageContainer gap="md">
      <PageHeader title={dict.music.title} intro={dict.music.intro} />
      <Suspense
        fallback={
          <div className="flex flex-col gap-6" aria-busy="true">
            <div className="h-10 w-full max-w-xl animate-pulse rounded-full bg-white/5 motion-reduce:animate-none" />
            <div className="h-24 animate-pulse rounded-2xl bg-white/[0.04] motion-reduce:animate-none" />
            <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
              {['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((id) => (
                <div
                  key={id}
                  className="aspect-[3/4] animate-pulse rounded-2xl border border-white/10 bg-white/[0.03] motion-reduce:animate-none"
                />
              ))}
            </div>
          </div>
        }
      >
        <MusicCatalog locale={locale} dict={dict} searchParams={searchParams} />
      </Suspense>
    </PageContainer>
  );
}

async function MusicCatalog({
  locale,
  dict,
  searchParams,
}: {
  locale: Locale;
  dict: Dictionary;
  searchParams: PageProps['searchParams'];
}) {
  const { filter, page } = parseMusicSearchParams(await searchParams);

  // Cached (`use cache`) reads: the whole-slice catalog + roster, plus the two nightly-derived
  // discovery boards (#159) — the rising snapshot and the most-covered songs. All read the DB only.
  const [catalog, roster, rankings, coveredSongs] = await Promise.all([
    getMusicCatalog(),
    getTalents(),
    getMusicRankings(),
    getMostCoveredSongs(),
  ]);

  // Dance covers (踊ってみた) carry the ambiguous `cover` category tag but are neither
  // 歌ってみた nor オリジナル曲, so they are excluded from the catalog grid + facet counts
  // (issue #185). Applied HERE, not inside `filterMusicItems`, because the song hub shares
  // that helper and must keep dance versions (with a 踊ってみた label). The full slice still
  // feeds `coverCounts` + the nightly discovery boards below, so the "see other covers (N)"
  // figure stays consistent with the hub.
  const catalogVideos = catalog.videos.filter((video) => !isDance(video));

  // Filter/counts use the RAW roster: `filterMusicItems` searches both `name`
  // and `nameJp` itself, so pre-localizing here would only *lose* the romanized
  // name from ja-locale search. Display names are localized per card below.
  const filtered = filterMusicItems(catalogVideos, filter, roster);
  const counts = buildFacetCounts(catalogVideos, filter, roster);
  const { items, page: currentPage, totalPages, totalCount } = paginate(filtered, page);

  // Song-name tags = tags minus the stoplist (categories + format markers +
  // series + talent names). `KNOWN_SERIES` names are composed HERE — the domain
  // layer never imports ingestion code (issue #154 layering rule).
  const stoplist = buildSongTagStoplist({
    categories: STREAM_CATEGORIES,
    roster,
    seriesTags: KNOWN_SERIES.map((series) => series.canonical),
  });

  // Catalog-wide cover count per canonical song key (self included) — the (N)
  // behind "see other covers". Built over the *whole* slice, not the current
  // filter, so the count is stable across views.
  const coverCounts = coverCountsBySongKey(catalog.videos, stoplist);

  const talentsById = new Map(roster.map((talent) => [talent.id, talent]));
  // Request-time "today" for the anniversary badges — this catalog body is the
  // dynamic (Suspense-bound) grid, never a `use cache` read.
  const now = new Date();
  const cards: VideoCardData[] = items.map((video) => {
    const talent = talentsById.get(video.hostId);
    const songKey = primarySongKeyOf(video, stoplist);
    return {
      id: video.id,
      title: video.title,
      // Badge kind: 踊ってみた reads as dance, else the stored cover/original category.
      kind: songDisplayKindOf(video),
      talentName: talent ? localizedTalentName(talent, locale) : video.hostId,
      talentId: video.hostId,
      talentColor: talent?.color ?? UNKNOWN_TALENT_COLOR,
      startedAt: video.startedAt,
      durationMin: video.durationMin,
      viewCount: video.viewCount,
      likeCount: video.likeCount,
      commentCount: video.commentCount,
      songKey,
      coverCount: songKey ? (coverCounts.get(songKey) ?? 0) : 0,
      badges: anniversaryBadges(video, now),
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

  const statsAsOf = catalog.statsAsOf
    ? fillTemplate(dict.music.footer.dataAsOf, {
        date: new Intl.DateTimeFormat(locale, {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
        }).format(new Date(catalog.statsAsOf)),
      })
    : null;

  // Now Rising: Music (#159) — the top rising songs by recent view growth, each linking to its hub
  // (play is hub → version, within 3 taps). Metric + provenance notes are localized here so the card
  // stays a thin renderer; the "since tracking began" note carries the young-history caveat.
  const risingRows: SongRankingRow[] = rankings.rising7d
    .slice(0, RISING_BOARD_SIZE)
    .map((entry) => ({
      songKey: entry.songKey,
      displayName: entry.displayName,
      href: songHubHref(locale, entry.songKey),
      metricIcon: 'caret-up',
      metric: fillTemplate(dict.music.rising.viewsGained, {
        count: formatCompact(entry.viewsGained, locale),
      }),
    }));
  const risingSince = rankings.observationStart
    ? fillTemplate(dict.music.rising.since, {
        date: formatMusicDay(rankings.observationStart, locale),
      })
    : null;
  const risingAsOf = rankings.computedAt
    ? fillTemplate(dict.music.footer.dataAsOf, {
        date: formatMusicDay(rankings.computedAt, locale),
      })
    : null;

  // 歌い継がれた曲 / Passed down (#159) — songs ordered only by how widely they've been covered; each
  // row lists its singers in first-sung order (no rank on any talent, hard gate G3) plus the sample
  // size (N versions · M singers). The singer count and enumeration both use the distinct hosts, so
  // the "+N more" overflow stays consistent with the headline figure.
  const passedRows: SongRankingRow[] = buildPassedDownRows(
    coveredSongs.map((song) => ({
      songKey: song.songKey,
      displayName: song.displayName,
      videoCount: song.videoCount,
      talentCount: song.talentCount,
      versions: song.videos.map((video) => ({ hostId: video.hostId, startedAt: video.startedAt })),
    })),
  ).map((row) => {
    const shown = row.singerIds
      .slice(0, MAX_VISIBLE_SINGERS)
      .map((id) => {
        const singer = talentsById.get(id);
        return singer ? localizedTalentName(singer, locale) : id;
      })
      .join(', ');
    const overflow = row.singerIds.length - MAX_VISIBLE_SINGERS;
    return {
      songKey: row.songKey,
      displayName: row.displayName,
      href: songHubHref(locale, row.songKey),
      metric: `${fillTemplate(dict.music.passedDown.versions, { count: row.videoCount })} · ${fillTemplate(
        dict.music.passedDown.singers,
        { count: row.singerIds.length },
      )}`,
      detail:
        overflow > 0
          ? `${shown} ${fillTemplate(dict.music.passedDown.moreSingers, { count: overflow })}`
          : shown,
    };
  });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <MusicSearchForm lang={locale} filter={filter} labels={dict.music.search} />
        {/* The sibling collection: this page lists videos, that one lists the
            songs they are versions of (docs/OOUI_MODEL.md §3.2). */}
        <Link
          href={`/${locale}/music/songs`}
          data-testid="music-songs-link"
          className="text-sm text-fuchsia-300 underline-offset-2 transition hover:text-fuchsia-200 hover:underline motion-reduce:transition-none"
        >
          {dict.songs.title}
        </Link>
      </div>

      {/* Discovery boards (#159), directly below the search form: rising songs to play + the songs the
          roster keeps singing. Both read nightly-derived data (never the request path). */}
      <div className="grid gap-6 lg:grid-cols-2">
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

      <MusicFacetBar
        lang={locale}
        filter={filter}
        counts={counts}
        labels={dict.music.facets}
        locale={locale}
      />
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
        totalCount={totalCount}
        labels={dict.music.pagination}
        locale={locale}
      />
      <footer className="flex flex-col gap-1 text-xs text-white/40">
        {statsAsOf && <p data-testid="music-as-of">{statsAsOf}</p>}
        <p data-testid="music-caveat">{dict.music.footer.caveat}</p>
      </footer>
    </div>
  );
}
