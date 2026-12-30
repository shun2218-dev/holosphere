import { describe, expect, it } from 'vitest';

import { LIVES } from '@/data/lives';

import { everyoneIn, filterLives, type Live, type LiveStop } from './live';
import {
  buildBranchLives,
  buildTalentLives,
  isOnToday,
  listLives,
  wholeLive,
} from './talent-lives';

const TODAY = '2026-12-28';

function live(slug: string, startDate: string, over: Partial<Live> = {}): Live {
  return {
    slug,
    title: slug,
    kind: 'group',
    startDate,
    endDate: startDate,
    venue: null,
    performers: ['watame'],
    guests: [],
    siteUrl: null,
    sources: [],
    reviewedOn: TODAY,
    ...over,
  };
}
const stop = (city: string, day: string, guests: string[] = []): LiveStop => ({
  startDate: day,
  endDate: day,
  city: { ja: city, en: city },
  venue: { ja: '', en: '' },
  guests,
});
const tour = live('tour', '2026-10-01', {
  kind: 'tour',
  endDate: '2027-02-01',
  performers: ['nene'],
  guests: ['watame', 'azki', 'miko'],
  stops: [
    stop('東京', '2026-10-01', ['watame', 'azki']),
    stop('大阪', '2026-11-01', ['azki']),
    stop('福岡', '2027-02-01', ['azki', 'miko']),
  ],
});

const slugs = (lives: readonly { live: Live }[]) => lives.map(({ live: { slug } }) => slug);

describe('buildTalentLives', () => {
  it('has what is to come soonest first, and the past newest first', () => {
    const { upcoming, past } = buildTalentLives(
      [
        live('later', '2027-03-12'),
        live('sooner', '2027-01-09'),
        live('old', '2024-01-31'),
        live('new', '2026-07-03'),
        live('someone-else', '2026-08-01', { performers: ['miko'] }),
      ],
      'watame',
      TODAY,
    );
    expect(slugs(upcoming)).toEqual(['sooner', 'later']);
    expect(slugs(past)).toEqual(['new', 'old']);
  });

  it('keeps a live under what is to come until its last day is over', () => {
    const on = live('on', '2026-12-27', { endDate: TODAY });
    expect(slugs(buildTalentLives([on], 'watame', TODAY).upcoming)).toEqual(['on']);
    expect(slugs(buildTalentLives([on], 'watame', '2026-12-29').past)).toEqual(['on']);
  });

  it('gives a guest of some stops their cities and days', () => {
    const { upcoming, past } = buildTalentLives([tour], 'watame', TODAY);
    // The tour isn't over, but their part of it is.
    expect(upcoming).toEqual([]);
    expect(past).toEqual([
      {
        live: tour,
        isGuest: true,
        days: [{ startDate: '2026-10-01', endDate: '2026-10-01' }],
        cities: [{ ja: '東京', en: '東京' }],
      },
    ]);
    expect(buildTalentLives([tour], 'miko', TODAY).upcoming[0].days[0].startDate).toBe(
      '2027-02-01',
    );
  });

  it('gives the whole tour to whoever was at every stop', () => {
    for (const [id, isGuest] of [
      ['nene', false],
      ['azki', true],
    ] as const) {
      expect(buildTalentLives([tour], id, TODAY).upcoming).toEqual([
        {
          live: tour,
          isGuest,
          days: [{ startDate: '2026-10-01', endDate: '2027-02-01' }],
          cities: null,
        },
      ]);
    }
  });

  it('is empty for someone with no lives', () => {
    expect(buildTalentLives([tour], 'achichi-mela', TODAY)).toEqual({ upcoming: [], past: [] });
  });
});

describe('listLives', () => {
  const list = (lives: readonly Live[], talentId: string | null, today = TODAY) => {
    const { upcoming, years } = listLives(lives, talentId, today);
    return {
      upcoming: slugs(upcoming),
      years: years.map(({ year, lives: inYear }) => [year, slugs(inYear)]),
    };
  };

  it('has what is to come soonest first, then the past by year, and leaves the input alone', () => {
    const lives = [
      live('old', '2021-10-12'),
      live('later', '2027-03-12'),
      live('a', '2024-03-16'),
      live('on', '2026-12-27', { endDate: TODAY }),
      live('b', '2024-01-31'),
    ];
    expect(list(lives, null)).toEqual({
      upcoming: ['on', 'later'],
      years: [
        ['2024', ['a', 'b']],
        ['2021', ['old']],
      ],
    });
    expect(slugs(lives.map((one) => ({ live: one })))).toEqual(['old', 'later', 'a', 'on', 'b']);
    expect(listLives([], null, TODAY)).toEqual({ upcoming: [], years: [] });
  });

  it('puts a tour where the chosen talent’s part of it is (#606)', () => {
    const between = live('between', '2027-01-09', { performers: ['nene', 'miko'] });
    // Whoever's tour it is, or nobody chosen: from its first day.
    expect(list([between, tour], null).upcoming).toEqual(['tour', 'between']);
    expect(list([between, tour], 'nene').upcoming).toEqual(['tour', 'between']);
    expect(list([between, tour], 'miko').upcoming).toEqual(['between', 'tour']);
    // Over for them, and later under the year of their own day.
    expect(list([between, tour], 'watame')).toEqual({ upcoming: [], years: [['2026', ['tour']]] });
    expect(list([tour], 'miko', '2027-03-01').years).toEqual([['2027', ['tour']]]);
    expect(list([tour], null, '2027-03-01').years).toEqual([['2026', ['tour']]]);
  });

  it('lists every real live on the days its talents’ own pages do', () => {
    for (const id of new Set(LIVES.flatMap(everyoneIn).filter((one) => typeof one === 'string'))) {
      const { upcoming, past } = buildTalentLives(LIVES, id, TODAY);
      const listed = listLives(filterLives(LIVES, { kind: null, talentId: id }), id, TODAY);
      expect([...listed.upcoming, ...listed.years.flatMap(({ lives }) => lives)]).toEqual([
        ...upcoming,
        ...past,
      ]);
    }
  });
});

