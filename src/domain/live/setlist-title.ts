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

/** The songs a medley's title names. Null for any other title, or when it names none. */
export function medleyOf(title: string): MedleyTitle | null {
  const match = /^(.*メドレー[^（）]*（)(.+)(）)$/.exec(title);
  if (!match) return null;
  const [, before, songs, after] = match;
  return { before, songs: songs.split(MEDLEY_JOIN), after };
}
