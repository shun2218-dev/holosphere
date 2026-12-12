import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';

import { groupByYear, songCounts } from '../talent/talent-music';
import type { MusicVideo } from '../video/music';
import { countOf, joinSummaries, type SummaryPart, summaryOf } from './summary';

export type TalentMusicSummaryLabels = Dictionary['summary']['talentMusic'];

/**
 * A talent's songs in a sentence or two (#445, HU-pages-sp), beside the big count:
 * how many are originals and how many covers (the numbers that stood beside the
 * count), then what the newest year's songs were, as the list's first year heading
 * counts them. The most viewed song isn't said: 歌のあゆみ, right below, says it.
 *
 * @param songs The 歌 tab, newest first: the count's own list.
 */
export function buildTalentMusicSummary(
  name: string,
  songs: readonly MusicVideo[],
  labels: TalentMusicSummaryLabels,
  number: (value: number) => string,
  locale: Locale,
): SummaryPart[] {
  if (songs.length === 0) return [];
  const split = splitKinds(songs);
  const originals = countOf(split.originals, number, labels.originals);
  const covers = countOf(split.covers, number, labels.covers);

  const head =
    songs.length === 1
      ? summaryOf(labels.oneSong, {
          name,
          kind: labels.kinds[split.originals ? 'original' : 'cover'],
        })
      : split.covers === 0
        ? summaryOf(labels.allOriginals, { name, count: number(songs.length) })
        : split.originals === 0
          ? summaryOf(labels.allCovers, { name, count: number(songs.length) })
          : split.originals === split.covers
            ? summaryOf(labels.equal, { name, each: number(split.originals), originals, covers })
            : summaryOf(labels.both, { name, originals, covers });

  // The newest year, as the list heads it. Left out when it is every song.
  const [latest] = groupByYear(songs);
  if (!latest || latest.items.length === songs.length) return head;
  const year = splitKinds(latest.items);
  const values = {
    year: String(latest.year),
    count: number(latest.items.length),
    originals: countOf(year.originals, number, labels.originals),
    covers: countOf(year.covers, number, labels.covers),
  };
  const tail =
    latest.items.length === 1
      ? summaryOf(labels.yearOne, {
          ...values,
          kind: labels.kinds[year.originals ? 'original' : 'cover'],
        })
      : year.covers === 0
        ? summaryOf(labels.yearAllOriginals, values)
        : year.originals === 0
          ? summaryOf(labels.yearAllCovers, values)
          : summaryOf(labels.yearBoth, values);
  return joinSummaries(locale, head, tail);
}

/** Originals and covers, counted as the header counts them. */
const splitKinds = (songs: readonly MusicVideo[]) => songCounts({ songs: [...songs] });
