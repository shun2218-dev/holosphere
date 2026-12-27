import 'server-only';

import { cache } from 'react';

import type { SongGroupView, SongRowView } from '@/components/TalentSongList/TalentSongList';
import { isOwnVideo } from '@/data/shared-channel';
import {
  getMusicCatalog,
  getTalentKaraokeVideos,
  getTalentSongGains,
  getTalents,
} from '@/db/queries';
import { JAPAN_TIME_ZONE } from '@/domain/japan-year';
import { primarySongKeyOf } from '@/domain/song/cover-counts';
import { type SongGains, songGrowth } from '@/domain/song/song-growth';
import { searchSongKeys, videoIdsOfSongs } from '@/domain/song/song-search';
import { groupSongs, type SongGroup } from '@/domain/song/song-tags';
import { songHubHref } from '@/domain/song/song-url';
import { STREAM_CATEGORIES } from '@/domain/tag/tags';
import {
  batchByYear,
  buildSongList,
  type MusicTab,
  type MusicTabs,
  ROWS_PER_LOAD,
  resolveState,
  rowBadgeOf,
  type SongList,
  splitMusicTabs,
  type TalentMusicState,
  talentMusicVideos,
} from '@/domain/talent/talent-music';
import { talentPath } from '@/domain/talent/talent-url';
import type { Talent } from '@/domain/types';
import { buildSongTagStoplist, type MusicVideo } from '@/domain/video/music';
import type { Locale } from '@/i18n/config';
import { localizedTalentName } from '@/i18n/talent-name';
import type { Dictionary } from '@/i18n/types';
import { canonicalTagForSongKey, KNOWN_SERIES } from '@/ingestion/tags';
import { formatCount, formatCountUp } from '@/utils/format';
import { fillTemplate } from '@/utils/template';

/**
 * Formatters for one locale. Dates are in Japan time, like the talent page, and
 * the year headings are the Japan years the rows are grouped by (`japanYearOf`, #309).
 */
export function formatters(locale: Locale) {
  const date = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { ...options, timeZone: JAPAN_TIME_ZONE });
  const full = date({ year: 'numeric', month: 'long', day: 'numeric' });
  const day = date({ month: 'short', day: 'numeric' });
  const year = date({ year: 'numeric' });
  const number = new Intl.NumberFormat(locale);
  return {
    fullDate: (iso: string) => full.format(new Date(iso)),
    day: (iso: string) => day.format(new Date(iso)),
    // Midsummer of that year: the same year in any zone.
    year: (value: number) => year.format(Date.UTC(value, 6, 1)),
    number: (value: number) => number.format(value),
  };
}

export interface TalentMusicData {
  /** The whole catalog: a song's page counts everyone's videos of it. */
  catalog: { videos: MusicVideo[]; statsAsOf: string | null };
  roster: Talent[];
  talent: Talent;
  /** Every video of theirs the page lists, newest first. */
  videos: MusicVideo[];
  tabs: MusicTabs;
  /** Views each of their videos gained in its last 7 days, by id (#432); `{}` until the rollup runs. */
  gains: SongGains;
}

/**
 * Everything the page and its rows endpoint read, all from `use cache` queries.
 * Null for an id that isn't on the roster, so an unknown id never reaches the
 * per-talent read. React `cache()` makes the page body and `generateMetadata`
 * share one result per request (#310), so the catalog is split once, not twice.
 */
export const getTalentMusicData = cache(async function getTalentMusicData(
  talentId: string,
): Promise<TalentMusicData | null> {
  const [catalog, roster] = await Promise.all([getMusicCatalog(), getTalents()]);
  const talent = roster.find((entry) => entry.id === talentId);
  if (!talent) return null;
  const [karaoke, gains] = await Promise.all([
    getTalentKaraokeVideos(talentId),
    getTalentSongGains(talentId),
  ]);
  const videos = talentMusicVideos(catalog.videos, karaoke, talentId);
  return { catalog, roster, talent, videos, tabs: splitMusicTabs(videos), gains };
});

export interface TalentSongView {
  state: TalentMusicState;
  tab: MusicTab;
  list: SongList;
  /** Rows `[start, start + ROWS_PER_LOAD)` of the list, as the browser shows them. */
  batch: (start: number) => SongGroupView[];
}

