import type { MusicVideo } from '../video/music';
import { songTagsOf } from '../video/music';
import { songKeyFromTag } from './song-key';

/**
 * How many videos in the catalog carry each canonical song key — the "(N)"
 * behind "see other covers", counting the video you are looking at.
 *
 * Built over the **whole** slice rather than the current filter, so the figure
 * is a property of the song and does not shift when a facet is toggled. This
 * ran inline in `/music`'s body before, where it was untested and invisible to
 * the song hub, which shows the same number.
 *
 * A video can carry more than one song tag (a medley); each contributes to its
 * own key. Tags that do not reduce to a key (`songKeyFromTag` returns `''`) are
 * skipped rather than counted under an empty key.
 */
export function coverCountsBySongKey(
  videos: readonly MusicVideo[],
  stoplist: ReadonlySet<string>,
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const video of videos) {
    for (const tag of songTagsOf(video, stoplist)) {
      const key = songKeyFromTag(tag);
      if (key === '') continue;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  return counts;
}

/**
 * The first song key a video reduces to, or `null` when none of its tags name a
 * song. Pairs with {@link coverCountsBySongKey}: a card shows the key it links
 * to and the count for that key.
 */
export function primarySongKeyOf(video: MusicVideo, stoplist: ReadonlySet<string>): string | null {
  const tag = songTagsOf(video, stoplist).find((t) => songKeyFromTag(t) !== '');
  return tag ? songKeyFromTag(tag) : null;
}
