import type { Metadata } from 'next';
import { Suspense } from 'react';
import { MusicPagination } from '@/components/MusicPagination/MusicPagination';
import { SongCard } from '@/components/SongCard/SongCard';
import { Breadcrumb } from '@/components/ui/Breadcrumb/Breadcrumb';
import { Card } from '@/components/ui/Card';
import { loadingPlaceholder } from '@/components/ui/loading-placeholder';
import { PageContainer } from '@/components/ui/PageContainer';
import { PageHeader } from '@/components/ui/PageHeader';
import { listSongs } from '@/db/song-list';
import { songHubHref } from '@/domain/song/song-url';
import { paginate } from '@/domain/video/music';
import { parseMusicSearchParams } from '@/domain/video/video-url';
import { songRef } from '@/domain/view/refs';
import { DEFAULT_LOCALE, isLocale } from '@/i18n/config';
import { getDictionary } from '@/i18n/get-dictionary';
import { JsonLd } from '@/seo/JsonLd';
import { buildBreadcrumbJsonLd, buildItemListJsonLd } from '@/seo/json-ld';
import { pageMetadata } from '@/seo/page-metadata';
import { getSiteUrl, SITE_NAME } from '@/site';
import { fillTemplate } from '@/utils/template';

interface PageProps {
  params: Promise<{ lang: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { lang } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);
  return pageMetadata({
    locale,
    path: '/music/songs',
    title: dict.songs.title,
    description: dict.songs.intro,
  });
}

/**
 * `/music/songs` — the **Song** collection.
 *
 * Song had a single view (its cover lineage) and no collection: the only way to
 * reach one was to notice a cross-link on a video card. `/music` is the *Video*
 * collection — it lists uploads, with durations and view counts — and the two
 * were conflated down to the component name (`docs/OOUI_MODEL.md` §3.2).
 *
 * Ordering is **most widely covered first**, which ranks a *work* and not a
 * person — the distinction the no-shaming rule turns on (§6.1). No singer is
 * named or ordered here; that is the hub's job, in first-sung order.
 *
 * Reads the nightly-derived `music_songs` summary (no `videos` JSONB, so the
 * payload stays small) through one cached query. It reads the catalog too only
 * while some rows still have old keys (`listSongs`).
 */
export default async function SongsPage({ params, searchParams }: PageProps) {
  const { lang } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);
  const t = dict.songs;

  return (
    <PageContainer gap="md">
      <JsonLd
        data={buildBreadcrumbJsonLd(getSiteUrl(), [
          { name: SITE_NAME, path: `/${locale}` },
          { name: dict.meta.musicTitle, path: `/${locale}/music` },
          { name: t.title, path: `/${locale}/music/songs` },
        ])}
      />
      <Breadcrumb
        href={`/${locale}/music`}
        label={t.backToMusic}
        navLabel={dict.nav.breadcrumb}
        testId="back-to-music"
      />
      <PageHeader title={t.title} intro={t.intro} />
      <Suspense
        fallback={
          <div
            className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
            aria-busy="true"
            {...loadingPlaceholder}
          >
            {['a', 'b', 'c', 'd', 'e', 'f'].map((id) => (
              <div
                key={id}
                className="h-20 animate-pulse rounded-2xl border border-white/10 bg-white/[0.03] motion-reduce:animate-none"
              />
            ))}
          </div>
        }
      >
        <SongCollection lang={locale} searchParams={searchParams} />
      </Suspense>
    </PageContainer>
  );
}

async function SongCollection({
  lang,
  searchParams,
}: {
  lang: string;
  searchParams: PageProps['searchParams'];
}) {
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);
  const t = dict.songs;
  const [songs, { page: requestedPage }] = await Promise.all([
    listSongs(),
    searchParams.then(parseMusicSearchParams),
  ]);

  // Paged in memory over one cached read, exactly like the video catalog: a
  // server-side LIMIT/OFFSET would mint a cache entry per page for a slice
  // small enough to hold whole.
  const { items, page, totalPages, totalCount } = paginate(songs, requestedPage);

  if (songs.length === 0) {
    return (
      <Card as="p" className="text-sm text-muted" data-testid="songs-empty">
        {t.empty}
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* The first page's songs, in its order, so positions 1… are the list's own
        (#440, #441). The canonical URL is that page; later pages aren't described. */}
      {page === 1 && items.length > 0 ? (
        <JsonLd
          data={buildItemListJsonLd(getSiteUrl(), {
            name: t.title,
            items: items.map((song) => ({
              name: song.displayName,
              path: songHubHref(locale, song.songKey),
            })),
          })}
        />
      ) : null}
      <p className="text-sm text-muted" data-testid="songs-count">
        {totalCount === 1
          ? t.countLineOne
          : fillTemplate(t.countLine, { count: new Intl.NumberFormat(locale).format(totalCount) })}
      </p>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((song) => (
          <li key={song.songKey}>
            <SongCard
              song={songRef(song.songKey, song.displayName, songHubHref(locale, song.songKey))}
              versionCount={song.videoCount}
              singerCount={song.talentCount}
              labels={{
                versions: t.versions,
                versionsOne: t.versionsOne,
                singers: t.singers,
                singersOne: t.singersOne,
                reachJoin: t.reachJoin,
              }}
            />
          </li>
        ))}
      </ul>
      <MusicPagination
        lang={locale}
        filter={{}}
        basePath={`/${locale}/music/songs`}
        page={page}
        totalPages={totalPages}
        totalCount={totalCount}
        labels={dict.music.pagination}
        locale={locale}
      />
    </div>
  );
}
