/**
 * View models of a live: who was on stage, and what a row of a list shows. Like the refs in
 * `refs.ts`, names, dates and addresses are ready for the page's language.
 */

import type { ArtworkCrop } from '@/domain/video/artwork';

/** Someone on stage. Without an id, they aren't in the roster: only a name. */
export type LivePerson =
  | { id: null; name: string }
  | {
      id: string;
      /** In the page's language. */
      name: string;
      /** Their colour (hex). */
      color: string;
      picture?: { videoId: string; crop: ArtworkCrop };
      href: string;
    };

/** What one live's row needs, wherever it is listed: `/lives`, a talent's page, a song's. */
export interface LiveRowData {
  slug: string;
  href: string;
  title: string;
  /** 「08.23–24」 */
  date: string;
  /** The first of those days, `YYYY-MM-DD`. */
  startDate: string;
  /** 「本日開催」, on a day with a show (#660). */
  mark?: string | null;
}

export interface LiveRowItem extends LiveRowData {
  /** A fes. shows a wall of faces instead of a row. */
  isFes: boolean;
  venue: string | null;
  stageCount?: number;
  /** Everyone who is named, in the order to show them. */
  people: readonly LivePerson[];
  /** How many were on stage, which can be more than are named. */
  headCount: number;
}
