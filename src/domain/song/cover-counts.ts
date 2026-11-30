import type { MusicVideo } from '../video/music';
import { type CanonicalTag, songsOf } from './song-tags';

/**
 * The first song key a video reduces to, or `null` when none of its tags name a
 * song. Pairs with `groupSongs`: a card shows the key it links to and how many
 * videos that song has.
 */
export function primarySongKeyOf(
  video: MusicVideo,
  stoplist: ReadonlySet<string>,
  canonicalTag: CanonicalTag,
): string | null {
  const [key = null] = songsOf(video, stoplist, canonicalTag).keys();
  return key;
}
