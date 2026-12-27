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

export const LIVE_VIEWS = ['list', 'calendar'] as const;
export type LiveView = (typeof LIVE_VIEWS)[number];

/** Everything that is chosen on the list page. */
export interface LiveListChoice extends LiveFilter {
  view: LiveView;
  /** The calendar's year, when one was asked for. The list has all of them. */
  year: number | null;
}

/** `?kind=solo&talent=watame&view=calendar&year=2026`, and without a query when nothing is chosen. */
export function livesPath(lang: string, choice?: Partial<LiveListChoice>): string {
  const isCalendar = choice?.view === 'calendar';
  return `/${lang}/lives${query({
    kind: choice?.kind,
    talent: choice?.talentId,
    view: isCalendar ? 'calendar' : null,
    year: isCalendar && choice.year != null ? String(choice.year) : null,
  })}`;
}

export function parseLiveChoice(params: RawSearchParams, lives: readonly Live[]): LiveListChoice {
  const kind = first(params.kind);
  const talentId = first(params.talent);
  const view = first(params.view) === 'calendar' ? 'calendar' : 'list';
  const year = first(params.year);
  return {
    kind: isLiveKind(kind) ? kind : null,
    talentId: talentId && lives.some((live) => hasTalent(live, talentId)) ? talentId : null,
    view,
    year: view === 'calendar' && year && /^[1-9]\d{3}$/.test(year) ? Number(year) : null,
  };
}

export interface SetlistChoice {
  talentId: string | null;
  /** The `key` of a show. */
  showKey: string | null;
}

/** `?talent=watame&show=day2`. */
export function livePath(lang: string, slug: string, choice?: Partial<SetlistChoice>): string {
  return `/${lang}/lives/${encodeURIComponent(slug)}${query({ talent: choice?.talentId, show: choice?.showKey })}`;
}

/**
 * `releasedNumbers`: the keys that older links name by number, from 1
 * (`RELEASED_SHOW_NUMBERS`). They don't move when a show is added (#596).
 */
export function parseSetlistChoice(
  params: RawSearchParams,
  live: Live,
  setlist: LiveSetlist | undefined,
  releasedNumbers: readonly string[] = [],
): SetlistChoice {
  const talentId = first(params.talent);
  const show = first(params.show);
  const showKey = show && /^[1-9]\d?$/.test(show) ? releasedNumbers[Number(show) - 1] : show;
  return {
    talentId: talentId && everyoneIn(live).includes(talentId) ? talentId : null,
    showKey: showKey && setlist?.shows.some(({ key }) => key === showKey) ? showKey : null,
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
