import { groupSongs } from '@/domain/song/song-tags';
import { hasOldSongKeys, mergeStoredSongs, type StoredSong } from '@/domain/song/stored-songs';
import { STREAM_CATEGORIES } from '@/domain/tag/tags';
import { buildSongTagStoplist } from '@/domain/video/music';
import { canonicalTagForSongKey, KNOWN_SERIES } from '@/ingestion/tags';

import { getMusicCatalog, getSongCatalog, getTalents } from './queries';

/**
 * Every song with a page, under its current key: what `/music/songs` lists and
 * the sitemap links to. Rows stored before the nightly job merged spellings are
 * replaced with the song page's numbers. That needs the much larger catalog, so
 * it is only read when there are such rows. Every read is a shared cached one.
 */
export async function listSongs(): Promise<StoredSong[]> {
  const stored = await getSongCatalog();
  if (!hasOldSongKeys(stored, canonicalTagForSongKey)) return stored;
  const [catalog, roster] = await Promise.all([getMusicCatalog(), getTalents()]);
  const stoplist = buildSongTagStoplist({
    categories: STREAM_CATEGORIES,
    roster,
    seriesTags: KNOWN_SERIES.map((series) => series.canonical),
  });
  const groups = groupSongs(catalog.videos, stoplist, canonicalTagForSongKey);
  return mergeStoredSongs(stored, groups, stoplist, canonicalTagForSongKey);
}
