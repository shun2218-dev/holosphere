import { first, type RawSearchParams } from '../search-params';
import {
  everyoneIn,
  hasTalent,
  LIVE_KINDS,
  type Live,
  type LiveFilter,
  type LiveKind,
  type LiveSetlist,
} from './live';

/**
 * URL codec for the lives (`/lives`, `/lives/[slug]`). What is chosen on either page is
 * in the URL, so it can be shared and Back undoes it. A value that names nothing is
 * ignored, never an error.
 */

/** `?kind=solo&talent=watame`, and without a query when nothing is chosen. */
export function livesPath(lang: string, filter?: Partial<LiveFilter>): string {
  return `/${lang}/lives${query({ kind: filter?.kind, talent: filter?.talentId })}`;
}

export function parseLiveFilter(params: RawSearchParams, lives: readonly Live[]): LiveFilter {
  const kind = first(params.kind);
  const talentId = first(params.talent);
  return {
    kind: isLiveKind(kind) ? kind : null,
    talentId: talentId && lives.some((live) => hasTalent(live, talentId)) ? talentId : null,
  };
}

export interface SetlistChoice {
  talentId: string | null;
  showIndex: number | null;
}

/** `?talent=watame&show=2`. The show counts from 1. */
export function livePath(lang: string, slug: string, choice?: Partial<SetlistChoice>): string {
  const show = choice?.showIndex == null ? null : String(choice.showIndex + 1);
  return `/${lang}/lives/${encodeURIComponent(slug)}${query({ talent: choice?.talentId, show })}`;
}

export function parseSetlistChoice(
  params: RawSearchParams,
  live: Live,
  setlist: LiveSetlist | undefined,
): SetlistChoice {
  const talentId = first(params.talent);
  const show = first(params.show);
  const showIndex = show && /^[1-9]\d?$/.test(show) ? Number(show) - 1 : null;
  return {
    talentId: talentId && everyoneIn(live).includes(talentId) ? talentId : null,
    showIndex: showIndex !== null && setlist?.shows[showIndex] ? showIndex : null,
  };
}

function isLiveKind(value: string | undefined): value is LiveKind {
  return LIVE_KINDS.some((kind) => kind === value);
}

function query(params: Record<string, string | null | undefined>): string {
  const search = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) if (value) search.set(name, value);
  const text = search.toString();
  return text && `?${text}`;
}
