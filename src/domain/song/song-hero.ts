/**
 * The one video a song's page is about (#616): its picture, backdrop, button and summary
 * all use it, and so does the song a search finds. An original shows its music video, and a song with only covers the video of
 * whoever posted it first.
 */

import { videoOwnerIds } from '@/data/shared-channel';
import { fillTemplate } from '@/utils/template';

import { isKaraoke, isShorts, type MusicVideo, songDisplayKindOf } from '../video/music';
import { chronoCompare, pioneerOf } from './song-lineage';

/**
 * An English word on its own: not the "MV" of "MVP", nor the "clips" of "#hololiveclips".
 * `\b` won't do: it takes "_" as a letter.
 */
const word = (pattern: string) => `(?<![a-z0-9])(?:${pattern})(?![a-z0-9])`;

/** A music video. Many don't say so, so it is only a preference. */
const MUSIC_VIDEO = new RegExp(`${word('m/?v|music ?videos?')}|ミュージックビデオ`);

/**
 * Teasers, 3D lives, fan cams and clips: normal videos, but not the song's own. 「予告状」 is
 * a word of its own, a "music clip" is a music video, and tags run into "3D LIVE"
 * (#ReGLOSS3DLIVE).
 */
const NOT_THE_RELEASE = new RegExp(
  [
    '予告(?!状)|ティー?ザー',
    word('teasers?|trailers?'),
    '3d ?(?:(?:birthday|生誕|誕生日|周年) ?)?(?:ライブ|live(?![a-z0-9]))',
    `推しカメラ|${word('fan ?cam')}`,
    `切り?抜き|${word('(?<!music )clips?')}`,
  ].join('|'),
);

/** Smaller is better. */
function rankOf(video: MusicVideo): number {
  const title = video.title.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ');
  if (NOT_THE_RELEASE.test(title)) return 2;
  return MUSIC_VIDEO.test(title) ? 0 : 1;
}

const isNormal = (video: MusicVideo) => !isShorts(video) && !isKaraoke(video);

/**
 * Pass every video of the song, never a filtered list. `null` only without videos.
 *
 *   - **With an original:** the earliest music video, else the earliest other normal video,
 *     else the earliest teaser, live, fan cam or clip. Without any normal video, the earliest
 *     Short.
 *   - **Without one:** the first video. When that is a Short, the same person's earliest
 *     normal video, if they have one.
 */
export function pickSongHero(videos: readonly MusicVideo[]): MusicVideo | null {
  const originals = videos.filter((video) => songDisplayKindOf(video) === 'original');
  if (originals.length > 0) {
    const [best] = originals
      .filter(isNormal)
      .sort((a, b) => rankOf(a) - rankOf(b) || chronoCompare(a, b));
    return best ?? pioneerOf(originals.filter(isShorts)) ?? pioneerOf(originals);
  }

  const first = pioneerOf(videos);
  if (!first || !isShorts(first)) return first;
  // By owner, not channel: two talents share one (#532).
  const owners = videoOwnerIds(first);
  const theirs = videos.filter(
    (video) => isNormal(video) && videoOwnerIds(video).some((id) => owners.includes(id)),
  );
  return pioneerOf(theirs) ?? first;
}

/** The hero's picture, for the song's page and the search. A Short keeps its vertical shape. */
export function heroArtOf(hero: MusicVideo | null): { videoId: string; vertical: boolean } | null {
  return hero && { videoId: hero.id, vertical: isShorts(hero) };
}

/** What the button says: it calls the hero the first video only when it is. */
export function heroWatchLabel(
  hero: MusicVideo,
  videos: readonly MusicVideo[],
  labels: { watchFirst: string; watchOriginal: string; watchPerson: string },
  name: (video: MusicVideo) => string,
): string {
  if (hero.id === pioneerOf(videos)?.id) return labels.watchFirst;
  if (songDisplayKindOf(hero) === 'original') return labels.watchOriginal;
  return fillTemplate(labels.watchPerson, { name: name(hero) });
}
