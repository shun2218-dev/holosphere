import { describe, expect, it } from 'vitest';

import { LIVE_SETLISTS } from '@/data/live-setlists';
import { LIVES } from '@/data/lives';
import { canonicalTagForSongKey } from '@/ingestion/tags';

import type { Live, LiveSetlist, LiveShow, LiveSong, LiveStop, SetlistRecord } from './live';
import { songKeyOfTitle } from './setlist-title';
import { indexSongLives, showPlace } from './song-lives';

const text = (value: string) => ({ ja: value, en: value });
function live(slug: string, startDate: string, over: Partial<Live> = {}): Live {
  return {
    slug,
    title: slug,
    kind: 'group',
    startDate,
    endDate: startDate,
    venue: null,
    performers: ['sora', 'azki'],
    guests: [],
    siteUrl: null,
    sources: [],
    reviewedOn: '2026-12-28',
    ...over,
  };
}
const stop = (city: string, day: string, endDate = day): LiveStop => ({
  startDate: day,
  endDate,
  city: text(city),
  venue: text(''),
});
const show = (name: string | null, ...songs: LiveSong[]): LiveShow => ({
  name: name === null ? null : text(name),
  songs,
});
const full = (...shows: LiveShow[]): LiveSetlist => ({ status: 'full', shows, sources: [] });

/** The lives of "A" in the index. */
const livesOfA = (lives: readonly Live[], setlists: Record<string, SetlistRecord>) =>
  indexSongLives(lives, setlists, (title) => title).get('A') ?? [];

/** The lives of "A", which is what every setlist here is about. */
const livesOf = (one: Live, ...shows: LiveShow[]) =>
  livesOfA([one], { [one.slug]: full(...shows) });
const people = (count: number) => Array.from({ length: count }, (_, index) => `t${index}`);
const named = (...ids: string[]) => ({
  kind: 'named',
  people: ids.map((performer) => ({ performer, cities: [] })),
});

describe('indexSongLives', () => {
  it('has each live once, newest first, and none without the song or a setlist', () => {
    const lives = ['2024-01-01', '2026-01-01', '2025-01-01', '2023-01-01', '2022-01-01'].map(
      (day) => live(`live-${day.slice(0, 4)}`, day),
    );
    const found = livesOfA(lives, {
      'live-2024': full(show(null, { title: 'A' }, { title: 'A' })),
      'live-2025': {
        ...full(show(null)),
        status: 'partial',
        shows: [show(null, { title: 'A' })],
      },
      'live-2026': { ...full(show(null)), shows: [{ ...show(null), encore: [{ title: 'A' }] }] },
      'live-2023': full(show(null, { title: 'B' })),
      'live-2022': {
        status: 'none',
        checkedOn: '2022-03-01',
        sources: [{ kind: 'press', url: 'https://example.com/live' }],
      },
    });
    expect(found.map((one) => one.live.slug)).toEqual(['live-2026', 'live-2025', 'live-2024']);
  });

  it('takes a solo live’s song without names as the artist’s, and any other as unknown', () => {
    const solo = live('solo', '2025-01-01', { kind: 'solo', performers: ['sora'] });
    expect(livesOf(solo, show(null, { title: 'A' }))[0].singers).toEqual(named('sora'));
    // Only a guest sang it.
    expect(livesOf(solo, show(null, { title: 'A', performers: ['azki'] }))[0].singers).toEqual(
      named('azki'),
    );
    const group = live('group', '2025-01-01');
    expect(livesOf(group, show(null, { title: 'A' }))[0]).toMatchObject({
      singers: null,
      unknownIn: [],
    });
  });

  it('says it was a medley only when it never was a song of its own there', () => {
    const medley = { title: 'メドレー（B、A）' };
    const one = live('one', '2025-01-01');
    expect(livesOf(one, show(null, medley))[0].isMedley).toBe(true);
    expect(livesOf(one, show(null, medley, { title: 'A' }))[0].isMedley).toBe(false);
    expect(livesOf(one, show(null, { title: 'メドレー（B、C）' }))).toEqual([]);
  });

  it('says when more than one person shared the medley', () => {
    const one = live('one', '2025-01-01');
    const medley = (performers: LiveSong['performers']) => ({
      title: 'メドレー（B、A）',
      performers,
    });
    const isShared = (...songs: LiveSong[]) => livesOf(one, show(null, ...songs))[0].isSharedMedley;
    expect(isShared(medley(['sora', 'azki']))).toBe(true);
    expect(isShared(medley('all'))).toBe(true);
    expect(isShared(medley(['sora']))).toBe(false);
    expect(isShared(medley(undefined))).toBe(false);
    expect(isShared({ title: 'A', performers: ['sora', 'azki'] })).toBe(false);
  });

  it('has no live yet that mixes a shared medley with singing the song by itself', () => {
    // 「メドレーを歌った人：」 would be wrong for whoever sang the song by itself.
    // By the pages' own keys, so two spellings of a title are one song.
    const keyOf = (title: string) => songKeyOfTitle(title, new Set(), canonicalTagForSongKey);
    const index = indexSongLives(LIVES, LIVE_SETLISTS, keyOf);
    const mixed = [...index].flatMap(([title, found]) =>
      found
        .filter(({ isSharedMedley, isMedley }) => isSharedMedley && !isMedley)
        .map((one) => `${one.live.slug} ${title}`),
    );
    expect(mixed).toEqual([]);
  });

  it('puts the city beside whoever sang it only there', () => {
    const tour = live('tour', '2025-01-01', {
      endDate: '2025-03-01',
      performers: ['sora'],
      guests: ['azki'],
      stops: [stop('大阪', '2025-01-01'), stop('福岡', '2025-02-01'), stop('東京', '2025-03-01')],
    });
    const [found] = livesOf(
      tour,
      show('大阪', { title: 'A', performers: ['sora', { name: text('ツミキ') }] }),
      show('福岡', { title: 'A', performers: ['sora'] }),
      show('東京', { title: 'B' }),
    );
    expect(found.singers).toEqual({
      kind: 'named',
      people: [
        { performer: 'sora', cities: [] },
        { performer: { name: text('ツミキ') }, cities: [text('大阪')] },
      ],
    });
    expect(found.places).toEqual([text('大阪'), text('福岡')]);
    expect(found.days.map(({ startDate }) => startDate)).toEqual(['2025-01-01', '2025-02-01']);
  });

  it('says which shows’ singers are unknown when it knows the others’', () => {
    const [found] = livesOf(
      live('two', '2025-01-01'),
      show('昼公演', { title: 'A' }),
      show('夜公演', { title: 'A', performers: 'all' }),
    );
    expect(found).toMatchObject({ singers: named('sora', 'azki'), unknownIn: [text('昼公演')] });
  });

  it('counts more than ten singers, as everyone only when they are', () => {
    const fes = live('fes', '2025-01-01', { performers: people(24) });
    const stage = (name: string, from: number, performers: LiveSong['performers']) => ({
      ...show(name, { title: 'A', performers }),
      performers: people(24).slice(from, from + 12),
    });
    expect(livesOf(fes, stage('S1', 0, 'all'))[0].singers).toEqual({ kind: 'everyone', count: 12 });
    expect(livesOf(fes, stage('S1', 0, 'all'), stage('S2', 12, 'all'))[0].singers).toEqual({
      kind: 'everyone',
      count: 24,
    });
    // Every name written out is everyone too; all but one isn't.
    expect(livesOf(fes, stage('S1', 0, people(12)))[0].singers).toMatchObject({ kind: 'everyone' });
    expect(livesOf(fes, stage('S1', 0, people(11)))[0].singers).toEqual({
      kind: 'many',
      count: 11,
    });
    // A show whose singers nobody knows may have had others.
    expect(livesOf(fes, stage('S1', 0, 'all'), stage('S2', 12, undefined))[0].singers).toEqual({
      kind: 'many',
      count: 12,
    });
    expect(livesOf({ ...fes, guests: ['guest'] }, stage('S1', 0, 'all'))[0].singers).toMatchObject({
      kind: 'everyoneButGuests',
    });
    expect(
      livesOf(
        live('ten', '2025-01-01', { performers: people(10) }),
        show(null, { title: 'A', performers: 'all' }),
      )[0].singers,
    ).toEqual(named(...people(10)));
  });
});

