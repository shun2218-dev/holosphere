import type { MetadataRoute } from 'next';

import { getMusicCatalog, getMusicRankings, getTalents } from '@/db/queries';
import { groupSongs, songKeysByCoverage } from '@/domain/song/song-tags';
import { STREAM_CATEGORIES } from '@/domain/tag/tags';
import { buildSongTagStoplist } from '@/domain/video/music';
import { canonicalTagForSongKey, KNOWN_SERIES } from '@/ingestion/tags';
import { buildSitemapEntries } from '@/seo/sitemap-urls';
import { getSiteUrl } from '@/site';

/**
 * Dynamic sitemap (`/sitemap.xml`): home, the collections, the branches, every
 * talent and their music page, and every song, for every locale with hreflang
 * alternates (see {@link buildSitemapEntries}).
 *
 * Every read is one the pages already make, from the same hourly `use cache`
 * entries: the roster, the music catalog and the one-row song rankings, for the
 * date. No new query and no fetching on the request path. The route itself is
 * cached by Next (it touches no request-time API).
 *
 * The songs come from today's catalog, grouped the way the song page finds its
 * song (same stoplist, same spellings), not from the nightly song list: a song
 * whose last video lost its tag after the rollup would be a 404, and a new song
 * would be missing until the next night.
 *
 * `lastModified` is the nightly song rollup's time, only on `/music`,
 * `/music/songs` and home, whose lists the rollup rebuilds. The other pages have
 * no date of their own, so they have none: never "now" or a site-wide date,
 * which would be a false freshness signal.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [talents, catalog, rankings] = await Promise.all([
    getTalents(),
    getMusicCatalog(),
    getMusicRankings(),
  ]);
  const stoplist = buildSongTagStoplist({
    categories: STREAM_CATEGORIES,
    roster: talents,
    seriesTags: KNOWN_SERIES.map((series) => series.canonical),
  });
  const songs = groupSongs(catalog.videos, stoplist, canonicalTagForSongKey);
  const onMusic = new Set(catalog.videos.flatMap((video) => video.participantIds));
  return buildSitemapEntries({
    siteUrl: getSiteUrl(),
    talentIds: talents.map((talent) => talent.id),
    talentMusicIds: talents.map((talent) => talent.id).filter((id) => onMusic.has(id)),
    songKeys: songKeysByCoverage(songs),
    musicUpdatedAt: rankings.computedAt,
  });
}
