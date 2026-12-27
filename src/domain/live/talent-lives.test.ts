import { describe, expect, it } from 'vitest';

import type { Live, LiveStop } from './live';
import { buildTalentLives } from './talent-lives';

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