/** One view of the list (a tab, its filters and sort), and its rows by batch. */
export function talentSongView(
  data: TalentMusicData,
  requested: TalentMusicState,
  locale: Locale,
  dict: Dictionary,
): TalentSongView {
  const { roster, talent, tabs, gains } = data;
  const l = dict.music.talent.list;
  const format = formatters(locale);
  const state = resolveState(tabs, requested);
  const tab = state.tab ?? 'songs';

  const stoplist = buildSongTagStoplist({
    categories: STREAM_CATEGORIES,
    roster,
    seriesTags: KNOWN_SERIES.map((series) => series.canonical),
  });
  const songGroups = groupSongs(data.catalog.videos, stoplist, canonicalTagForSongKey);
  // A search also finds this talent's videos of the songs it matches.
  const songVideoIds = videoIdsOfSongs(
    songGroups,
    searchSongKeys(state.q, songGroups, canonicalTagForSongKey),
  );
  const list = buildSongList(tabs[tab], state, roster, songVideoIds, gains);
  const talentsById = new Map(roster.map((entry) => [entry.id, entry]));
  const badges: Record<ReturnType<typeof rowBadgeOf>, string> = {
    original: dict.music.card.original,
    cover: dict.music.card.cover,
    dance: dict.music.card.dance,
    shorts: l.tabs.shorts,
    karaoke: l.tabs.karaoke,
  };

  const rowOf = (video: MusicVideo, grouped: boolean): SongRowView => {
    const host = isOwnVideo(video, talent.id) ? undefined : talentsById.get(video.hostId);
    const { milestone, gain, etaDays } = songGrowth(video.viewCount, gains, video.id);
    const badge = rowBadgeOf(tab, video);
    return {
      id: video.id,
      title: video.title,
      kind: badges[badge],
      original: badge === 'original',
      date: grouped ? format.day(video.startedAt) : format.fullDate(video.startedAt),
      host: host
        ? {
            label: fillTemplate(l.hostChannel, { name: localizedTalentName(host, locale) }),
            href: talentPath(locale, host.id),
          }
        : null,
      views:
        video.viewCount === null
          ? '—'
          : fillTemplate(l.views, { count: formatCount(video.viewCount, locale) }),
      viewsHidden: video.viewCount === null ? l.viewsHidden : null,
      gain: gain === null ? null : fillTemplate(l.gain, { count: formatCount(gain, locale) }),
      milestone: milestone && {
        label: fillTemplate(l.milestone, { target: formatCount(milestone.target, locale) }),
        remaining: fillTemplate(l.remaining, {
          count: formatCountUp(milestone.remaining, locale),
        }),
        progress: milestone.progress,
        near: milestone.near,
        eta:
          etaDays === null
            ? null
            : fillTemplate(etaDays === 1 ? l.etaOne : l.eta, { days: etaDays }),
      },
      // A Short or a 歌枠 isn't a release of the song, so it doesn't lead to its page.
      hub:
        badge === 'shorts' || badge === 'karaoke'
          ? null
          : hubOf(video, badge === 'original', songGroups, stoplist, locale, l),
    };
  };

  // Newest first, the list is cut by year, and a year keeps its full count even
  // when only part of it is in the batch. Sorted by views or by gain, it is one list.
  const batch = (start: number): SongGroupView[] =>
    state.sort === 'views' || state.sort === 'gain'
      ? [
          {
            key: 'all',
            heading: null,
            count: null,
            rows: list.items
              .slice(start, start + ROWS_PER_LOAD)
              .map((video) => rowOf(video, false)),
          },
        ].filter((group) => group.rows.length > 0)
      : batchByYear(list.items, start, ROWS_PER_LOAD).map(({ year, items, total }) => ({
          key: String(year),
          heading: format.year(year),
          count:
            total === 1
              ? l.yearCountOne
              : fillTemplate(l.yearCount, { count: format.number(total) }),
          rows: items.map((video) => rowOf(video, true)),
        }));

  return { state, tab, list, batch };
}

/**
 * The link to the song's page, when it has other videos. An original leads to
 * 「この曲のページ」, never to "other covers" (#428). The count is every video of
 * the song across the catalog, this one included.
 */
function hubOf(
  video: MusicVideo,
  original: boolean,
  songGroups: ReadonlyMap<string, SongGroup>,
  stoplist: ReadonlySet<string>,
  locale: Locale,
  labels: Dictionary['music']['talent']['list'],
): SongRowView['hub'] {
  const songKey = primarySongKeyOf(video, stoplist, canonicalTagForSongKey);
  const count = songKey ? (songGroups.get(songKey)?.videos.length ?? 0) : 0;
  if (!songKey || count < 2) return null;
  return {
    label: fillTemplate(original ? labels.hubOriginal : labels.hubOther, {
      count: new Intl.NumberFormat(locale).format(count),
    }),
    href: songHubHref(locale, songKey),
  };
}
