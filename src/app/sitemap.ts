import type { MetadataRoute } from 'next';

import { getMusicCatalog, getMusicRankings, getTalents } from '@/db/queries';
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
 * to know who is on a music video) and the one-row song rankings, for the date. No new
 * query and no fetching on the request path. The route itself is cached by Next
 * (it touches no request-time API).
 *
 * `lastModified` is the nightly song rollup's time on the music pages, whose song
 * lists and gains it rebuilds. The other pages have no date of their own, so they have none: never
 * "now" or a site-wide date, which would be a false freshness signal.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [talents, songs, catalog, rankings] = await Promise.all([
    getTalents(),
    listSongs(),
    getMusicCatalog(),
    getMusicRankings(),
  ]);
  const onMusic = new Set(catalog.videos.flatMap((video) => video.participantIds));
  return buildSitemapEntries({
    siteUrl: getSiteUrl(),
    talentIds: talents.map((talent) => talent.id),
    talentMusicIds: talents.map((talent) => talent.id).filter((id) => onMusic.has(id)),
    songKeys: songs.map((song) => song.songKey),
    musicUpdatedAt: rankings.computedAt,
  });
}
