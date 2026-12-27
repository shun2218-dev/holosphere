import { describe, expect, it } from 'vitest';

import { everyoneIn, type LivePerformer } from '@/domain/live/live';
import { checkProblems } from '@/domain/live/setlist-check';
import { japanToday } from '@/domain/talent/next-celebration';

import { TALENTS } from './hololive';
import { LIVE_SETLISTS } from './live-setlists';
import { RELEASED_SHOW_NUMBERS } from './live-show-numbers';
import { LIVES } from './lives';

const roster = new Set(TALENTS.map(({ id }) => id));
const rosterNames = new Set(TALENTS.map(({ nameJp }) => nameJp));
const debuts = new Map(TALENTS.map(({ id, debutDate }) => [id, debutDate]));
const isDate = (day: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(day) &&
  new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10) === day;

/** What is wrong with a list of people: not in the roster, or listed twice. */
function problems(people: readonly LivePerformer[]): string[] {
  const keys = people.map((person) => (typeof person === 'string' ? person : person.name.ja));
  return [
    ...people.filter((person) => typeof person === 'string' && !roster.has(person)).map(String),
    // Someone in the roster is an id, or their name wouldn't be a link.
    ...people.flatMap((p) =>
      typeof p !== 'string' && rosterNames.has(p.name.ja) ? p.name.ja : [],
    ),
    ...keys.filter((key, index) => keys.indexOf(key) !== index),
  ];
}

describe('LIVES', () => {
  it('has a unique slug for each, that needs no escaping in a URL', () => {
    const slugs = LIVES.map(({ slug }) => slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    expect(slugs.filter((slug) => !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug))).toEqual([]);
  });

  it('is newest first', () => {
    const days = LIVES.map(({ startDate }) => startDate);
    expect(days).toEqual(days.toSorted().toReversed());
  });

  it.each(LIVES.map((live) => [live.slug, live] as const))('%s is complete', (_, live) => {
    expect(live.title.trim()).not.toBe('');
    expect([live.startDate, live.endDate, live.reviewedOn].filter((day) => !isDate(day))).toEqual(
      [],
    );
    expect(live.startDate <= live.endDate).toBe(true);
    // Nobody can know the songs before the last day. On that evening they can be added.
    if (live.endDate > live.reviewedOn) expect(LIVE_SETLISTS[live.slug]).toBeUndefined();

    expect(problems(everyoneIn(live))).toEqual([]);
    // Nobody is on stage before their debut.
    const early = everyoneIn(live).filter(
      (p) => typeof p === 'string' && (debuts.get(p) ?? '') > live.endDate,
    );
    expect(early).toEqual([]);
    // Either the names or, when they aren't confirmed, how many there were.
    expect(live.performers.length > 0).toBe(live.performerCount === undefined);
    if (live.kind === 'solo') expect(live.performers).toHaveLength(1);

    if (live.kind === 'tour') expect(live.stops?.length).toBeGreaterThan(1);
    if (live.stops) {
      const { stops } = live;
      const days = stops.flatMap(({ startDate, endDate }) => [startDate, endDate]);
      expect(days.filter((day) => !isDate(day))).toEqual([]);
      expect(days).toEqual(days.toSorted());
      expect([days[0], days.at(-1)]).toEqual([live.startDate, live.endDate]);
      // Whoever joined in a city is one of the tour's guests, and each guest joined somewhere.
      const joined = stops.flatMap(({ guests = [] }) => guests);
      expect(new Set(joined)).toEqual(new Set(live.guests));
    }

    expect(live.sources.length).toBeGreaterThan(0);
    const urls = [...live.sources.map(({ url }) => url), ...(live.siteUrl ? [live.siteUrl] : [])];
    expect(urls.filter((url) => new URL(url).protocol !== 'https:')).toEqual([]);
  });
});

