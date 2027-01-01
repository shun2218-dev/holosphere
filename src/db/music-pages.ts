import 'server-only';

import { cacheLife, cacheTag } from 'next/cache';
import type { SongGains } from '@/domain/song/song-growth';
import { heroArtOf, pickSongHero, type SongArt } from '@/domain/song/song-hero';
import { collectSongHub, type SongHub } from '@/domain/song/song-hub';
import { groupSongs } from '@/domain/song/song-tags';
import { STREAM_CATEGORIES } from '@/domain/tag/tags';
import {
  newestSongs,
  type TalentSongGroups,
  talentMusicVideos,
  talentSongGroups,
} from '@/domain/talent/talent-music';
import type { BranchId, Talent } from '@/domain/types';
import {
  buildSongTagStoplist,
  listBranchSongs,
  listSongs,
  type MusicVideo,
} from '@/domain/video/music';
import { canonicalTagForSongKey, KNOWN_SERIES } from '@/ingestion/tags';

import { getMusicCatalog, getTalentKaraokeVideos, getTalentSongGains, getTalents } from './queries';
import { ANALYTICS_TAG, MUSIC_TAG, STREAMS_TAG, TALENTS_TAG, talentTag } from './tags';

/**
 * What one page needs from the music catalog, and nothing else (#697).
 *
 * Next saves every `use cache` result a page reads next to that page in Vercel's page
 * cache (the "resume data cache"). A page that read `getMusicCatalog()` itself was
 * therefore saved with all ~5,500 videos: about 950 KB, two or three times per page. A
 * read inside another `use cache` isn't saved, only the outer result is. So pages that
 * are saved one per song, talent or branch read the catalog through these.
 *
 * Tagged like the reads inside, so an ingest or a nightly run refreshes them together.
 */

/** Tags that aren't songs. The names of series live in the ingestion layer. */
export const songTagStoplist = (roster: readonly Talent[]): ReadonlySet<string> =>
  buildSongTagStoplist({
    categories: STREAM_CATEGORIES,
    roster,
    seriesTags: KNOWN_SERIES.map((series) => series.canonical),
  });

export interface SongPageData {
  hub: SongHub;
  statsAsOf: string | null;
}

/** One song's videos. Null when no video in today's catalog has this key. */
export async function getSongPageData(key: string): Promise<SongPageData | null> {
  'use cache';
  cacheLife('hours');
  cacheTag(STREAMS_TAG, MUSIC_TAG, TALENTS_TAG);

  const [catalog, roster] = await Promise.all([getMusicCatalog(), getTalents()]);
  const hub = collectSongHub(catalog.videos, songTagStoplist(roster), key, canonicalTagForSongKey);
  return hub && { hub, statsAsOf: catalog.statsAsOf };
}

/**
 * The picture at the top of every song's page, by song key, for the lists of songs (#652).
 * One entry for all pages of the list, in the server's memory: a server that has just started
 * reads the whole catalog once, as `/music` does. Read it only while answering a request, so
 * that it isn't saved with a page.
 */
export async function getSongArts(): Promise<Record<string, SongArt>> {
  'use cache';
  cacheLife('hours');
  cacheTag(STREAMS_TAG, MUSIC_TAG, TALENTS_TAG);

  const [catalog, roster] = await Promise.all([getMusicCatalog(), getTalents()]);
  const groups = groupSongs(catalog.videos, songTagStoplist(roster), canonicalTagForSongKey);
  const arts: Record<string, SongArt> = {};
  for (const [key, { videos }] of groups) {
    const art = heroArtOf(pickSongHero(videos));
    if (art) arts[key] = art;
  }
  return arts;
}

export interface TalentMusicPageData {
  /** Every video of theirs the page lists, newest first. */
  videos: MusicVideo[];
  /** The songs those videos are of. */
  songGroups: TalentSongGroups;
  /** Views each of their videos gained in its last 7 days, by id (#432); `{}` until the rollup runs. */
  gains: SongGains;
  /** hololive's newest songs, for a page with no videos of its own. Empty for the others. */
  newest: MusicVideo[];
  statsAsOf: string | null;
}

/** How many of hololive's newest songs an empty page offers instead. */
const NEW_SONGS = 3;

/** One talent's music page. Only call it for someone on the roster. */
export async function getTalentMusicPageData(talentId: string): Promise<TalentMusicPageData> {
  'use cache';
  cacheLife('hours');
  cacheTag(STREAMS_TAG, MUSIC_TAG, TALENTS_TAG, ANALYTICS_TAG, talentTag(talentId));

  const [catalog, roster, karaoke, gains] = await Promise.all([
    getMusicCatalog(),
    getTalents(),
    getTalentKaraokeVideos(talentId),
    getTalentSongGains(talentId),
  ]);
  const videos = talentMusicVideos(catalog.videos, karaoke, talentId);
  const groups = groupSongs(catalog.videos, songTagStoplist(roster), canonicalTagForSongKey);
  return {
    videos,
    songGroups: talentSongGroups(groups, videos),
    gains,
    newest: videos.length === 0 ? newestSongs(listSongs(catalog.videos), NEW_SONGS) : [],
    statsAsOf: catalog.statsAsOf,
  };
}

export interface BranchSongsData {
  /** All of the branch's songs, as `/music?branch=…` counts them. */
  count: number;
  /** The newest `limit` of them. */
  newest: MusicVideo[];
}

/** The newest songs of one branch, for its page. */
export async function getBranchSongs(branch: BranchId, limit: number): Promise<BranchSongsData> {
  'use cache';
  cacheLife('hours');
  cacheTag(STREAMS_TAG, MUSIC_TAG, TALENTS_TAG);

  const [catalog, roster] = await Promise.all([getMusicCatalog(), getTalents()]);
  const songs = listBranchSongs(catalog.videos, branch, roster);
  return { count: songs.length, newest: songs.slice(0, limit) };
}
