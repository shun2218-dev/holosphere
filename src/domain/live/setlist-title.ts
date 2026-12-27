import type { CanonicalTag } from '../song/song-tags';
import { songOf } from '../song/song-tags';

/**
 * Keys that two different songs share. A setlist's title could open a page about the other
 * one, and that page could list a live of the other one, so neither links to the other.
 * Kept by hand, only with cases someone has confirmed (#596): a different singer doesn't
 * mean a different song, since covers are normal.
 */
const SHARED_SONG_KEYS: ReadonlySet<string> = new Set([
  'twilight', // IRyS's "TwiLight" and Towa's "Twilight"
  'error', // AZKi's "ERROR" and Towa's "-ERROR"
  'コトノハ', // AZKi's and Roboco's own songs
  'オレンジ', // the "Toradora!" ending theme and SMAP's song
  '初恋', // Marine sang it in 2024; the page is about Kobo's own song from 2026
]);

/**
 * The key of the song page a name in a setlist belongs to, whether or not the page
 * exists. The live's page and the song's page both ask here, so their links agree.
 */
export function songKeyOfTitle(
  title: string,
  stoplist: ReadonlySet<string>,
  canonicalTag: CanonicalTag,
): string | null {
  const key = songOf(title, stoplist, canonicalTag)?.key;
  return key === undefined || SHARED_SONG_KEYS.has(key) ? null : key;
}

/** 「星街すいせいメドレー（Newton、ソワレ）」, taken apart. Together they are the title again. */
export interface MedleyTitle {
  before: string;
  songs: string[];
  after: string;
}

/** Between two songs of a medley, in every language: titles aren't translated. */
export const MEDLEY_JOIN = '、';

/**
 * Songs with a 「、」 in their own name. A medley's title joins its songs with one, so without
 * this list the name would come apart. The test fails for a setlist's title that is missing;
 * add one by hand when it is only ever sung in a medley.
 */
const TITLES_WITH_JOIN = [
  'アデュー、サロー',
  'こちら、幸福安心委員会です。',
  'のんびりと、',
  'また、おかえり。',
  '世界は巡り、やがて君のものになる',
  '嗚呼、素晴らしきニャン生',
  '天球、彗星は夜を跨いで',
  '失礼しますが、RIP♡',
  '好き、泣いちゃいそうだ',
  '宵の余、良い！',
  '未だ、青い',
  '私、アイドル宣言',
  'LOVE受信、ヒクツ発信',
];

/** The songs in 「A、B」, each name whole. */
function splitSongs(names: string): string[] {
  const pieces = names.split(MEDLEY_JOIN);
  const songs: string[] = [];
  while (pieces.length > 0) {
    const whole = TITLES_WITH_JOIN.map((title) => title.split(MEDLEY_JOIN)).find((title) =>
      title.every((piece, index) => piece === pieces[index]),
    );
    songs.push(pieces.splice(0, whole?.length ?? 1).join(MEDLEY_JOIN));
  }
  return songs;
}

/** The songs a medley's title names. Null for any other title, or when it names none. */
export function medleyOf(title: string): MedleyTitle | null {
  const match = /^(.*メドレー[^（）]*（)(.+)(）)$/.exec(title);
  if (!match) return null;
  const [, before, songs, after] = match;
  return { before, songs: splitSongs(songs), after };
}