describe('LIVE_SETLISTS', () => {
  it('is only for lives in the list', () => {
    const slugs = new Set(LIVES.map(({ slug }) => slug));
    expect(Object.keys(LIVE_SETLISTS).filter((slug) => !slugs.has(slug))).toEqual([]);
  });

  it('still has every show that an old link names by its number (#596)', () => {
    for (const [slug, keys = []] of Object.entries(RELEASED_SHOW_NUMBERS)) {
      const setlist = LIVE_SETLISTS[slug];
      const now = setlist && setlist.status !== 'none' ? setlist.shows.map(({ key }) => key) : [];
      expect([slug, now]).toEqual([slug, expect.arrayContaining([...keys])]);
    }
  });

  // A copy on purpose: if this fails, put the table back. Never change this to match it.
  it('still gives every old number to the show it had in v1.33.0 (#596)', () => {
    expect(RELEASED_SHOW_NUMBERS).toEqual({
      'everyday-of-light': ['matinee', 'evening'],
      'once-upon-a-stellar': ['yokohama-september-9', 'fukuoka-november-12'],
      'drawn-to-dawn': ['day1', 'day2'],
      '7th-fes': ['stage1', 'stage2', 'stage3', 'stage4'],
      'operation-heartful-cuties': ['day1', 'day2'],
      '6th-fes': ['stage1', 'stage2', 'creators-stage', 'stage3'],
      'all-for-one': ['day1', 'day2'],
      'world-tour-25': ['sydney', 'hong-kong', 'vancouver', 'seoul', 'kuala-lumpur', 'taipei'],
      'ahoy-youre-all-pirates': ['day1', 'day2'],
      'spectra-of-nova': ['saitama', 'osaka', 'fukuoka'],
      'breaking-dimensions': ['day1', 'day2'],
      'world-tour-24': ['jakarta', 'singapore', 'atlanta', 'kuala-lumpur', 'taipei'],
      'kowairo-entropy': ['yokohama-matinee', 'yokohama-evening'],
      '5th-fes': ['hololive-stage1', 'hololive-stage2', 'honeyworks-stage', 'hololive-stage3'],
      'first-gravity': ['matinee', 'evening'],
      serendipity: ['day1', 'day2'],
      'role-play': ['matinee', 'evening'],
      '2nd-fes': ['stage1', 'stage2'],
      '4th-fes': ['hololive-stage-day1', 'holo27-stage', 'hololive-stage-day2'],
      'sora-5th-anniversary-live': ['matinee', 'evening'],
      '3rd-fes': ['day1', 'day2'],
    });
  });

  it.each(
    Object.entries(LIVE_SETLISTS),
  )('%s names songs and people that fit the live', (slug, setlist) => {
    const live = LIVES.find((l) => l.slug === slug);
    if (!live || !setlist) throw new Error(`${slug} isn't in LIVES`);
    if (setlist.status === 'none') {
      expect(checkProblems(live, setlist, japanToday(new Date()))).toEqual([]);
      return;
    }
    const cast = everyoneIn(live);

    expect(setlist.sources.length).toBeGreaterThan(0);
    expect(setlist.shows.length).toBeGreaterThan(0);
    // With more than one show, each needs a name for its heading and its tab.
    if (setlist.shows.length > 1) {
      const names = setlist.shows.map(({ name }) => name?.ja);
      expect(names).not.toContain(undefined);
      expect(new Set(names).size).toBe(names.length);
      // And a key for its link, which can't be read as a number from an old one (#596).
      const keys = setlist.shows.map(({ key }) => key);
      for (const key of keys) expect(key).toMatch(/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/);
      expect(new Set(keys).size).toBe(keys.length);
    }
    // When every show says who was in it, together they are the whole cast.
    if (setlist.shows.every(({ performers }) => performers)) {
      const keyOf = (p: LivePerformer) => (typeof p === 'string' ? p : p.name.ja);
      const inShows = setlist.shows.flatMap(({ performers = [] }) => performers.map(keyOf));
      expect(new Set(inShows)).toEqual(new Set(live.performers.map(keyOf)));
    }
    for (const show of setlist.shows) {
      expect(show.songs.length).toBeGreaterThan(0);
      expect(problems(show.performers ?? [])).toEqual([]);
      expect(
        (show.performers ?? []).filter((p) => typeof p === 'string' && !cast.includes(p)),
      ).toEqual([]);
      for (const song of [...show.songs, ...(show.encore ?? [])]) {
        expect(song.title).toBe(song.title.trim());
        expect(song.title).not.toBe('');
        if (!Array.isArray(song.performers)) continue;
        expect(song.performers.length).toBeGreaterThan(0);
        expect(problems(song.performers)).toEqual([]);
        // A talent who sang was in that show, or a guest named for this song. A band member may go by another name.
        const absent = song.performers.filter(
          (p) =>
            typeof p === 'string' && ![...(show.performers ?? cast), ...live.guests].includes(p),
        );
        expect([song.title, absent]).toEqual([song.title, []]);
      }
    }
  });
});
