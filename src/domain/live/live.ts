/** A live event, past or announced: a solo live, a group's live, a fes. or a tour. */
export type LiveKind = 'solo' | 'group' | 'fes' | 'tour';

/** In the order of the filter on `/lives`. */
export const LIVE_KINDS: readonly LiveKind[] = ['solo', 'group', 'fes', 'tour'];

export interface LocalizedText {
  ja: string;
  en: string;
}

/**
 * Someone on stage. A talent in the roster is their id. Anyone else (a guest from
 * outside, or someone the roster leaves out) is a name, which is never a link.
 */
export type LivePerformer = string | { name: LocalizedText };

export interface LiveSource {
  /** `cast` is the official list of who is in it, `post` the artist's own post on X. */
  kind: 'official' | 'cast' | 'post' | 'press';
  url: string;
}

/** One city of a tour, or of a live held in more than one. */
export interface LiveStop {
  /** The first and last day there, in its own time zone. */
  startDate: string;
  endDate: string;
  /** How many shows there, when it isn't one a day. */
  shows?: number;
  city: LocalizedText;
  venue: LocalizedText;
  /** The convention it was part of. */
  event?: string;
  /** Who joined only in this city: they are in the live's `guests` too. */
  guests?: readonly LivePerformer[];
}

export interface Live {
  /** The path segment: `/lives/{slug}`. Never change one that has been released. */
  slug: string;
  /** As the organiser writes it, in both languages. */
  title: string;
  kind: LiveKind;
  /** The first and last day at the venue, in the venue's own time zone. */
  startDate: string;
  endDate: string;
  /** Null when it hasn't been confirmed. */
  venue: LocalizedText | null;
  /**
   * Whose live it is. Empty when the names haven't been confirmed; then
   * `performerCount` says how many there were.
   */
  performers: readonly LivePerformer[];
  performerCount?: number;
  /** Only the guests a source names: an empty list doesn't mean there were none. */
  guests: readonly LivePerformer[];
  /** Every city, when there was more than one, in the order of their dates (#510). */
  stops?: readonly LiveStop[];
  /** How many shows a fes. had, when it's known. */
  stageCount?: number;
  /** The event's own website. */
  siteUrl: string | null;
  sources: readonly LiveSource[];
  /** The day someone last checked this entry against its sources. */
  reviewedOn: string;
}

export interface LiveSong {
  title: string;
  /**
   * Who sang it. `all` is everyone in that show: its own `performers`, or everyone
   * whose live it is. Guests aren't part of it, so name them when they joined. Left out at a solo live when it was
   * only the artist, and at any other live when no source says who it was.
   */
  performers?: 'all' | readonly LivePerformer[];
}

/** One show of an event: a day, or a stage of a fes. */
export interface LiveShow {
  /**
   * Its name in the URL (`?show=`), when the event had more than one: small letters,
   * digits and hyphens, starting with a letter. Never change one that has been released.
   */
  key?: string;
  /** Null when the event had only one. */
  name: LocalizedText | null;
  /** The day in Japan it was, when a source says so and its name doesn't (a stage of a fes). */
  date?: string;
  /** Who was in this show, when it differs from the whole event. */
  performers?: readonly LivePerformer[];
  songs: readonly LiveSong[];
  encore?: readonly LiveSong[];
}

export interface LiveSetlist {
  /**
   * `full`: every song, in order. `partial`: only the songs a source names, in the
   * order it names them, so they can't be numbered.
   */
  status: 'full' | 'partial';
  shows: readonly LiveShow[];
  sources: readonly LiveSource[];
}

/**
 * Someone looked for a setlist and found none (#533). It takes the setlist's place, so a
 * live can't have both. A live with neither hasn't been checked, however long ago it was.
 */
export interface MissingSetlist {
  status: 'none';
  /** The day in Japan someone looked: at least `CHECK_AFTER_DAYS` after the last day. */
  checkedOn: string;
  /** The pages they looked at. At least one, or nobody could check it again. */
  sources: readonly [LiveSource, ...LiveSource[]];
}

export type SetlistRecord = LiveSetlist | MissingSetlist;

/** `today` is the date in Japan. A live is `on` from its first day to its last. */
export type LivePhase = 'before' | 'on' | 'past';

export function livePhase(live: Pick<Live, 'startDate' | 'endDate'>, today: string): LivePhase {
  if (live.endDate < today) return 'past';
  return live.startDate > today ? 'before' : 'on';
}

/** The lives that aren't over yet, soonest first, and the past ones as they were. */
export function splitByPhase(
  lives: readonly Live[],
  today: string,
): { upcoming: Live[]; past: Live[] } {
  const isPast = (live: Live) => livePhase(live, today) === 'past';
  return {
    upcoming: lives
      .filter((live) => !isPast(live))
      .toSorted((a, b) => a.startDate.localeCompare(b.startDate) || a.slug.localeCompare(b.slug)),
    past: lives.filter(isPast),
  };
}

