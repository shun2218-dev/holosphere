import { describe, expect, it } from 'vitest';

import type { MusicVideo } from '../video/music';
import { pickSongHero } from './song-hero';

const video = (id: string, day: number, more: Partial<MusicVideo> = {}): MusicVideo => ({
  id,
  title: id,
  hostId: 'a',
  participantIds: [more.hostId ?? 'a'],
  startedAt: `2024-01-${String(day).padStart(2, '0')}T00:00:00Z`,
  durationMin: 4,
  kind: 'solo',
  tags: ['original', 'Song'],
  viewCount: null,
  likeCount: null,
  commentCount: null,
  ...more,
});
const cover = (id: string, day: number, more: Partial<MusicVideo> = {}) =>
  video(id, day, { tags: ['cover', 'Song'], ...more });
const SHORT = { durationMin: 1 };
const heroOf = (...videos: MusicVideo[]) => pickSongHero(videos)?.id;

describe('pickSongHero, with an original', () => {
  it('is the normal video, not an earlier Short or cover', () => {
    expect(
      heroOf(video('short', 1, SHORT), cover('cover', 2, { hostId: 'b' }), video('mv', 3)),
    ).toBe('mv');
  });

  it('leaves karaoke and dance covers out', () => {
    expect(
      heroOf(
        video('karaoke', 1, { tags: ['original', 'singing_stream'], durationMin: 30 }),
        video('long', 2, { durationMin: 90 }),
        video('踊ってみた', 3),
        video('song', 4),
      ),
    ).toBe('song');
  });

  it.each([
    'Song MV Teaser',
    'Song Trailer',
    '【予告】Song MV',
    'Song MVティーザー',
    'Song ティザー',
    '【3D LIVE】Song',
    '【３Ｄ LIVE】Song',
    'Song #ReGLOSS3DLIVE',
    'Song【3Dライブ】',
    'Song 3D生誕ライブ',
    'Song (Birthday 3D Live Ver.)',
    '【推しカメラ】Song',
    '【推しカメ】Song',
    'Song #3DLIVE2024',
    '【FANCAM】Song',
    '【公式切り抜き】Song',
    'Song MV Clip',
    '【歌って踊ってみた】original 『Song』　Robocosan　Live ver【ホロライブ】',
    '【LIVE Ver.】Song',
    'Song -VARK LIVE version',
    'Song Ｌｉｖｅ－ver',
  ])('puts %s last, but before a Short', (title) => {
    const late = video('late', 2, { title });
    expect(heroOf(late, video('song', 3))).toBe('song');
    expect(heroOf(video('short', 1, SHORT), late)).toBe('late');
  });

  it.each([
    'Song【Official MV】',
    'Song MV公開',
    'オリジナルMV「Song」',
    'Song ＭＶ',
    'Song M/V',
    'Song (Official Music  Video)',
    'Song Music Clip MV',
    'Song【Animation_MV】',
  ])('prefers %s to an earlier video', (title) => {
    expect(heroOf(video('early', 1), video('mv', 2, { title }))).toBe('mv');
  });

  it.each(['MVPの歌', 'AMV', 'MV2'])('does not read an MV in %s', (title) => {
    expect(heroOf(video('early', 1), video('later', 2, { title }))).toBe('early');
  });

  it.each([
    'Eclipse',
    'Song #hololiveclips',
    'Clipper',
    'Teasered',
    '予告状',
    '推しカメレオン',
    '3D Alive',
    'Song 3D MV',
    'Song Music Clip',
    'Song / LIVE',
    'Live Again',
    'Live Verse',
    'Alive ver.',
    'Song English ver.',
  ])('does not put %s last', (title) => {
    expect(heroOf(video('early', 1, { title }), video('later', 2))).not.toBe('later');
  });

  it.each([
    'Teaser',
    'EP Trailer',
    '3Dライブ',
    '推しカメラ',
    '公式切り抜き',
  ])('puts a video tagged %s last, whatever its title says', (tag) => {
    const tagged = video('early', 1, { title: 'Song MV', tags: ['original', 'Song', tag] });
    expect(heroOf(tagged, video('song', 2))).toBe('song');
  });

  it('prefers a video tagged as an MV', () => {
    const tagged = video('later', 2, { tags: ['original', 'Song', 'Animation MV'] });
    expect(heroOf(video('early', 1), tagged)).toBe('later');
  });

  it('reads only the tags for a format, not a song’s name', () => {
    const named = video('first', 1, { tags: ['original', 'Trailer Park'] });
    expect(heroOf(named, video('later', 2))).toBe('first');
  });

  it('takes the earliest of two music videos, and the id when they share a time', () => {
    expect(heroOf(video('b', 2, { title: 'MV' }), video('a', 1, { title: 'MV' }))).toBe('a');
    expect(heroOf(video('b', 1), video('a', 1))).toBe('a');
  });

  it('is the earliest original Short when there is nothing else', () => {
    expect(
      heroOf(
        cover('cover', 1),
        video('karaoke', 2, { tags: ['original', 'singing_stream'], durationMin: 30 }),
        video('s2', 4, SHORT),
        video('s1', 3, SHORT),
      ),
    ).toBe('s1');
  });

  it('is still an original when every one of them is karaoke', () => {
    expect(heroOf(cover('cover', 1), video('karaoke', 2, { durationMin: 90 }))).toBe('karaoke');
  });
});

