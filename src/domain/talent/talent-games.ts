/**
 * 「よく遊ぶゲーム」 on a talent's page (#707): the games they play most, the first four with
 * their newest stream, the rest as names.
 *
 * Only tags on their own videos with the `game` category count. The category and the tags
 * are automatic, so a wrong one can still slip in; the lists below take out what is known
 * not to be a game.
 *
 * Pure. It runs inside the cached read (`getTalentPageData`) over streams that read already
 * has, and returns only the chosen few, so the saved page stays small (ARCHITECTURE §3.4).
 * It orders one person's games and never compares talents.
 */
import { TALENT_NAME_TAGS } from '@/data/talent-name-tags';
import { canonicalizeTag, isHashtag, KNOWN_SERIES } from '@/ingestion/tags';

import { isFormatTag } from '../tag/format-tags';
import { normalizeTagName } from '../tag/tag-view';
import { isStreamCategory } from '../tag/tags';
import type { StreamFacts } from '../types';
import { isShorts } from '../video/music';
import { recentVideoIds } from './recent-videos';

/** A game and how many of their own game videos have its tag. */
export interface GameCount {
  /** The spelling to show. Every other spelling leads to the same tag page. */
  tag: string;
  count: number;
}

export interface GameVideo {
  id: string;
  title: string;
  /** ISO-8601. */
  startedAt: string;
  /** 0 when unknown. */
  durationMin: number;
}

/** A game shown with its newest stream. */
export interface GameWithVideo extends GameCount {
  video: GameVideo;
}

export interface TalentGameList {
  /** Most played first, at most {@link GAMES_WITH_VIDEO}. */
  top: GameWithVideo[];
  /** The rest of the {@link GAMES_LISTED} most played, in the same order. */
  others: GameCount[];
}

/** Games with a picture, and games in all. */
export const GAMES_WITH_VIDEO = 4;
export const GAMES_LISTED = 8;

/** Tags seen on game videos that are neither a game nor a format (`format-tags.ts`). */
const OTHER_TOPICS: readonly string[] = ['Cooking', 'Electone', 'MUSIC SPACE', '公式'];

/** One key for every spelling that the tag's page (`buildTagView`) lists together. */
const gameKey = (tag: string): string => normalizeTagName(canonicalizeTag(tag));

const NOT_GAME_KEYS: ReadonlySet<string> = new Set(
  [...OTHER_TOPICS, ...TALENT_NAME_TAGS, ...KNOWN_SERIES.map(({ canonical }) => canonical)].map(
    gameKey,
  ),
);

const canBeGame = (tag: string): boolean =>
  !isStreamCategory(tag) &&
  !isFormatTag(tag) &&
  !isHashtag(tag) &&
  !NOT_GAME_KEYS.has(gameKey(tag));

const compareTags = (a: string, b: string): number => a.localeCompare(b);

/** `own`: the talent's own videos (`isOwnVideo`), in any order. */
export function buildTalentGames(own: readonly StreamFacts[]): TalentGameList {
  const games = new Map<string, { spellings: Map<string, number>; videos: StreamFacts[] }>();
  for (const video of own) {
    if (!video.tags.includes('game')) continue;
    // Two spellings of one game on a video count once (#383).
    const onVideo = new Map<string, string>();
    for (const raw of video.tags) {
      const tag = canonicalizeTag(raw);
      const key = gameKey(tag);
      if (key && canBeGame(tag) && !onVideo.has(key)) onVideo.set(key, tag);
    }
    for (const [key, tag] of onVideo) {
      const game = games.get(key) ?? { spellings: new Map<string, number>(), videos: [] };
      game.spellings.set(tag, (game.spellings.get(tag) ?? 0) + 1);
      game.videos.push(video);
      games.set(key, game);
    }
  }

  const listed = [...games.values()]
    .map(({ spellings, videos }) => {
      // The spelling they have most often.
      const [[tag]] = [...spellings].sort((a, b) => b[1] - a[1] || compareTags(a[0], b[0]));
      return { tag, count: videos.length, videos };
    })
    .sort((a, b) => b.count - a.count || compareTags(a.tag, b.tag))
    .slice(0, GAMES_LISTED);

  const top: GameWithVideo[] = [];
  const others: GameCount[] = [];
  // No video twice: not one of 「最近の動画」 above, nor one of another game here.
  const shown = new Set(recentVideoIds(own));
  for (const { tag, count, videos } of listed) {
    const video =
      top.length < GAMES_WITH_VIDEO
        ? newest(videos.filter((entry) => !shown.has(entry.id) && !isShorts(entry)))
        : undefined;
    if (!video) {
      others.push({ tag, count });
      continue;
    }
    shown.add(video.id);
    const { id, title, startedAt, durationMin } = video;
    top.push({ tag, count, video: { id, title, startedAt, durationMin } });
  }
  return { top, others };
}

function newest(videos: readonly StreamFacts[]): StreamFacts | undefined {
  return videos.reduce<StreamFacts | undefined>(
    (best, video) => (!best || video.startedAt > best.startedAt ? video : best),
    undefined,
  );
}
