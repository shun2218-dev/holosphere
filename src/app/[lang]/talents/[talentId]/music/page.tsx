import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { Backdrop } from '@/components/Backdrop/Backdrop';
import { MusicFacetBar } from '@/components/MusicFacetBar/MusicFacetBar';
import { MusicGrid, type MusicGridShortcut } from '@/components/MusicGrid/MusicGrid';
import { MusicPagination } from '@/components/MusicPagination/MusicPagination';
import { MusicSearchForm } from '@/components/MusicSearchForm/MusicSearchForm';
import { OshiSongTop, type OshiSongTopRow } from '@/components/OshiSongTop/OshiSongTop';
import {
  type SongHistoryEntryView,
  SongHistoryTimeline,
} from '@/components/SongHistoryTimeline/SongHistoryTimeline';
import { TalentTheme } from '@/components/TalentTheme/TalentTheme';
import { Breadcrumb } from '@/components/ui/Breadcrumb/Breadcrumb';
import { PageContainer } from '@/components/ui/PageContainer';
import type { VideoCardData } from '@/components/VideoCard/VideoCard';
import { getMusicCatalog, getTalents } from '@/db/queries';
import { primarySongKeyOf } from '@/domain/song/cover-counts';
import { buildOshiTop } from '@/domain/song/oshi-song-top';
import { anniversaryBadges } from '@/domain/song/song-anniversary';
import { buildSongHistory } from '@/domain/song/song-history';
import { searchSongKeys, videoIdsOfSongs } from '@/domain/song/song-search';
import { groupSongs } from '@/domain/song/song-tags';
import { STREAM_CATEGORIES } from '@/domain/tag/tags';
import { buildMusicHighlights } from '@/domain/talent/music-highlights';
import { talentTheme } from '@/domain/talent/talent-theme';
import { musicTalentPath, talentPath, talentsHref } from '@/domain/talent/talent-url';
import type { Talent } from '@/domain/types';
import {
  buildFacetCounts,
  buildSongTagStoplist,
  filterMusicItems,
  listSongs,
  type MusicVideo,
  musicKindOf,
  paginate,
  songDisplayKindOf,
} from '@/domain/video/music';
import { musicCatalogHref, musicHrefAt, parseMusicSearchParams } from '@/domain/video/video-url';
import { DEFAULT_LOCALE, isLocale, type Locale } from '@/i18n/config';
import { getDictionary } from '@/i18n/get-dictionary';
import { localizedTalentName } from '@/i18n/talent-name';
import type { Dictionary } from '@/i18n/types';
import { canonicalTagForSongKey, KNOWN_SERIES } from '@/ingestion/tags';
import { JsonLd } from '@/seo/JsonLd';
import { buildBreadcrumbJsonLd } from '@/seo/json-ld';
import { pageMetadata } from '@/seo/page-metadata';
import { getSiteUrl, SITE_NAME } from '@/site';
import { fillTemplate } from '@/utils/template';

import { SAMPLE_TALENT_ID } from '../../sample-params';