describe('pickSongHero, without an original', () => {
  it('is the first video, whatever its title or a later one says', () => {
    expect(
      heroOf(cover('later', 2, { title: 'MV' }), cover('first', 1, { title: '3D LIVE' })),
    ).toBe('first');
  });

  it('is the same person’s normal video when the first is a Short', () => {
    expect(
      heroOf(
        cover('short', 1, SHORT),
        cover('other', 2, { hostId: 'b' }),
        cover('karaoke', 3, { durationMin: 90 }),
        cover('mine', 4),
        cover('mine-2', 5),
      ),
    ).toBe('mine');
  });

  it('takes a short cover tagged singing_stream for a normal video (#624: アイドル)', () => {
    const tags = ['cover', 'singing_stream', 'アイドル'];
    const short = cover('xIi1CtFYkvo', 1, { ...SHORT, title: '「アイドル」歌ってみた #shorts' });
    const other = cover('Covered by', 2, { hostId: 'b' });
    const full = cover('ZDuoUAAU0ug', 3, { title: 'アイドル / 天音かなた(cover)', tags });
    expect(heroOf(short, other, full)).toBe('ZDuoUAAU0ug');
    // A real singing stream of theirs is still not the song's picture.
    expect(heroOf(short, other, { ...full, durationMin: 40 })).toBe('xIi1CtFYkvo');
    expect(heroOf(short, other, { ...full, title: '【歌枠】アイドル' })).toBe('xIi1CtFYkvo');
  });

  it('is the Short when that person has no normal video', () => {
    expect(heroOf(cover('short', 1, SHORT), cover('other', 2, { hostId: 'b' }))).toBe('short');
    // Being a guest on someone else's video doesn't make it theirs.
    expect(
      heroOf(cover('short', 1, SHORT), cover('b', 2, { hostId: 'b', participantIds: ['a', 'b'] })),
    ).toBe('short');
  });

  it('tells the two talents of the shared channel apart (#532)', () => {
    const [fuwawa, mococo] = ['fuwawa-abyssgard', 'mococo-abyssgard'];
    const short = cover('short', 1, { ...SHORT, hostId: fuwawa, participantIds: [fuwawa] });
    const other = cover('mococo', 2, { hostId: mococo, participantIds: [mococo] });
    const both = cover('both', 3, { hostId: fuwawa, participantIds: [fuwawa, mococo] });
    expect(heroOf(short, other)).toBe('short');
    expect(heroOf(short, other, both)).toBe('both');
  });
});

it('is null without videos', () => {
  expect(pickSongHero([])).toBeNull();
});
