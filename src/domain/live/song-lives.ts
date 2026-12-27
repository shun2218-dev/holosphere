import type { Live, LivePerformer, LiveShow, LocalizedText, SetlistRecord } from './live';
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
 * Every live with this song in its setlist, once each, newest first. `isSong` says whether
 * a title is the song; a medley is asked about each song it names.
 */
export function buildSongLives(
  lives: readonly Live[],
  setlists: Readonly<Record<string, SetlistRecord | undefined>>,
  isSong: (title: string) => boolean,
): SongLive[] {
  return lives
    .flatMap((live) => {
      const setlist = setlists[live.slug];
      if (!setlist || setlist.status === 'none') return [];
      const sung = setlist.shows
        .flatMap((show) => timesSung(live, show, isSong))
        .toSorted((a, b) => a.at.days.startDate.localeCompare(b.at.days.startDate));
      return sung.length > 0 ? [toSongLive(live, sung)] : [];
    })
    .toSorted(
      (a, b) =>
        b.days[0].startDate.localeCompare(a.days[0].startDate) ||
        a.live.slug.localeCompare(b.live.slug),
    );
}

function timesSung(live: Live, show: LiveShow, isSong: (title: string) => boolean): Sung[] {
  const at = showPlace(live, show);
  return [...show.songs, ...(show.encore ?? [])].flatMap(({ title, performers }) => {
    const medley = medleyOf(title);
    if (!(medley ? medley.songs.some(isSong) : isSong(title))) return [];
    const singers =
      performers === 'all'
        ? castOf(live, show)
        : // At a solo live, a song without names was the artist's alone.
          (performers ?? (live.kind === 'solo' ? live.performers : null));
    return [{ show, at, isMedley: medley !== null, singers }];
  });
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
    singers: known.length > 0 ? singersOf(live, sung, known) : null,
    unknownIn:
      known.length > 0 ? uniqueText(unknown.map(({ show, at }) => at.city ?? show.name)) : [],
  };
}

function singersOf(live: Live, sung: readonly Sung[], known: readonly Sung[]): SongSingers {
  const people = unique(
    known.flatMap(({ singers }) => singers ?? []),
    keyOf,
  );
  if (people.length > SINGERS_NAMED) {
    const cast = new Set(sung.flatMap(({ show }) => castOf(live, show)).map(keyOf));
    // Not "everyone" when a guest sang too, or when one show's singers aren't known.
    const isEveryone =
      known.length === sung.length &&
      people.length === cast.size &&
      people.every((performer) => cast.has(keyOf(performer)));
    const everyone = live.guests.length > 0 ? 'everyoneButGuests' : 'everyone';
    return { kind: isEveryone ? everyone : 'many', count: people.length };
  }
  const allCities = uniqueText(sung.map(({ at }) => at.city));
  return {
    kind: 'named',
    people: people.map((performer) => {
      const cities = uniqueText(
        known
          .filter(({ singers }) => singers?.some((one) => keyOf(one) === keyOf(performer)))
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
 * whole live's.
 */
export function showPlace(live: Live, { name }: LiveShow): ShowPlace {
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

const keyOf = (performer: LivePerformer) =>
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
