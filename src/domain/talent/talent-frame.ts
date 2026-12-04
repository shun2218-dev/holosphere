/**
 * The frame of a talent's page (#385): its sections, in the order they appear, and
 * the numbers in its summary.
 */

import type { Locale } from '@/i18n/config';
import { splitCount } from '@/utils/format';

import type { MusicFilter } from '../video/music';
import type { ViewGains } from './weekly-views';

/** The sections of the main column, in page order. Each is also the section's `id`. */
export const TALENT_SECTIONS = [
  'songs',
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
 * The table of contents: only the sections that have something to show, in page
 * order, whatever order `present` lists them in.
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
 * The hero's way into their songs (#427). Always shown when they sing anywhere, and
 * worded by what there is:
 *
 * - `songs`: songs in the default view of their music page (「歌った曲を見る」), or
 *   only songs sung in karaoke streams, which that page lists with `?karaoke=1`.
 * - `shorts`: only Shorts songs (「歌った曲を見る（Shorts）」).
 * - `karaoke`: no song at all, but karaoke streams (「歌枠を見る（2本）」). Those are
 *   outside the music slice, so the button goes to the 歌 section on the page,
 *   which shows them.
 *
 * Null when there is nothing to go to.
 */
export type SongsEntry =
  | { kind: 'songs' | 'shorts'; filter: MusicFilter }
  | { kind: 'karaoke'; count: number };

export function songsEntry(
  songsFilter: MusicFilter | null,
  karaokeCount: number,
): SongsEntry | null {
  if (songsFilter) {
    const shortsOnly = songsFilter.shorts === 'include' && !songsFilter.karaoke;
    return { kind: shortsOnly ? 'shorts' : 'songs', filter: songsFilter };
  }
  return karaokeCount > 0 ? { kind: 'karaoke', count: karaokeCount } : null;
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