interface PageProps {
  params: Promise<{ lang: string; talentId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Fallback dot color for a video whose host is missing from the roster. */
const UNKNOWN_TALENT_COLOR = '#a1a1aa';

/** Every music video this talent is on — hosted ∪ participated. The mapper
 * unions the host into `participantIds`, so one membership test covers both. */
const talentMusicOf = (videos: readonly MusicVideo[], talentId: string): MusicVideo[] =>
  videos.filter((video) => video.participantIds.includes(talentId));

/**
 * Their covers and originals, counted per kind: the slice also holds 踊ってみた,
 * which is neither (#189). The header and the description show these numbers.
 */
function kindCounts(videos: readonly MusicVideo[]) {
  return {
    covers: videos.filter((video) => musicKindOf(video.tags) === 'cover').length,
    originals: videos.filter((video) => musicKindOf(video.tags) === 'original').length,
  };
}

// One talent per locale at build, like the talent page (see `sample-params.ts`):
// every other talent is rendered on its first request, and the `use cache`
// catalog read makes that cheap.
export function generateStaticParams() {
  return [{ talentId: SAMPLE_TALENT_ID }];
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { lang, talentId: rawId } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);
  const talentId = decodeURIComponent(rawId);

  const [catalog, roster] = await Promise.all([getMusicCatalog(), getTalents()]);
  const talent = roster.find((entry) => entry.id === talentId);
  if (!talent) return { title: dict.meta.talentNotFound };

  const name = localizedTalentName(talent, locale);
  const number = new Intl.NumberFormat(locale);
  const { covers, originals } = kindCounts(talentMusicOf(catalog.videos, talentId));
  return pageMetadata({
    locale,
    path: `/talents/${encodeURIComponent(talentId)}/music`,
    title: fillTemplate(dict.meta.talentMusicTitle, { name }),
    description: fillTemplate(dict.meta.talentMusicDescription, {
      name,
      covers: number.format(covers),
      originals: number.format(originals),
    }),
    defaultImageAlt: dict.meta.rootTitle,
  });
}

/**
 * `/talents/[talentId]/music` (epic #153, issue #157) — one talent's music
 * discography: the own-history TOP 5 (the ONE ranked section, hard gate G2)
 * above the same searchable/facetable grid as the catalog, scoped to videos
 * the talent hosted or appeared on.
 *
 * A **sub-view of the talent**, not a page inside the music section: a talent
 * has one canonical URL and its other views hang beneath it
 * (`docs/OOUI_MODEL.md` §3.1). The old `/music/talents/[talentId]` address 308s
 * here.
 *
 * The URL grammar is identical to `/music` (shared components, `basePath`
 * scoped here; the branch facet is hidden — it is noise on a one-talent page).
 * Data: the same two `use cache` reads as the catalog; the TOP 5 is derived
 * from their songs (`listSongs`) and does NOT react to the
 * facets — it is a stable fixture of the page, not a filtered list.
 *
 * An unknown id is checked against the cached roster before anything streams,
 * so it gets a real 404 status (#284): once the response streams, the status is
 * fixed at 200. That is also why the skeleton is a `<Suspense>` fallback here,
 * not a `loading.tsx`, which would wrap the check too.
 */
export default async function TalentMusicPage({ params, searchParams }: PageProps) {
  const { talentId: rawId } = await params;
  const roster = await getTalents();
  if (!roster.some((entry) => entry.id === talentIdOf(rawId))) notFound();
  return (
    <Suspense fallback={<TalentMusicSkeleton />}>
      <TalentMusicContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

/** The segment as a talent id; one that can't be decoded matches no talent. */
function talentIdOf(rawId: string): string | null {
  try {
    return decodeURIComponent(rawId);
  } catch {
    return null;
  }
}

/** The page's frame while it streams in (#157). */
function TalentMusicSkeleton() {
  return (
    <PageContainer gap="md">
      <div className="flex flex-col gap-3" aria-busy="true">
        <div className="h-4 w-24 animate-pulse rounded-full bg-white/5 motion-reduce:animate-none" />
        <div className="h-9 w-64 animate-pulse rounded-full bg-white/10 motion-reduce:animate-none" />
        <div className="h-4 w-80 max-w-full animate-pulse rounded-full bg-white/5 motion-reduce:animate-none" />
        <div className="h-56 animate-pulse rounded-2xl border border-white/10 bg-white/[0.03] motion-reduce:animate-none" />
        <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
          {['a', 'b', 'c', 'd'].map((id) => (
            <div
              key={id}
              className="aspect-[3/4] animate-pulse rounded-2xl border border-white/10 bg-white/[0.03] motion-reduce:animate-none"
            />
          ))}
        </div>
      </div>
    </PageContainer>
  );
}

async function TalentMusicContent({ params, searchParams }: PageProps) {
  const { lang, talentId: rawId } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);
  const talentId = decodeURIComponent(rawId);

  const [catalog, roster] = await Promise.all([getMusicCatalog(), getTalents()]);
  const talent = roster.find((entry) => entry.id === talentId);
  // Checked before streaming. This only matters if the roster changed in between.
  if (!talent) notFound();

  const name = localizedTalentName(talent, locale);
  const talentVideos = talentMusicOf(catalog.videos, talentId);

  // Discography facts (all attributed videos, before any view filtering).
  const { covers: coverCount, originals: originalCount } = kindCounts(talentVideos);

  // Only songs (no Shorts, karaoke or dance covers without singing) drive the TOP 5
  // and the song-history milestone arc: none of those should be #1 or the "debut".
  // The grid below still has everything.
  const songs = listSongs(talentVideos);

  // TOP 5 of those songs — own history only.
  const topRows: OshiSongTopRow[] = buildOshiTop(songs).map((row) => ({
    videoId: row.video.id,
    title: row.video.title,
    startedAt: row.video.startedAt,
    rank: row.rank,
    viewCount: row.video.viewCount,
  }));

  // Song-history milestone arc (issue #177) — debut → first cover → first/latest
  // original. A stable fixture of the page like the TOP 5 (not facet-reactive).
  const historyEntries: SongHistoryEntryView[] = buildSongHistory(songs).map((entry) => ({
    id: entry.video.id,
    title: entry.video.title,
    startedAt: entry.video.startedAt,
    kind: entry.kind,
    milestones: entry.milestones,
    yearLabel: entry.yearLabel,
  }));

  const basePath = musicTalentPath(locale, talentId);
  // The same picture as behind the talent's own page.
  const [art] = buildMusicHighlights(talentVideos, talentId).art;

  return (
    <TalentTheme theme={talentTheme(talent.color)}>
      <PageContainer gap="md">
        <JsonLd
          data={buildBreadcrumbJsonLd(getSiteUrl(), [
            { name: SITE_NAME, path: `/${locale}` },
            { name: dict.meta.talentsTitle, path: talentsHref(locale) },
            { name, path: talentPath(locale, talentId) },
            { name: dict.meta.musicTitle, path: basePath },
          ])}
        />
        {art ? <Backdrop art={[art]} tone="faint" /> : null}
        <header className="flex flex-col gap-2">
          <Breadcrumb
            href={talentPath(locale, talentId)}
            label={fillTemplate(dict.music.talent.backToTalent, { name })}
            testId="talent-music-back"
          />
          <h1 className="font-light text-4xl text-accent leading-tight tracking-[-0.03em]">
            {name}
          </h1>
          <p className="text-sm text-muted" data-testid="talent-music-counts">
            {fillTemplate(dict.music.talent.countsLine, {
              covers: new Intl.NumberFormat(locale).format(coverCount),
              originals: new Intl.NumberFormat(locale).format(originalCount),
            })}
            <span aria-hidden="true"> · </span>
            {/* The breadcrumb above now leads back to the talent, so this slot
              carries the link the page would otherwise have lost: the full
              music catalog, which used to be the breadcrumb's target. */}
            <Link
              href={musicCatalogHref(locale)}
              className="text-accent underline-offset-2 transition hover:text-ink hover:underline motion-reduce:transition-none"
              data-testid="talent-music-catalog-link"
            >
              {dict.music.talent.catalogLink}
            </Link>
          </p>
        </header>

        <OshiSongTop talentName={name} rows={topRows} labels={dict.music.oshiTop} locale={locale} />

        <SongHistoryTimeline
          entries={historyEntries}
          talentName={name}
          labels={dict.music.talent.history}
          cardLabels={dict.music.card}
          locale={locale}
        />

        <h2 className="font-semibold text-lg text-white/90">{dict.music.talent.allSongsHeading}</h2>
        <Suspense
          fallback={
            <div className="flex flex-col gap-6" aria-busy="true">
              <div className="h-10 w-full max-w-xl animate-pulse rounded-full bg-white/5 motion-reduce:animate-none" />
              <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
                {['a', 'b', 'c', 'd'].map((id) => (
                  <div
                    key={id}
                    className="aspect-[3/4] animate-pulse rounded-2xl border border-white/10 bg-white/[0.03] motion-reduce:animate-none"
                  />
                ))}
              </div>
            </div>
          }
        >
          <TalentMusicCatalog
            locale={locale}
            dict={dict}
            searchParams={searchParams}
            talent={talent}
            talentVideos={talentVideos}
            allVideos={catalog.videos}
            roster={roster}
            basePath={basePath}
            statsAsOf={catalog.statsAsOf}
          />
        </Suspense>
      </PageContainer>
    </TalentTheme>
  );
}

async function TalentMusicCatalog({
  locale,
  dict,
  searchParams,
  talent,
  talentVideos,
  allVideos,
  roster,
  basePath,
  statsAsOf,
}: {
  locale: Locale;
  dict: Dictionary;
  searchParams: PageProps['searchParams'];
  talent: Talent;
  talentVideos: MusicVideo[];
  /** The whole catalog — used only for the catalog-wide "(N) other covers". */
  allVideos: MusicVideo[];
  roster: Talent[];
  basePath: string;
  statsAsOf: string | null;
}) {
  const { filter, page } = parseMusicSearchParams(await searchParams);

  const stoplist = buildSongTagStoplist({
    categories: STREAM_CATEGORIES,
    roster,
    seriesTags: KNOWN_SERIES.map((series) => series.canonical),
  });

  // "(N) other covers" counts span the WHOLE catalog — the hub link promises
  // the song's full story, not this talent's slice — so count on all videos.
  const talentsById = new Map(roster.map((entry) => [entry.id, entry]));
  const songGroups = groupSongs(allVideos, stoplist, canonicalTagForSongKey);

  // A search also finds this talent's videos of the songs it matches.
  const songVideoIds = videoIdsOfSongs(
    songGroups,
    searchSongKeys(filter.q, songGroups, canonicalTagForSongKey),
  );
  const filtered = filterMusicItems(talentVideos, filter, roster, songVideoIds);
  const counts = buildFacetCounts(talentVideos, filter, roster, songVideoIds);
  const { items, page: currentPage, totalPages, totalCount } = paginate(filtered, page);

  // Request-time "today" for the anniversary badges — derived here in the
  // dynamic (Suspense-bound) body, never inside a `use cache` read.
  const now = new Date();

  const cards: VideoCardData[] = items.map((video) => {
    const host = talentsById.get(video.hostId);
    const songKey = primarySongKeyOf(video, stoplist, canonicalTagForSongKey);
    return {
      id: video.id,
      title: video.title,
      // Badge kind: 踊ってみた reads as dance, else the stored cover/original category (#187).
      kind: songDisplayKindOf(video),
      talentName: host ? localizedTalentName(host, locale) : video.hostId,
      // Link the host's name only when it is NOT this page's talent (a
      // self-link is noise); collab videos hosted elsewhere stay navigable.
      talentId: video.hostId === talent.id ? undefined : video.hostId,
      talentColor: host?.color ?? UNKNOWN_TALENT_COLOR,
      startedAt: video.startedAt,
      durationMin: video.durationMin,
      viewCount: video.viewCount,
      songKey,
      coverCount: songKey ? (songGroups.get(songKey)?.videos.length ?? 0) : 0,
      badges: anniversaryBadges(video, now),
    };
  });

  const emptyShortcuts: MusicGridShortcut[] = [];
  if (totalCount === 0) {
    emptyShortcuts.push({ label: dict.music.grid.resetAll, href: musicHrefAt(basePath) });
    if ((filter.shorts ?? 'exclude') === 'exclude') {
      emptyShortcuts.push({
        label: dict.music.grid.includeShorts,
        href: musicHrefAt(basePath, { ...filter, shorts: 'include' }),
      });
    }
    if (!filter.karaoke) {
      emptyShortcuts.push({
        label: dict.music.grid.includeKaraoke,
        href: musicHrefAt(basePath, { ...filter, karaoke: true }),
      });
    }
    if (filter.q) {
      emptyShortcuts.push({
        label: dict.music.grid.clearSearch,
        href: musicHrefAt(basePath, { ...filter, q: undefined }),
      });
    }
  }

  const statsAsOfLine = statsAsOf
    ? fillTemplate(dict.music.footer.dataAsOf, {
        date: new Intl.DateTimeFormat(locale, {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
        }).format(new Date(statsAsOf)),
      })
    : null;

  return (
    <div className="flex flex-col gap-6">
      <MusicSearchForm
        lang={locale}
        filter={filter}
        basePath={basePath}
        labels={dict.music.search}
      />
      <MusicFacetBar
        lang={locale}
        filter={filter}
        counts={counts}
        basePath={basePath}
        showBranch={false}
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
        basePath={basePath}
        page={currentPage}
        totalPages={totalPages}
        totalCount={totalCount}
        labels={dict.music.pagination}
        locale={locale}
      />
      <footer className="flex flex-col gap-1 text-muted text-xs">
        {statsAsOfLine && <p data-testid="music-as-of">{statsAsOfLine}</p>}
        <p data-testid="music-caveat">{dict.music.footer.caveat}</p>
      </footer>
    </div>
  );
}
