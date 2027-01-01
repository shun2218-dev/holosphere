import type { Metadata } from 'next';
import { Backdrop } from '@/components/Backdrop/Backdrop';
import { MusicPagination } from '@/components/MusicPagination/MusicPagination';
import { PageSuspense } from '@/components/PageLoading/PageSuspense';
import { SongRow } from '@/components/SongRow/SongRow';
import { ListCount } from '@/components/ui/ListCount';
import { LIST_AFTER_COUNT, LIST_PAGE, LIST_SEARCH } from '@/components/ui/list-page';
import { getSongArts } from '@/db/music-pages';
import { listSongs } from '@/db/song-list';
import { songReach } from '@/domain/song/song-reach';
import { songHubHref } from '@/domain/song/song-url';
import { paginate } from '@/domain/video/music';
import { parseMusicSearchParams } from '@/domain/video/video-url';
import { songRef } from '@/domain/view/refs';
import { DEFAULT_LOCALE, isLocale } from '@/i18n/config';
import { getDictionary } from '@/i18n/get-dictionary';
import { JsonLd } from '@/seo/JsonLd';
import { buildBreadcrumbJsonLd, buildItemListJsonLd } from '@/seo/json-ld';
import { pageMetadata } from '@/seo/page-metadata';
import { pageTrail } from '@/seo/page-trail';
import { getSiteUrl } from '@/site';
import { cn } from '@/utils/cn';

import { MusicHeader } from '../music-header';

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
 * The two share one title and are its two views (#641), each at its own address. The switch
 * leads back to the videos, so there is no breadcrumb.
 *
 * Ordering is **most widely covered first**, which ranks a *work* and not a
 * person — the distinction the no-shaming rule turns on (§6.1). No singer is
 * named or ordered here; that is the hub's job, in first-sung order.
 *
 * Reads the nightly-derived `music_songs` summary (no `videos` JSONB, so the
 * payload stays small) through one cached query, and each song's picture through
 * another (`getSongArts`, #652). It reads the catalog itself only while some rows
 * still have old keys (`listSongs`).
 */
export default async function SongsPage({ params, searchParams }: PageProps) {
  const { lang } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);
  const t = dict.songs;

  return (
    <main className={LIST_PAGE}>
      <JsonLd
        data={buildBreadcrumbJsonLd(
          getSiteUrl(),
          pageTrail(
            locale,
            dict,
            { name: dict.meta.musicTitle, path: `/${locale}/music` },
            { name: t.title, path: `/${locale}/music/songs` },
          ),
        )}
      />
      <MusicHeader locale={locale} dict={dict} view="songs" />
      <PageSuspense>
        <SongCollection lang={locale} searchParams={searchParams} />
      </PageSuspense>
    </main>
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
  const { items, page, totalPages } = paginate(songs, requestedPage);

  if (songs.length === 0) {
    return (
      <p className="mt-6 text-muted" data-testid="songs-empty">
        {t.empty}
      </p>
    );
  }

  // After the URL, so it isn't saved with the prerendered page (#697).
  const arts = await getSongArts();
  const artOf = (songKey: string) => (Object.hasOwn(arts, songKey) ? arts[songKey] : null);
  const backdrop = items[0] && artOf(items[0].songKey);

  return (
    <>
      {/* The first song's picture, as `/music` does with its first video. */}
      {backdrop ? <Backdrop art={[backdrop]} /> : null}
      <ListCount
        count={songs.length}
        one={t.countLineOne}
        other={t.countLine}
        order={t.order}
        locale={locale}
        className={LIST_SEARCH}
      />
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
      <div className={cn(LIST_AFTER_COUNT, 'flex flex-col gap-4')}>
        <ul className="grid gap-x-8 md:grid-cols-2 lg:grid-cols-3">
          {items.map((song) => (
            <li key={song.songKey} className="min-w-0 border-line border-t">
              <SongRow
                song={songRef(song.songKey, song.displayName, songHubHref(locale, song.songKey))}
                art={artOf(song.songKey)}
                reach={songReach(t, song.videoCount, song.talentCount)}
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
          labels={dict.music.pagination}
          locale={locale}
        />
      </div>
    </>
  );
}
