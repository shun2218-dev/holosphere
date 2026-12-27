/**
 * The frame of a talent's page (#385): its sections, in the order they appear, and
 * the numbers in its summary.
 */

import type { Locale } from '@/i18n/config';
import { splitCount } from '@/utils/format';

import type { MusicVideo } from '../video/music';
import {
  countSinging,
  KARAOKE_PREVIEW,
  type KaraokeCard,
  type SingingCounts,
  toKaraokeCard,
} from './music-highlights';
import type { ViewGains } from './weekly-views';

/** The sections of the main column, in page order. Each is also the section's `id`. */
export const TALENT_SECTIONS = [
  'songs',
  'lives',
  'views',
  'moments',
  'recent',
  'direction',
  'games',
  'collab',
] as const;

export type TalentSectionId = (typeof TALENT_SECTIONS)[number];

export interface TocItem {
  id: TalentSectionId;
  label: string;
}

/**
 * The table of contents: only the sections on the page, empty ones with a text
 * included (#529), in page order, whatever order `present` lists them in.
 */
export function talentTocItems(
  present: Partial<Record<TalentSectionId, boolean>>,
  labels: Record<TalentSectionId, string>,
): TocItem[] {
  return TALENT_SECTIONS.filter((id) => present[id]).map((id) => ({ id, label: labels[id] }));
}

/** A number split for display: the figure large, its unit small. */
export interface StatValue {
  value: string;
  unit: string;
}

/** The growth rollup's window when it has no points yet (`buildGrowthSeries`' default). */
const GROWTH_WINDOW_DAYS = 90;

/**
 * The summary's "views gained" figure, from the same `buildViewGains` result as the
 * views section's headline (#386), so the two always agree: `+4,977` and `万`,
 * `+49.8` and `M`. The label uses `days`, the real span of the series. A dash with
 * no unit, over the 90-day window, when there is no series yet.
 */
export function viewGainStat(
  gains: Pick<ViewGains, 'total' | 'days'> | null,
  locale: Locale,
): StatValue & { days: number } {
  if (gains === null) return { value: '—', unit: '', days: GROWTH_WINDOW_DAYS };
  const { number, suffix } = splitCount(gains.total, locale);
  return { value: gains.total > 0 ? `+${number}` : number, unit: suffix, days: gains.days };
}

/** A count with grouping: `1,144`. */
export function formatWholeCount(count: number, locale: string): string {
  return new Intl.NumberFormat(locale).format(count);
}

/** Minutes as whole hours: `1,324`. */
export function formatHours(minutes: number, locale: string): string {
  return formatWholeCount(Math.round(minutes / 60), locale);
}

/**
 * The hero's way into their songs (#427), worded by what their music page would list,
 * counted with that page's own tabs:
 *
 * - `songs`: a song on the default tab (「歌った曲を見る」).
 * - `karaoke`: no song, but karaoke streams (「歌枠を見る（2本）」). The button goes to
 *   the 歌 section on the page, which shows the newest of them. Before Shorts, because
 *   the page then has them to show.
 * - `shorts`: only sung Shorts, karaoke ones too (「歌った曲を見る（Shorts）」).
 *
 * Null when they sing nowhere.
 */
export type SongsEntry = { kind: 'songs' | 'shorts' } | { kind: 'karaoke'; count: number };

export function songsEntry(singing: SingingCounts): SongsEntry | null {
  if (singing.songs > 0) return { kind: 'songs' };
  if (singing.karaoke > 0) return { kind: 'karaoke', count: singing.karaoke };
  return singing.shorts > 0 ? { kind: 'shorts' } : null;
}

/**
 * Their music-slice counts and newest karaoke streams, plus the karaoke streams
 * outside that slice (`getTalentKaraokeVideos`), the way their music page lists both
 * (#427). The outside ones are never in the slice, so nothing is counted twice.
 */
export function withOutsideKaraoke(
  slice: { singing: SingingCounts; karaoke: readonly KaraokeCard[] },
  outside: readonly MusicVideo[],
): { singing: SingingCounts; karaoke: KaraokeCard[] } {
  const extra = countSinging(outside);
  const karaoke = [...slice.karaoke, ...extra.karaoke.map(toKaraokeCard)]
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt) || a.id.localeCompare(b.id))
    .slice(0, KARAOKE_PREVIEW);
  return {
    singing: {
      songs: slice.singing.songs + extra.singing.songs,
      shorts: slice.singing.shorts + extra.singing.shorts,
      karaoke: slice.singing.karaoke + extra.singing.karaoke,
    },
    karaoke,
  };
}

/** How long after their debut someone's page lists the others in their unit (#427). */
export const NEWCOMER_DAYS = 365;

/**
 * Whether they debuted within {@link NEWCOMER_DAYS} of `today` (both `YYYY-MM-DD`,
 * Japan time): their page then lists the people they debuted with. Not before the
 * debut either, for a talent announced ahead of it.
 */
export function isNewcomer(debutDate: string, today: string): boolean {
  const days =
    (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${debutDate}T00:00:00Z`)) / 86_400_000;
  return Number.isFinite(days) && days >= 0 && days <= NEWCOMER_DAYS;
}
