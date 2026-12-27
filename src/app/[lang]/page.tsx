import type { Metadata } from 'next';
import Link from 'next/link';

import { MusicSearchForm } from '@/components/MusicSearchForm/MusicSearchForm';
import { NewSongs } from '@/components/NewSongs/NewSongs';
import { RisingSongs } from '@/components/RisingSongs/RisingSongs';
import { SongStage } from '@/components/SongStage/SongStage';
import { SummaryText } from '@/components/ui/SummaryText';
import { getMusicCatalog, getMusicRankings, getSongCatalog, getTalents } from '@/db/queries';
import { buildStageSongs } from '@/domain/song/song-stage';
import { groupSongs } from '@/domain/song/song-tags';
import { songHubHref } from '@/domain/song/song-url';
import { currentRisingSongs, mergeStoredSongs } from '@/domain/song/stored-songs';
import { buildHomeSummary } from '@/domain/summary/home-summary';
import { STREAM_CATEGORIES } from '@/domain/tag/tags';
import { newestSongs } from '@/domain/talent/talent-music';
import { talentViewHref } from '@/domain/talent/talent-view';
import {
  buildFacetCounts,
  buildSongTagStoplist,
  isDance,
  listSongs,
  musicKindOf,
  songDisplayKindOf,
} from '@/domain/video/music';
import { musicCatalogHref } from '@/domain/video/video-url';
import { DEFAULT_LOCALE, isLocale } from '@/i18n/config';
import { getDictionary } from '@/i18n/get-dictionary';
import { videoPeopleNames } from '@/i18n/talent-name';
import { canonicalTagForSongKey, KNOWN_SERIES } from '@/ingestion/tags';
import { pageMetadata } from '@/seo/page-metadata';
import { formatCount } from '@/utils/format';
import { fillTemplate } from '@/utils/template';

interface PageParams {
  params: Promise<{ lang: string }>;
}

export async function generateMetadata({ params }: PageParams): Promise<Metadata> {
  const { lang } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);
  return pageMetadata({
    locale,
    path: '',
    title: dict.meta.rootTitle,
    absoluteTitle: true,
    description: dict.meta.rootDescription,
  });
}

const STAGE_SONGS = 4;
const RISING_SONGS = 5;
const NEW_SONGS = 5;

const LINK =
  'flex min-h-11 items-center transition-colors hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus motion-reduce:transition-none';

/**
 * `/` — search first (issue #296). The field submits straight to the catalog;
 * below it are the groups, the songs many talents have performed, the newest songs
 * (#432; above the songs many have performed on a phone) and the songs gaining views.
 *
 * Every read is a shared `use cache` query and nothing here depends on the
 * request, so the page still prerenders. With an empty database the counts are
 * zero, 「新しい歌」 and 「いま伸びている歌」 say that they have none (#529), and search
 * always works.
 */
