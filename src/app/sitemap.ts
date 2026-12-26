import type { MetadataRoute } from 'next';

import { LIVES } from '@/data/lives';
import {
  getMusicCatalog,
  getMusicRankings,
  getTalentKaraokeVideos,
  getTalents,
} from '@/db/queries';
import { groupSongs, songKeysByCoverage } from '@/domain/song/song-tags';
import { STREAM_CATEGORIES } from '@/domain/tag/tags';
import { buildSongTagStoplist } from '@/domain/video/music';
import { canonicalTagForSongKey, KNOWN_SERIES } from '@/ingestion/tags';
import { buildSitemapEntries, talentsWithMusic } from '@/seo/sitemap-urls';
import { getSiteUrl } from '@/site';

/**
 * Dynamic sitemap (`/sitemap.xml`): home, the collections, the branches, every
 * talent and their music page, every past live, and every song, for every locale with hreflang
 * alternates (see {@link buildSitemapEntries}).
 *
 * Every read is one the pages already make, from the same hourly `use cache`
 * entries: the roster, the music catalog, the one-row song rankings for the date,
 * and, for a talent on no catalog video, the karaoke streams their music page
 * reads (`getTalentKaraokeVideos`), so a talent with only 歌枠 has their music page
 * listed too (#454). That adds up to two cached database reads per talent the
 * catalog misses (the whole roster on an empty catalog), and no fetching from
 * YouTube on the request path. The route
 * itself is cached by Next (it touches no request-time API).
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
  const talentIds = talents.map((talent) => talent.id);
  const onCatalog = new Set(catalog.videos.flatMap((video) => video.participantIds));
  const talentMusicIds = await talentsWithMusic(
    talentIds,
    onCatalog,
    async (id) => (await getTalentKaraokeVideos(id)).length > 0,
  );
  return buildSitemapEntries({
    siteUrl: getSiteUrl(),
    talentIds,
    talentMusicIds,
    liveSlugs: LIVES.map(({ slug }) => slug),
    songKeys: songKeysByCoverage(songs),
    musicUpdatedAt: rankings.computedAt,
  });
}
