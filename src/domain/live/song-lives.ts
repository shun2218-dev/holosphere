import type {
  Live,
  LivePerformer,
  LiveSetlist,
  LiveShow,
  LocalizedText,
  SetlistRecord,
} from './live';
import type { LiveDays } from './live-calendar';
import { medleyOf } from './setlist-title';

/** Up to this many singers are named. More are counted: the live's page has the names. */
export const SINGERS_NAMED = 10;

export type SongSingers =
  | { kind: 'named'; people: SongSinger[] }
  /** Everyone in those shows. At a live with guests, everyone but them. */
  | { kind: 'everyone' | 'everyoneButGuests' | 'many'; count: number };

export interface SongSinger {
  performer: LivePerformer;
  /** The cities they sang it in, when it wasn't every city it was sung in. */
  cities: LocalizedText[];
}

/** One live where a song was sung, as the song's page lists it (#505). */
export interface SongLive {
  live: Live;
  /** The days it was sung, in order, as closely as the setlist says. */
  days: LiveDays[];
  /** The cities or stages. Empty when there was only one, or the days say it. */
  places: LocalizedText[];
  /** It was only ever part of a medley there. */
  isMedley: boolean;
  /**
   * The singers shared a medley, and no source says who sang which of its songs: they are
   * the medley's singers, not each this song's.
   */
  isSharedMedley: boolean;
  /** Null when no source says who sang it. */
  singers: SongSingers | null;
  /** The shows no source names the singers of, when it does for others. */
  unknownIn: LocalizedText[];
}

/** One time the song was sung. */
interface Sung {
  show: LiveShow;
  at: ShowPlace;
  isMedley: boolean;
  /** Null when nobody knows. */
  singers: readonly LivePerformer[] | null;
}

/**
 * Every live each song was sung at, once each, newest first, by the song's key. `keyOf`
 * says which song a title is, or null; a medley counts for each song it names.
 */
export function indexSongLives(
  lives: readonly Live[],
  setlists: Readonly<Record<string, SetlistRecord | undefined>>,
  keyOf: (title: string) => string | null,
): ReadonlyMap<string, SongLive[]> {
  const index = new Map<string, SongLive[]>();
  for (const live of lives) {
    const setlist = setlists[live.slug];
    if (!setlist || setlist.status === 'none') continue;
    for (const [key, sung] of sungByKey(live, setlist, keyOf)) {
      const songLives = index.get(key) ?? [];
      songLives.push(
        toSongLive(
          live,
          sung.toSorted((a, b) => a.at.days.startDate.localeCompare(b.at.days.startDate)),
        ),
      );
      index.set(key, songLives);
    }
  }
  for (const songLives of index.values()) {
    songLives.sort(
      (a, b) =>
        b.days[0].startDate.localeCompare(a.days[0].startDate) ||
        a.live.slug.localeCompare(b.live.slug),
    );
  }
  return index;
}

function sungByKey(
  live: Live,
  setlist: LiveSetlist,
  keyOf: (title: string) => string | null,
): Map<string, Sung[]> {
  const byKey = new Map<string, Sung[]>();
  for (const show of setlist.shows) {
    const at = showPlace(live, show);
    for (const { title, performers } of [...show.songs, ...(show.encore ?? [])]) {
      const medley = medleyOf(title);
      const singers =
        performers === 'all'
          ? castOf(live, show)
          : // At a solo live, a song without names was the artist's alone.
            (performers ?? (live.kind === 'solo' ? live.performers : null));
      for (const key of new Set((medley?.songs ?? [title]).map(keyOf))) {
        if (key === null) continue;
        const sung = byKey.get(key) ?? [];
        sung.push({ show, at, isMedley: medley !== null, singers });
        byKey.set(key, sung);
      }
    }
  }
  return byKey;
}

const castOf = (live: Live, show: LiveShow) => show.performers ?? live.performers;