export default async function Home({ params }: PageParams) {
  const { lang } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const [dict, catalog, roster, storedSongs, rankings] = await Promise.all([
    getDictionary(locale),
    getMusicCatalog(),
    getTalents(),
    getSongCatalog(),
    getMusicRankings(),
  ]);
  const t = dict.home;
  const number = new Intl.NumberFormat(locale);

  // The same stoplist as the catalog and the song pages. It is composed here
  // because the domain layer never imports ingestion code.
  const stoplist = buildSongTagStoplist({
    categories: STREAM_CATEGORIES,
    roster,
    seriesTags: KNOWN_SERIES.map((series) => series.canonical),
  });
  const songGroups = groupSongs(catalog.videos, stoplist, canonicalTagForSongKey);
  // The same list as `/music/songs`, so both show the same total.
  const songs = mergeStoredSongs(storedSongs, songGroups, stoplist, canonicalTagForSongKey);

  // The same default view as `/music`, so each number matches the page it opens.
  const counts = buildFacetCounts(
    catalog.videos.filter((video) => !isDance(video)),
    {},
    roster,
  );
  const groups = [
    {
      href: musicCatalogHref(locale, { type: 'cover' }),
      text: t.cover,
      count: counts.type.cover,
    },
    {
      href: musicCatalogHref(locale, { type: 'original' }),
      text: t.original,
      count: counts.type.original,
    },
    {
      href: musicCatalogHref(locale, { mode: 'collab' }),
      text: t.collab,
      count: counts.mode.collab,
    },
    { href: `/${locale}/music/songs`, text: t.songs, count: songs.length },
  ];

  // The すべての曲 link's count, in a sentence (#445).
  const summary = buildHomeSummary(dict.summary.home, songs.length, (value) =>
    number.format(value),
  );

  const stage = buildStageSongs(songGroups, stoplist, STAGE_SONGS, canonicalTagForSongKey).map(
    (song) => ({
      songKey: song.songKey,
      title: song.displayName,
      href: songHubHref(locale, song.songKey),
      meta: fillTemplate(t.songMeta, {
        videos: number.format(song.videoCount),
        talents: number.format(song.talentCount),
      }),
      art: song.art.map(({ videoId, vertical }) => ({ videoId, vertical })),
    }),
  );

  const rising = currentRisingSongs(rankings.rising7d, canonicalTagForSongKey)
    .slice(0, RISING_SONGS)
    .map((entry) => ({
      songKey: entry.songKey,
      title: entry.displayName,
      href: songHubHref(locale, entry.songKey),
      gain: fillTemplate(t.gain, { count: formatCount(entry.viewsGained, locale) }),
    }));
  const risingNote = rankings.computedAt
    ? fillTemplate(t.risingNote, {
        date: new Intl.DateTimeFormat(locale, {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
          timeZone: 'Asia/Tokyo',
        }).format(new Date(rankings.computedAt)),
      })
    : null;

  // The newest songs, as `/music` lists them by default (no Shorts, karaoke or dance
  // covers without singing), so 「新しい順にすべて見る」 continues the same list.
  const talentsById = new Map(roster.map((talent) => [talent.id, talent]));
  const dateOf = (iso: string, withYear: boolean) =>
    new Intl.DateTimeFormat(locale, {
      ...(withYear ? { year: 'numeric' } : {}),
      month: withYear ? 'long' : 'short',
      day: 'numeric',
      timeZone: 'Asia/Tokyo',
    }).format(new Date(iso));
  const n = t.newSongs;
  const newSongs = {
    heading: n.heading,
    lead: n.lead,
    empty: n.empty,
    more: { label: n.more, href: musicCatalogHref(locale) },
    note: catalog.statsAsOf
      ? fillTemplate(n.note, { date: dateOf(catalog.statsAsOf, true) })
      : null,
    songs: newestSongs(listSongs(catalog.videos), NEW_SONGS).map((video) => ({
      id: video.id,
      title: video.title,
      kind: dict.music.card[songDisplayKindOf(video)],
      original: musicKindOf(video.tags) === 'original',
      people: videoPeopleNames(video, talentsById, locale, dict.music.talent.empty.morePeople),
      meta: fillTemplate(n.meta, {
        date: dateOf(video.startedAt, false),
        views:
          video.viewCount === null
            ? '—'
            : fillTemplate(n.views, { count: formatCount(video.viewCount, locale) }),
      }),
    })),
  };

  const more = [
    { href: talentViewHref(locale, 'activity'), text: t.activity, testId: 'home-activity' },
    { href: talentViewHref(locale, 'collab'), text: t.collabMap, testId: 'home-collab' },
    { href: `/${locale}/tags`, text: t.tags, testId: 'home-tags' },
  ];

  return (
    <main className="flex w-full flex-1 flex-col">
      <h1 className="sr-only">{t.heading}</h1>

      <div className="mx-auto w-full max-w-[1280px] px-5 pt-9 pb-7 md:px-10 md:pt-12 md:pb-8">
        <MusicSearchForm lang={locale} labels={dict.music.search} size="lg" />
        <nav aria-label={t.groupsAria} className="mt-3">
          <ul className="flex flex-wrap gap-x-7 tabular-nums">
            {groups.map((group) => (
              <li key={group.href}>
                <Link href={group.href} className={LINK}>
                  {fillTemplate(group.text, { count: number.format(group.count) })}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        {/* The page's one sentence (#445). Its h1 is hidden, so it goes under the numbers. */}
        {summary.length > 0 ? (
          <p className="mt-3 text-[15px] text-muted leading-[1.8]" data-testid="home-summary">
            <SummaryText summary={summary} />
          </p>
        ) : null}
      </div>

      {/* On a phone the newest songs come before the songs many have performed; one copy
        per size, so the reading order always follows what is seen. */}
      <div className="mx-auto w-full max-w-[1280px] px-5 pb-12 md:hidden">
        <NewSongs id="new-songs-phone" {...newSongs} />
      </div>

      <SongStage songs={stage} label={t.stageAria} />

      <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-10 px-5 py-12 md:gap-16 md:px-10 md:pt-14">
        <NewSongs id="new-songs" className="max-md:hidden" {...newSongs} />
        <RisingSongs
          heading={t.risingHeading}
          songs={rising}
          empty={t.risingEmpty}
          note={risingNote}
        />
        <nav aria-label={t.moreAria}>
          <ul className="flex flex-wrap gap-x-7">
            {more.map((link) => (
              <li key={link.href}>
                <Link href={link.href} data-testid={link.testId} className={LINK}>
                  {link.text}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </main>
  );
}
