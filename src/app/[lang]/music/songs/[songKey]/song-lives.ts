import 'server-only';

import { LIVE_SETLISTS } from '@/data/live-setlists';
import { LIVES } from '@/data/lives';
import { songKeyOfTitle } from '@/domain/live/setlist-title';
import { indexSongLives, type SongLive } from '@/domain/live/song-lives';
import { canonicalTagForSongKey } from '@/ingestion/tags';

/** The last index made. The lives are fixed, so only another stoplist asks for a new one. */
let last: { words: string; index: ReadonlyMap<string, SongLive[]> } | null = null;

/**
 * The lives a song was sung at. Every setlist is read once in a process, not for each
 * request. A title is this song exactly when the live's page would link it here.
 */
export function songLivesOf(key: string, stoplist: ReadonlySet<string>): readonly SongLive[] {
  // The stoplist has the roster's names, which can change while the process runs.
  const words = [...stoplist].join('\n');
  if (last?.words !== words) {
    const keyOf = (title: string) => songKeyOfTitle(title, stoplist, canonicalTagForSongKey);
    last = { words, index: indexSongLives(LIVES, LIVE_SETLISTS, keyOf) };
  }
  return last.index.get(key) ?? [];
}
