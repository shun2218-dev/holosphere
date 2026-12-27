import 'server-only';

import { cacheLife, cacheTag } from 'next/cache';
import { cache } from 'react';

import { getMusicCatalog, getTalents } from '@/db/queries';
import { MUSIC_TAG, STREAMS_TAG, TALENTS_TAG } from '@/db/tags';
import { groupSongs, songKeysByCoverage, songOf } from '@/domain/song/song-tags';
import { songHubHref } from '@/domain/song/song-url';
import { STREAM_CATEGORIES } from '@/domain/tag/tags';
import { buildSongTagStoplist } from '@/domain/video/music';
import type { Locale } from '@/i18n/config';
import { canonicalTagForSongKey, KNOWN_SERIES } from '@/ingestion/tags';

/**
 * Keys that two different songs share, so a setlist's title could open a page about the
 * other one, and links to neither. Kept by hand, only with cases someone has confirmed
 * (#596): a different singer doesn't mean a different song, since covers are normal.
 */
const SHARED_SONG_KEYS: ReadonlySet<string> = new Set([
  'twilight', // IRyS's "TwiLight" and Towa's "Twilight"
  'error', // AZKi's "ERROR" and Towa's "-ERROR"
  'コトノハ', // AZKi's and Roboco's own songs
  'オレンジ', // the "Toradora!" ending theme and SMAP's song
  '初恋', // Marine sang it in 2024; the page is about Kobo's own song from 2026
]);

type Roster = Awaited<ReturnType<typeof getTalents>>;

const stoplistOf = (roster: Roster) =>
  buildSongTagStoplist({
    categories: STREAM_CATEGORIES,
    roster,
    seriesTags: KNOWN_SERIES.map((series) => series.canonical),
  });

/**
 * The keys of the songs that have a page. Cached with the catalog's tags, so choosing
 * someone on a live's page doesn't group the whole catalog again.
 */
async function songKeys(): Promise<string[]> {
  'use cache';
  cacheLife('hours');
  cacheTag(STREAMS_TAG, MUSIC_TAG, TALENTS_TAG);
  const [catalog, roster] = await Promise.all([getMusicCatalog(), getTalents()]);
  return songKeysByCoverage(groupSongs(catalog.videos, stoplistOf(roster), canonicalTagForSongKey));
}

/**
 * Finds a setlist title's own page. Null when it has none, or when that page may be
 * about another song, so a title never links to a 404 or a wrong song. The songs are
 * today's catalog, grouped the way the song page finds its song (same stoplist, same
 * spellings).
 */
export const songLinks = cache(
  async (locale: Locale): Promise<(title: string) => string | null> => {
    const [keys, roster] = await Promise.all([songKeys(), getTalents()]);
    const songs = new Set(keys);
    const stoplist = stoplistOf(roster);
    return (title) => {
      const key = songOf(title, stoplist, canonicalTagForSongKey)?.key;
      return key !== undefined && songs.has(key) && !SHARED_SONG_KEYS.has(key)
        ? songHubHref(locale, key)
        : null;
    };
  },
);