describe('showPlace', () => {
  it('reads the day from the name of a show', () => {
    const two = live('two', '2025-08-31', { endDate: '2025-09-01' });
    expect(showPlace(two, show('DAY2'))).toMatchObject({
      days: { startDate: '2025-09-01', endDate: '2025-09-01' },
      place: null,
    });
    expect(showPlace(two, show('stage DAY1'))).toMatchObject({
      days: { startDate: '2025-08-31', endDate: '2025-08-31' },
      place: text('stage DAY1'),
    });
    // A stage says no day, and there is no third one.
    for (const name of ['STAGE2', 'DAY3']) {
      expect(showPlace(two, show(name))).toMatchObject({
        days: { startDate: '2025-08-31', endDate: '2025-09-01' },
        place: text(name),
      });
    }
  });

  it('has the day a stage has of its own', () => {
    const fes = live('fes', '2020-12-21', { endDate: '2020-12-22' });
    expect(showPlace(fes, { ...show('STAGE2'), date: '2020-12-22' })).toEqual({
      days: { startDate: '2020-12-22', endDate: '2020-12-22' },
      place: text('STAGE2'),
      city: null,
    });
    const outside = LIVES.flatMap((one) => {
      const setlist = LIVE_SETLISTS[one.slug];
      if (!setlist || setlist.status === 'none') return [];
      return setlist.shows.filter(
        ({ date }) => date !== undefined && (date < one.startDate || date > one.endDate),
      );
    });
    expect(outside).toEqual([]);
  });

  it('reads the city, and the day when the stop had more', () => {
    const tour = live('tour', '2026-09-08', {
      endDate: '2026-10-01',
      stops: [stop('横浜', '2026-09-08', '2026-09-09'), stop('大阪', '2026-10-01')],
    });
    expect(showPlace(tour, show('横浜（9月9日）'))).toEqual({
      days: { startDate: '2026-09-09', endDate: '2026-09-09' },
      place: text('横浜'),
      city: text('横浜'),
    });
    expect(showPlace(tour, show('横浜 夜公演')).days).toEqual({
      startDate: '2026-09-08',
      endDate: '2026-09-09',
    });
  });

  it('finds the city of every show of a live with stops, and the day of every "DAY"', () => {
    const lost = LIVES.flatMap((one) => {
      const setlist = LIVE_SETLISTS[one.slug];
      if (!setlist || setlist.status === 'none') return [];
      return setlist.shows
        .filter(({ name }) => name && (one.stops || /DAY|（\d+月/.test(name.ja)))
        .filter((each) => {
          const { city, days } = showPlace(one, each);
          return one.stops ? !city : days.startDate !== days.endDate;
        })
        .map(({ name }) => `${one.slug} ${name?.ja}`);
    });
    expect(lost).toEqual([]);
  });
});
