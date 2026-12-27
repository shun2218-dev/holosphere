import { describe, expect, it } from 'vitest';

import ja from '@/i18n/dictionaries/ja.json';

import type { MusicVideo } from '../video/music';

import {
  formatHours,
  formatWholeCount,
  isNewcomer,
  songsEntry,
  TALENT_SECTIONS,
  talentTocItems,
  viewGainStat,
  withOutsideKaraoke,
} from './talent-frame';

describe('talentTocItems', () => {
  const labels = ja.talent.frame.toc;

  it('lists every section in page order when all have content', () => {
    const all = Object.fromEntries(TALENT_SECTIONS.map((id) => [id, true]));
    expect(talentTocItems(all, labels).map((item) => item.label)).toEqual([
      '歌',
      'ライブ',
      '再生数',
      '盛り上がった動画',
      '最近の動画',
      '配信の傾向',
      'ゲーム',
      'コラボ',
    ]);
  });

  it('leaves out sections without content, and keeps page order', () => {
    expect(talentTocItems({ collab: true, songs: false, views: true }, labels)).toEqual([
      { id: 'views', label: '再生数' },
      { id: 'collab', label: 'コラボ' },
    ]);
  });

  it('is empty when nothing has content', () => {
    expect(talentTocItems({}, labels)).toEqual([]);
  });
});

describe('viewGainStat', () => {
  it('splits the figure from its unit, with a sign, and keeps the real span', () => {
    expect(viewGainStat({ total: 49_770_000, days: 90 }, 'ja')).toEqual({
      value: '+4,977',
      unit: '万',
      days: 90,
    });
    expect(viewGainStat({ total: 49_770_000, days: 41 }, 'en')).toEqual({
      value: '+49.7',
      unit: 'M',
      days: 41,
    });
    expect(viewGainStat({ total: 1_900_000_000, days: 90 }, 'ja')).toMatchObject({
      value: '+19',
      unit: '億',
    });
  });

  it('has no unit below ten thousand', () => {
    expect(viewGainStat({ total: 812, days: 3 }, 'ja')).toMatchObject({ value: '+812', unit: '' });
  });

  it('has no sign for zero', () => {
    expect(viewGainStat({ total: 0, days: 90 }, 'ja')).toMatchObject({ value: '0', unit: '' });
  });

  it('is a dash over the 90-day window without a series', () => {
    expect(viewGainStat(null, 'en')).toEqual({ value: '—', unit: '', days: 90 });
  });
});

describe('formatWholeCount / formatHours', () => {
  it('groups digits and rounds minutes to hours', () => {
    expect(formatWholeCount(2244, 'ja')).toBe('2,244');
    expect(formatHours(79_440, 'ja')).toBe('1,324');
    expect(formatHours(29, 'en')).toBe('0');
  });
});

describe('songsEntry (#427)', () => {
  const counts = (songs: number, shorts: number, karaoke: number) => ({ songs, shorts, karaoke });

  it('opens their music page when there is a song, whatever else there is', () => {
    expect(songsEntry(counts(1, 3, 2))).toEqual({ kind: 'songs' });
  });

  it('counts the karaoke streams when there is no song, Shorts or not', () => {
    expect(songsEntry(counts(0, 0, 2))).toEqual({ kind: 'karaoke', count: 2 });
    expect(songsEntry(counts(0, 1, 3))).toEqual({ kind: 'karaoke', count: 3 });
  });

  it('says Shorts when their only songs are Shorts', () => {
    expect(songsEntry(counts(0, 1, 0))).toEqual({ kind: 'shorts' });
  });

  it('is null with nothing sung', () => {
    expect(songsEntry(counts(0, 0, 0))).toBeNull();
  });
});

describe('withOutsideKaraoke (#427)', () => {
  const video = (id: string, startedAt: string, durationMin: number): MusicVideo => ({
    id,
    title: id,
    hostId: 'me',
    participantIds: ['me'],
    startedAt,
    durationMin,
    kind: 'solo',
    tags: ['singing_stream'],
    viewCount: 10,
    likeCount: null,
    commentCount: null,
  });
  const card = (id: string, startedAt: string) => ({
    id,
    title: id,
    startedAt,
    durationMin: 90,
    viewCount: 10,
  });

  it('adds the karaoke streams and karaoke Shorts outside the music slice', () => {
    const result = withOutsideKaraoke(
      {
        singing: { songs: 0, shorts: 0, karaoke: 1 },
        karaoke: [card('in', '2026-11-01T00:00:00Z')],
      },
      [video('out', '2026-11-30T00:00:00Z', 121), video('short', '2026-11-20T00:00:00Z', 1)],
    );
    expect(result.singing).toEqual({ songs: 0, shorts: 1, karaoke: 2 });
    // Newest first, from both.
    expect(result.karaoke.map((v) => v.id)).toEqual(['out', 'in']);
  });

  it('keeps the newest four', () => {
    const outside = [1, 2, 3, 4, 5].map((day) => video(`o${day}`, `2026-11-0${day}T00:00:00Z`, 90));
    const result = withOutsideKaraoke(
      { singing: { songs: 0, shorts: 0, karaoke: 0 }, karaoke: [] },
      outside,
    );
    expect(result.singing.karaoke).toBe(5);
    expect(result.karaoke.map((v) => v.id)).toEqual(['o5', 'o4', 'o3', 'o2']);
  });
});

describe('isNewcomer (#427)', () => {
  it('is true from the debut day to a year after it', () => {
    expect(isNewcomer('2026-09-24', '2026-09-24')).toBe(true);
    expect(isNewcomer('2026-09-24', '2026-12-04')).toBe(true);
    expect(isNewcomer('2026-09-24', '2027-09-24')).toBe(true);
  });

  it('is false after a year, before the debut and for a bad date', () => {
    expect(isNewcomer('2026-09-24', '2027-09-25')).toBe(false);
    expect(isNewcomer('2026-09-24', '2026-09-23')).toBe(false);
    expect(isNewcomer('', '2026-12-04')).toBe(false);
  });
});