describe('buildBranchLives (#651)', () => {
  const inBranch =
    (...ids: string[]) =>
    (id: string) =>
      ids.includes(id);

  it('has only the lives with someone from the branch, soonest first, with only them', () => {
    const lives = buildBranchLives(
      [
        live('later', '2027-03-12', { performers: ['miko', 'watame', 'risu'] }),
        live('guest', '2027-01-09', { performers: ['miko'], guests: ['risu'] }),
        live('nobody', '2027-01-01', { performers: ['miko', { name: { ja: '客', en: 'Guest' } }] }),
        live('past', '2026-12-27', { performers: ['risu'] }),
      ],
      inBranch('watame', 'risu'),
      TODAY,
    );
    expect(lives.map(({ live: { slug }, talentIds }) => [slug, talentIds])).toEqual([
      ['guest', ['risu']],
      ['later', ['watame', 'risu']],
    ]);
  });

  it('keeps a live on its last day in Japan, and drops it the day after', () => {
    const two = [live('two', '2026-12-28', { endDate: '2026-12-29' })];
    expect(buildBranchLives(two, inBranch('watame'), '2026-12-29')).toHaveLength(1);
    expect(buildBranchLives(two, inBranch('watame'), '2026-12-30')).toEqual([]);
  });

  it('has only the stops of a tour that any of them joined', () => {
    // Watame was only in Tokyo, which is over.
    expect(buildBranchLives([tour], inBranch('watame'), TODAY)).toEqual([]);
    const [both] = buildBranchLives([tour], inBranch('watame', 'miko'), '2026-09-01');
    expect(both.cities?.map(({ ja }) => ja)).toEqual(['東京', '福岡']);
    const [own] = buildBranchLives([tour], inBranch('nene', 'watame'), '2026-09-01');
    expect(own.cities).toBeNull();
  });

  it('leaves out a tour’s stops that are over, and who was only at those', () => {
    const [left] = buildBranchLives([tour], inBranch('nene', 'watame', 'azki', 'miko'), TODAY);
    expect(left).toEqual({
      live: tour,
      talentIds: ['nene', 'azki', 'miko'],
      days: [{ startDate: '2027-02-01', endDate: '2027-02-01' }],
      cities: [{ ja: '福岡', en: '福岡' }],
    });
  });

  it('sorts a tour by its next stop, not by its first', () => {
    const lives = [tour, live('january', '2027-01-09', { performers: ['nene'] })];
    expect(slugs(buildBranchLives(lives, inBranch('nene'), TODAY))).toEqual(['january', 'tour']);
  });

  it('keeps a stop that is today, and drops it the day after', () => {
    const cities = (today: string) =>
      buildBranchLives([tour], inBranch('nene'), today)[0].cities?.map(({ ja }) => ja);
    expect(cities('2026-11-01')).toEqual(['大阪', '福岡']);
    expect(cities('2026-11-02')).toEqual(['福岡']);
  });

  it('drops a tour when every stop with the branch is over', () => {
    const gone = (today: string) => buildBranchLives([tour], inBranch('watame', 'azki'), today);
    expect(gone('2027-02-01')).toHaveLength(1);
    expect(gone('2027-02-02')).toEqual([]);
    expect(buildBranchLives([tour], inBranch('watame'), '2026-10-02')).toEqual([]);
  });
});

describe('isOnToday (#660)', () => {
  const daysOn = (listed: Parameters<typeof isOnToday>[0], days: readonly string[]) =>
    days.filter((day) => isOnToday(listed, day));

  it('is only the day of a live of one day', () => {
    const one = wholeLive(live('one', '2027-02-11'));
    expect(daysOn(one, ['2027-02-10', '2027-02-11', '2027-02-12'])).toEqual(['2027-02-11']);
  });

  it('is every day of a fes., over the end of a month too', () => {
    const fes = wholeLive(live('fes', '2027-02-27', { endDate: '2027-03-01' }));
    const days = ['2027-02-26', '2027-02-27', '2027-02-28', '2027-03-01', '2027-03-02'];
    expect(daysOn(fes, days)).toEqual(['2027-02-27', '2027-02-28', '2027-03-01']);
  });

  it('is only the days of a tour’s stops, not the days between them', () => {
    const days = ['2026-09-30', '2026-10-01', '2026-10-15', '2026-11-01', '2027-02-01'];
    expect(daysOn(wholeLive(tour), days)).toEqual(['2026-10-01', '2026-11-01', '2027-02-01']);
  });

  it('is only the stops that someone joined, in the list of their lives', () => {
    const [watame] = buildTalentLives([tour], 'watame', '2026-10-01').upcoming;
    expect(daysOn(watame, ['2026-10-01', '2026-11-01', '2027-02-01'])).toEqual(['2026-10-01']);
  });
});