function toSongLive(live: Live, sung: readonly Sung[]): SongLive {
  const known = sung.filter(({ singers }) => singers !== null);
  const knownShows = new Set(known.map(({ show }) => show));
  const unknown = sung.filter(({ show }) => !knownShows.has(show));
  return {
    live,
    days: unique(
      sung.map(({ at }) => at.days),
      ({ startDate, endDate }) => `${startDate}/${endDate}`,
    ),
    places: uniqueText(sung.map(({ at }) => at.place)),
    isMedley: sung.every(({ isMedley }) => isMedley),
    isSharedMedley: sung.some(({ isMedley, singers }) => isMedley && (singers?.length ?? 0) > 1),
    singers: known.length > 0 ? singersOf(live, sung, known) : null,
    unknownIn:
      known.length > 0 ? uniqueText(unknown.map(({ show, at }) => at.city ?? show.name)) : [],
  };
}

function singersOf(live: Live, sung: readonly Sung[], known: readonly Sung[]): SongSingers {
  const people = unique(
    known.flatMap(({ singers }) => singers ?? []),
    idOf,
  );
  if (people.length > SINGERS_NAMED) {
    const cast = new Set(sung.flatMap(({ show }) => castOf(live, show)).map(idOf));
    // Not "everyone" when a guest sang too, or when one show's singers aren't known.
    const isEveryone =
      known.length === sung.length &&
      people.length === cast.size &&
      people.every((performer) => cast.has(idOf(performer)));
    const everyone = live.guests.length > 0 ? 'everyoneButGuests' : 'everyone';
    return { kind: isEveryone ? everyone : 'many', count: people.length };
  }
  const allCities = uniqueText(sung.map(({ at }) => at.city));
  return {
    kind: 'named',
    people: people.map((performer) => {
      const cities = uniqueText(
        known
          .filter(({ singers }) => singers?.some((one) => idOf(one) === idOf(performer)))
          .map(({ at }) => at.city),
      );
      return { performer, cities: cities.length < allCities.length ? cities : [] };
    }),
  };
}

interface ShowPlace {
  days: LiveDays;
  /** What to call it beside the days. */
  place: LocalizedText | null;
  /** Its stop's city, at a live with more than one. */
  city: LocalizedText | null;
}

/**
 * When and where a show was, from its name: 「横浜（9月9日）」 is one day of that stop,
 * and "DAY2" the live's second day. Any other name (a stage) says no day, so it has the
 * whole live's unless the show has its own `date`.
 */
export function showPlace(live: Live, { name, date }: LiveShow): ShowPlace {
  const whole = { startDate: live.startDate, endDate: live.endDate };
  if (!name) return { days: whole, place: null, city: null };

  const stop = live.stops?.find(({ city }) => name.ja.startsWith(city.ja));
  if (stop) {
    const [, month, day] = /（(\d+)月(\d+)日）/.exec(name.ja) ?? [];
    const named = month
      ? daysFrom(stop).find((date) =>
          date.endsWith(`-${month.padStart(2, '0')}-${day.padStart(2, '0')}`),
        )
      : undefined;
    return {
      days: named ? oneDay(named) : { startDate: stop.startDate, endDate: stop.endDate },
      place: stop.city,
      city: stop.city,
    };
  }

  if (date) return { days: oneDay(date), place: name, city: null };

  const number = /\bDAY ?(\d+)$/.exec(name.en)?.[1];
  const day = number ? daysFrom(live)[Number(number) - 1] : undefined;
  if (!day) return { days: whole, place: name, city: null };
  // The day is the date already. 「hololive stage DAY1」 also names a stage.
  return { days: oneDay(day), place: /^DAY ?\d+$/.test(name.en) ? null : name, city: null };
}

const oneDay = (day: string): LiveDays => ({ startDate: day, endDate: day });

/** Every day from the first to the last. In UTC, so no time zone can move them. */
function daysFrom({ startDate, endDate }: LiveDays): string[] {
  const days: string[] = [];
  for (let day = new Date(startDate); ; day.setUTCDate(day.getUTCDate() + 1)) {
    const date = day.toISOString().slice(0, 10);
    if (date > endDate) return days;
    days.push(date);
  }
}

const idOf = (performer: LivePerformer) =>
  typeof performer === 'string' ? performer : performer.name.ja;

/** Each once, in the order they first come. */
function unique<T>(items: readonly T[], key: (item: T) => string): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const isNew = !seen.has(key(item));
    seen.add(key(item));
    return isNew;
  });
}

const uniqueText = (texts: readonly (LocalizedText | null)[]) =>
  unique(
    texts.filter((text) => text !== null),
    ({ ja }) => ja,
  );
