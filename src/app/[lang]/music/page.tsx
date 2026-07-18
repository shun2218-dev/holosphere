import type { Metadata } from 'next';
import { Suspense } from 'react';

import { MusicFacetBar } from '@/components/MusicFacetBar/MusicFacetBar';
import { MusicGrid, type MusicGridShortcut } from '@/components/MusicGrid/MusicGrid';
import { MusicPagination } from '@/components/MusicPagination/MusicPagination';
import { MusicSearchForm } from '@/components/MusicSearchForm/MusicSearchForm';
import type { SongCardData } from '@/components/SongCard/SongCard';
import { PageContainer } from '@/components/ui/PageContainer';
import { PageHeader } from '@/components/ui/PageHeader';
import { getMusicCatalog, getTalents } from '@/db/queries';
import {
  buildFacetCounts,
  buildSongTagStoplist,
  filterMusicItems,
  musicKindOf,
  paginate,
  songTagsOf,
} from '@/domain/music';
import { musicCatalogHref, parseMusicSearchParams } from '@/domain/music-url';
import { songKeyFromTag } from '@/domain/song-key';
import { STREAM_CATEGORIES } from '@/domain/tags';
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

  // The only reads on this path — both cached (`use cache`), both whole-slice.
  const [catalog, roster] = await Promise.all([getMusicCatalog(), getTalents()]);

  // Filter/counts use the RAW roster: `filterMusicItems` searches both `name`
  // and `nameJp` itself, so pre-localizing here would only *lose* the romanized
  // name from ja-locale search. Display names are localized per card below.
  const filtered = filterMusicItems(catalog.videos, filter, roster);
  const counts = buildFacetCounts(catalog.videos, filter, roster);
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
  const coverCounts = new Map<string, number>();
  for (const video of catalog.videos) {
    for (const tag of songTagsOf(video, stoplist)) {
      const key = songKeyFromTag(tag);
      if (key === '') continue;
      coverCounts.set(key, (coverCounts.get(key) ?? 0) + 1);
    }
  }

  const talentsById = new Map(roster.map((talent) => [talent.id, talent]));
  const cards: SongCardData[] = items.map((video) => {
    const talent = talentsById.get(video.hostId);
    const songTag = songTagsOf(video, stoplist).find((tag) => songKeyFromTag(tag) !== '');
    const songKey = songTag ? songKeyFromTag(songTag) : null;
    return {
      id: video.id,
      title: video.title,
      // The catalog read guarantees a music tag; the fallback only guards types.
      kind: musicKindOf(video.tags) ?? 'cover',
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

  return (
    <div className="flex flex-col gap-6">
      <MusicSearchForm lang={locale} filter={filter} labels={dict.music.search} />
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