/** Everyone who was on stage and is named: whose live it is, then the guests. */
export function everyoneIn(live: Live): readonly LivePerformer[] {
  return [...live.performers, ...live.guests];
}

/** How many people were on stage, as far as it's known. */
export function headCount(live: Live): number {
  return live.performerCount ?? everyoneIn(live).length;
}

export function hasTalent(live: Live, talentId: string): boolean {
  return everyoneIn(live).includes(talentId);
}

/**
 * Whether the live's page can narrow its setlist to one talent (`?talent=`). A solo live
 * has nobody to choose, and without a setlist there is nothing to narrow.
 */
export function canChooseTalent(live: Live, record: SetlistRecord | undefined): boolean {
  return live.kind !== 'solo' && record !== undefined && record.status !== 'none';
}

export interface LiveFilter {
  kind: LiveKind | null;
  talentId: string | null;
}

export function filterLives(lives: readonly Live[], filter: LiveFilter): Live[] {
  return lives.filter(
    (live) =>
      (filter.kind === null || live.kind === filter.kind) &&
      (filter.talentId === null || hasTalent(live, filter.talentId)),
  );
}

export interface LiveYear {
  year: string;
  lives: Live[];
}

/** Newest first, under the year each one started. */
export function groupByYear(lives: readonly Live[]): LiveYear[] {
  const years: LiveYear[] = [];
  const newestFirst = lives.toSorted(
    (a, b) => b.startDate.localeCompare(a.startDate) || a.slug.localeCompare(b.slug),
  );
  for (const live of newestFirst) {
    const year = live.startDate.slice(0, 4);
    const last = years.at(-1);
    if (last?.year === year) last.lives.push(live);
    else years.push({ year, lives: [live] });
  }
  return years;
}

/** How many of these lives there are of each kind. */
export function countByKind(lives: readonly Live[]): Record<LiveKind, number> {
  const counts: Record<LiveKind, number> = { solo: 0, group: 0, fes: 0, tour: 0 };
  for (const live of lives) counts[live.kind] += 1;
  return counts;
}

/** A song with its place in the show, from 1. It keeps that number when filtered. */
export interface NumberedSong extends LiveSong {
  /** Null in a `partial` setlist, where nobody knows it. */
  number: number | null;
}

export interface ShowView {
  /** Its place in the setlist. */
  index: number;
  name: LocalizedText | null;
  songs: NumberedSong[];
  encore: NumberedSong[];
}

export interface SetlistView {
  shows: ShowView[];
  songCount: number;
  /** How many of them everyone sang. */
  allCount: number;
  /** Every song in these shows is listed, and a source says who sang each. */
  isCertain: boolean;
}

/** Whether the live's page has a song to show when narrowed to them (#505). */
export function hasSongsOf(
  live: Live,
  record: SetlistRecord | undefined,
  talentId: string,
): boolean {
  if (!canChooseTalent(live, record) || !record || record.status === 'none') return false;
  return viewSetlist(live, record, { talentId, showKey: null }).songCount > 0;
}

/** Whether a source says they sang it. A song nobody is named for is nobody's. */
function sang(live: Live, show: LiveShow, song: LiveSong, talentId: string): boolean {
  if (song.performers === undefined) {
    return live.kind === 'solo' && live.performers.includes(talentId);
  }
  if (song.performers === 'all') {
    return (show.performers ?? live.performers).includes(talentId);
  }
  return song.performers.includes(talentId);
}

/**
 * The setlist, or only the songs one talent sang, in every show or only one. Shows
 * with nothing left are dropped.
 */
export function viewSetlist(
  live: Live,
  setlist: LiveSetlist,
  { talentId, showKey }: { talentId: string | null; showKey: string | null },
): SetlistView {
  const isChosen = ({ key }: LiveShow) => showKey === null || key === showKey;
  const shows = setlist.shows
    .map((show, index) => {
      const numbered = (songs: readonly LiveSong[]): NumberedSong[] =>
        songs
          .map((song, at) => ({ ...song, number: setlist.status === 'full' ? at + 1 : null }))
          .filter((song) => talentId === null || sang(live, show, song, talentId));
      return {
        index,
        name: show.name,
        songs: numbered(show.songs),
        encore: numbered(show.encore ?? []),
      };
    })
    .filter((show) => isChosen(setlist.shows[show.index]))
    .filter((show) => show.songs.length + show.encore.length > 0);
  const songs = shows.flatMap((show) => [...show.songs, ...show.encore]);
  const all = setlist.shows
    .filter(isChosen)
    .flatMap((show) => [...show.songs, ...(show.encore ?? [])]);
  return {
    shows,
    songCount: songs.length,
    allCount: songs.filter((song) => song.performers === 'all').length,
    isCertain: setlist.status === 'full' && all.every((song) => song.performers !== undefined),
  };
}
