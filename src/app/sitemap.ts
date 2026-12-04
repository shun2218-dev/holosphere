import type { MetadataRoute } from 'next';

import { getLatestStreamDate, getMusicCatalog, getMusicRankings, getTalents } from '@/db/queries';
import { listSongs } from '@/db/song-list';
import { buildSitemapEntries } from '@/seo/sitemap-urls';
import { getSiteUrl } from '@/site';

/**
 * Dynamic sitemap (`/sitemap.xml`): home, the collections, the branches, every
 * talent and their music page, and every song, for every locale with hreflang
 * alternates (see {@link buildSitemapEntries}).
 *
 * Every read is one the pages already make, from the same hourly `use cache`
 * entries: the roster, the song list `/music/songs` shows, the music catalog (only
 * to know who is on a music video) and two one-row reads for the dates. No new
 * query and no fetching on the request path. The route itself is cached by Next
 * (it touches no request-time API).
 *
 * `lastModified` comes from data that says when the pages' content changed: the
 * newest imported video for the talent and tag pages, and the nightly song rollup
 * for the music pages. Never "now", which would be a false freshness signal.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [talents, songs, catalog, rankings, latestStream] = await Promise.all([
    getTalents(),
    listSongs(),
    getMusicCatalog(),
    getMusicRankings(),
    getLatestStreamDate(),
  ]);
  const onMusic = new Set(catalog.videos.flatMap((video) => video.participantIds));
  return buildSitemapEntries({
    siteUrl: getSiteUrl(),
    talentIds: talents.map((talent) => talent.id),
    talentMusicIds: talents.map((talent) => talent.id).filter((id) => onMusic.has(id)),
    songKeys: songs.map((song) => song.songKey),
    streamsUpdatedAt: latestStream,
    musicUpdatedAt: rankings.computedAt,
  });
}
