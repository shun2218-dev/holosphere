import { describe, expect, it } from 'vitest';

import {
  countByKind,
  filterLives,
  groupByYear,
  headCount,
  type Live,
  type LiveSetlist,
  livePhase,
  splitByPhase,
  viewSetlist,
} from './live';

function live(slug: string, startDate: string, over: Partial<Live> = {}): Live {
  return {
    slug,
    title: slug,
    kind: 'solo',
    startDate,
    endDate: startDate,
    venue: null,
    performers: ['watame'],
    guests: [],
    siteUrl: null,
    sources: [],
    reviewedOn: '2026-12-27',
    ...over,
  };
}

const first = live('first', '2021-10-12');
const second = live('second', '2024-01-31', { guests: ['mori-calliope'] });
const fes = live('fes', '2024-03-16', { kind: 'fes', performers: ['watame', 'pekora', 'towa'] });
const lives = [first, second, fes];

describe('filterLives', () => {
  const slugs = (kind: Live['kind'] | null, talentId: string | null) =>
    filterLives(lives, { kind, talentId }).map(({ slug }) => slug);

  it('keeps everything until something is chosen', () => {
    expect(slugs(null, null)).toEqual(['first', 'second', 'fes']);
  });

  it('finds a talent as a performer or a guest, together with the kind', () => {
    expect(slugs(null, 'watame')).toEqual(['first', 'second', 'fes']);
    expect(slugs(null, 'mori-calliope')).toEqual(['second']);
    expect(slugs('fes', 'towa')).toEqual(['fes']);
    expect(slugs('solo', 'towa')).toEqual([]);
  });
});

it('is on from the first day to the last, and past the day after', () => {
  const days = { startDate: '2027-02-13', endDate: '2027-02-14' };
  expect(
    ['2027-02-12', '2027-02-13', '2027-02-14', '2027-02-15'].map((day) => livePhase(days, day)),
  ).toEqual(['before', 'on', 'on', 'past']);
});

it('puts the lives that are not over soonest first, and leaves the input alone', () => {
  const { upcoming, past } = splitByPhase([fes, second, first], '2024-01-31');
  expect(upcoming.map(({ slug }) => slug)).toEqual(['second', 'fes']);
  expect(past).toEqual([first]);
  expect(splitByPhase([], '2024-01-31')).toEqual({ upcoming: [], past: [] });
});

describe('groupByYear', () => {
  it('puts the newest first and leaves the input alone', () => {
    expect(groupByYear(lives).map((y) => [y.year, y.lives.map((l) => l.slug)])).toEqual([
      ['2024', ['fes', 'second']],
      ['2021', ['first']],
    ]);
    expect(lives[0]).toBe(first);
    expect(groupByYear([])).toEqual([]);
  });
});

it('counts each kind, with 0 for one it does not have', () => {
  expect(countByKind(lives)).toEqual({ solo: 2, group: 0, fes: 1, tour: 0 });
});

it('counts the people on stage, or takes the count when the names are not confirmed', () => {
  expect(headCount(second)).toBe(2);
  expect(headCount(live('x', '2020-12-21', { performers: [], performerCount: 28 }))).toBe(28);
});

describe('viewSetlist', () => {
  const none = { talentId: null, showKey: null };
  const day = (ja: string) => ({ ja, en: ja });
  const setlist: LiveSetlist = {
    status: 'full',
    shows: [
      {
        key: 'day1',
        name: day('DAY1'),
        performers: ['watame', 'pekora'],
        songs: [
          { title: 'all of day 1', performers: 'all' },
          { title: 'pekora’s', performers: ['pekora'] },
          { title: 'watame’s', performers: ['watame'] },
        ],
      },
      {
        key: 'day2',
        name: day('DAY2'),
        songs: [{ title: 'unknown' }],
        encore: [{ title: 'everyone', performers: 'all' }],
      },
    ],
    sources: [],
  };
  const titles = (view: ReturnType<typeof viewSetlist>) =>
    view.shows.map((s) => [...s.songs, ...s.encore].map((song) => `${song.number} ${song.title}`));

  it('numbers the songs of each show, and the encore from 1 again', () => {
    const view = viewSetlist(fes, setlist, none);
    expect(titles(view)).toEqual([
      ['1 all of day 1', '2 pekora’s', '3 watame’s'],
      ['1 unknown', '1 everyone'],
    ]);
    expect(view).toMatchObject({ songCount: 5, allCount: 2 });
  });

  it('keeps a talent’s songs with their numbers, and counts the ones everyone sang', () => {
    const view = viewSetlist(fes, setlist, { ...none, talentId: 'watame' });
    expect(titles(view)).toEqual([['1 all of day 1', '3 watame’s'], ['1 everyone']]);
    expect(view).toMatchObject({ songCount: 3, allCount: 2 });
  });

  it('takes "all" as the people in that show, not in the whole event', () => {
    const view = viewSetlist(fes, setlist, { ...none, talentId: 'towa' });
    expect(titles(view)).toEqual([['1 everyone']]);
  });

  it('leaves guests out of "all"', () => {
    const withGuest = { ...fes, guests: ['miko'] };
    expect(viewSetlist(withGuest, setlist, { ...none, talentId: 'miko' }).songCount).toBe(0);
  });

  it('gives no numbers to a partial setlist', () => {
    const view = viewSetlist(fes, { ...setlist, status: 'partial' }, none);
    expect(view.shows.flatMap((s) => [...s.songs, ...s.encore]).map((s) => s.number)).toEqual(
      Array(5).fill(null),
    );
  });

  it('keeps one show, which keeps its place in the setlist', () => {
    const view = viewSetlist(fes, setlist, { ...none, showKey: 'day2' });
    expect(view.shows.map(({ index }) => index)).toEqual([1]);
    expect(view.songCount).toBe(2);
  });

  it('gives a song without names to the artist of a solo live, and to nobody else', () => {
    const solo: LiveSetlist = {
      status: 'full',
      shows: [{ name: null, songs: [{ title: 'x' }] }],
      sources: [],
    };
    const count = (l: Live, talentId: string) =>
      viewSetlist(l, solo, { talentId, showKey: null }).songCount;
    expect(count(second, 'watame')).toBe(1);
    expect(count(second, 'mori-calliope')).toBe(0);
    expect(count(fes, 'watame')).toBe(0);
  });
});
