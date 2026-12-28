import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';

import { pioneerOf, sortLineage } from '../song/song-lineage';
import { SONG_KINDS } from '../song/song-videos';
import { type MusicDisplayKind, type MusicVideo, songDisplayKindOf } from '../video/music';
import { countOf, joinSummaries, type SummaryPart, summaryOf } from './summary';

export type SongSummaryLabels = Dictionary['summary']['song'];

export interface SongSummaryFormat {
  /** A count, as the page writes its numbers (`Intl.NumberFormat`). */
  number: (value: number) => string;
  /** A video's date, as its card writes it. */
  date: (iso: string) => string;
  /** A view count, as its card writes it (`formatCount`). */
  views: (value: number) => string;
  /** Whose video it is, in the page's language: two names for a shared channel (#532). */
  name: (video: MusicVideo) => string;
}

/**
 * What a song's page holds (#445, HU-song boards), in place of the two lines under
 * its title: how many videos by how many people, the kind most of them are, who
 * posted first and which video is the most viewed. When the page is about a later video
 * (`hero`, #616), the sentence names that one instead of the first. Every number is the page's: the
 * talents and videos of the whole song, the kind's own button count, the first
 * video's card and the first of the views order.
 *
 * A song with one video says so in its own words (「1人が参加した動画1本」 reads
 * badly); its views are on the card right below, so they aren't repeated.
 */
export function buildSongSummary(
  song: string,
  videos: readonly MusicVideo[],
  hero: MusicVideo | null,
  talentCount: number,
  labels: SongSummaryLabels,
  format: SongSummaryFormat,
  locale: Locale,
): SummaryPart[] {
  const first = pioneerOf(videos);
  if (!first || !hero) return [];
  const title = { text: song, wrap: true };

  if (videos.length === 1) {
    return summaryOf(labels.single, {
      song: title,
      name: format.name(first),
      date: format.date(first.startedAt),
      kind: labels.kindsOne[songDisplayKindOf(first)],
    });
  }

  const counts: Record<MusicDisplayKind, number> = { original: 0, cover: 0, dance: 0 };
  for (const video of videos) counts[songDisplayKindOf(video)] += 1;
  // Ties go to the order the buttons are in.
  const kind = SONG_KINDS.reduce((best, next) => (counts[next] > counts[best] ? next : best));
  const kindCount = counts[kind];
  const head = summaryOf(
    kindCount === videos.length
      ? labels.manyAll
      : // Half or more, and more than one: otherwise it says little.
        kindCount * 2 >= videos.length && kindCount > 1
        ? labels.manyKind
        : labels.many,
    {
      song: title,
      talents: countOf(talentCount, format.number, labels.talents),
      videos: format.number(videos.length),
      kindCount: format.number(kindCount),
      kind: labels.kinds[kind],
    },
  );

  // The first of the views order, named only when every count is known: a hidden or
  // missing count could be the largest, so "most viewed" would be a guess.
  const top = sortLineage(videos, 'views')[0];
  const allKnown = videos.every(
    (video) => video.viewCount !== null && video.viewCount !== undefined,
  );
  const topViews = allKnown ? (top?.viewCount ?? null) : null;
  const isFirst = hero.id === first.id;
  const heroValues = {
    name: format.name(hero),
    date: format.date(hero.startedAt),
    kind: labels.kindsOne[songDisplayKindOf(hero)],
  };
  const tail =
    topViews === null
      ? summaryOf(isFirst ? labels.first : labels.hero, heroValues)
      : top.id === hero.id
        ? summaryOf(isFirst ? labels.firstIsTop : labels.heroIsTop, {
            ...heroValues,
            views: format.views(topViews),
          })
        : // One sentence, so the summary is never more than two.
          summaryOf(isFirst ? labels.firstAndTop : labels.heroAndTop, {
            ...heroValues,
            top: format.name(top),
            views: format.views(topViews),
          });
  return joinSummaries(locale, head, tail);
}
