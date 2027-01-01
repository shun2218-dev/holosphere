/**
 * The one video a song's page is about (#616). Its picture, backdrop, button and summary
 * use it, and so does the search.
 */

import { videoOwnerIds } from '@/data/shared-channel';
import { fillTemplate } from '@/utils/template';

import {
  isKaraoke,
  isShorts,
  type MusicVideo,
  NON_SONG_FORMAT_TAGS,
  normalizeForSearch,
  songDisplayKindOf,
} from '../video/music';
import { chronoCompare, pioneerOf } from './song-lineage';

/**
 * An English word on its own: not the "MV" of "MVP", nor the "clips" of "#hololiveclips".
 * `\b` won't do: it takes "_" as a letter.
 */
const word = (pattern: string) => `(?<![a-z0-9])(?:${pattern})(?![a-z0-9])`;

/** A music video. Many don't say so, so it is only a preference. */
const MUSIC_VIDEO = new RegExp(`${word('m/?v|music ?videos?')}|ミュージックビデオ`);

/**
 * Teasers, 3D lives, live versions, fan cams and clips: normal videos, but not the song's own. 「予告状」 and
 * 「推しカメレオン」 are other words, and "music clip" is not a clip of something. "3D LIVE" can be
 * inside a hashtag, with a year after it (#ReGLOSS3DLIVE, #3DLIVE2024). "Live" alone may be the
 * song's name, so it needs "ver" or "version" after it.
 */
const NOT_THE_RELEASE = new RegExp(
  [
    '予告(?!状)|ティー?ザー',
    word('teasers?|trailers?'),
    '3d ?(?:(?:birthday|生誕|誕生日|周年) ?)?(?:ライブ|live(?![a-z]))',
    word('live[ _-]?ver(?:sion)?'),
    `推しカメ(?:ラ|(?![ァ-ー]))|${word('fan ?cam')}`,
    `切り?抜き|${word('(?<!music )clips?')}`,
  ].join('|'),
);

const FORMAT_TAGS: ReadonlySet<string> = new Set(NON_SONG_FORMAT_TAGS.map(normalizeForSearch));

/** What the choice looks at. The nightly job has no more than this (#706). */
export type HeroVideo = Pick<
  MusicVideo,
  'id' | 'title' | 'hostId' | 'startedAt' | 'durationMin' | 'tags'
> & { participantIds: readonly string[] };

/** Smaller is better. A tag counts only when it names a format: the others may be the song. */
function rankOf({ title, tags }: HeroVideo): number {
  const texts = [title, ...tags.filter((tag) => FORMAT_TAGS.has(normalizeForSearch(tag)))].map(
    (text) => text.normalize('NFKC').toLowerCase().replace(/\s+/g, ' '),
  );
  if (texts.some((text) => NOT_THE_RELEASE.test(text))) return 2;
  return texts.some((text) => MUSIC_VIDEO.test(text)) ? 0 : 1;
}

const isNormal = (video: HeroVideo) => !isShorts(video) && !isKaraoke(video);

/**
 * Pass every video of the song, never a filtered list. `null` only without videos.
 *
 *   - **With an original:** the earliest music video, else the earliest other normal video,
 *     else the earliest teaser, live, fan cam or clip. Without any normal video, the earliest
 *     Short.
 *   - **Without one:** the first video. When that is a Short, the same person's earliest
 *     normal video, if they have one.
 */
export function pickSongHero<V extends HeroVideo>(videos: readonly V[]): V | null {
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

/** A video whose picture stands for a song. */
export interface SongArt {
  videoId: string;
  /** A Short. */
  vertical: boolean;
}

/** The hero's picture, for the song's page, the search and the lists of songs (#652). A Short keeps its vertical shape. */
export function heroArtOf(hero: HeroVideo | null): SongArt | null {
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
