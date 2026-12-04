import { describe, expect, it } from 'vitest';

import {
  countCollab,
  groupSessions,
  isCollabShort,
  SESSION_NEAR_MINUTES,
  SESSION_TAG_WINDOW_MINUTES,
  type SessionVideo,
  sameSession,
  titleHashtags,
} from './collab-sessions';

const BASE = Date.parse('2026-10-01T12:00:00Z');

/** A video `offset` minutes after 12:00 UTC on 2026-10-01. */
const video = (
  id: string,
  hostId: string,
  offset: number,
  options: Partial<SessionVideo> = {},
): SessionVideo => ({
  id,
  hostId,
  startedAt: new Date(BASE + offset * 60_000).toISOString(),
  durationMin: 120,
  participantIds: ['suisei', 'miko'],
  tags: [],
  ...options,
});

const ids = (sessions: SessionVideo[][]) => sessions.map((s) => s.map((v) => v.id));

describe('the same event from several channels', () => {
  it('is one session', () => {
    const views = [video('s', 'suisei', 0), video('m', 'miko', 1)];
    expect(ids(groupSessions(views))).toEqual([['s', 'm']]);
    expect(countCollab(views)).toEqual({ sessions: 1, videos: 2, shorts: 0 });
  });

  // 2026-10-01 【#マイクラ肝試し2026】: Fubuki an hour early, then Miko and Suisei.
  it('is one session with three or more people, however many channels', () => {
    const everyone = ['fubuki', 'miko', 'suisei'];
    const views = [
      video('f', 'fubuki', -60, {
        participantIds: everyone,
        title: '【＃マイクラ肝試し2026】　今年のふぶみこめっとさんは大冒険ー★',
        durationMin: 204,
      }),
      video('m', 'miko', 0, {
        participantIds: everyone,
        title: '【#マイクラ肝試し2026】今年も３人で肝試しにいくにぇ',
        durationMin: 146,
      }),
      video('s', 'suisei', 0, {
        participantIds: everyone,
        title: '【#マイクラ肝試し2026】みんなで怯えにいく',
        durationMin: 145,
      }),
    ];
    expect(countCollab(views).sessions).toBe(1);
  });

  it('is joined through another view even when two views are far apart', () => {
    // a–b and b–c are near; a–c are not, but all three are one session.
    const views = [
      video('a', 'suisei', 0),
      video('b', 'miko', SESSION_NEAR_MINUTES),
      video('c', 'fubuki', SESSION_NEAR_MINUTES * 2, {
        participantIds: ['suisei', 'miko', 'fubuki'],
      }),
    ];
    expect(sameSession(views[0], views[2])).toBe(false);
    expect(ids(groupSessions(views))).toEqual([['a', 'b', 'c']]);
  });
});

describe('the start-time boundary', () => {
  it(`joins views up to ${SESSION_NEAR_MINUTES} minutes apart, and no further without a hashtag`, () => {
    const first = video('s', 'suisei', 0);
    expect(sameSession(first, video('m', 'miko', SESSION_NEAR_MINUTES))).toBe(true);
    expect(sameSession(first, video('m', 'miko', SESSION_NEAR_MINUTES + 1))).toBe(false);
  });

  it('is the same whichever video is given first', () => {
    const a = video('s', 'suisei', 0);
    const b = video('m', 'miko', 5);
    expect(sameSession(b, a)).toBe(sameSession(a, b));
  });

  it(`joins views up to ${SESSION_TAG_WINDOW_MINUTES} minutes apart when their titles share an event hashtag`, () => {
    const tagged = { title: '【#ホロ7DTD】DAY2', durationMin: 240 };
    const first = video('f', 'fubuki', 0, tagged);
    expect(sameSession(first, video('m', 'miko', SESSION_TAG_WINDOW_MINUTES, tagged))).toBe(true);
    expect(sameSession(first, video('m', 'miko', SESSION_TAG_WINDOW_MINUTES + 1, tagged))).toBe(
      false,
    );
  });

  it('never joins on a generic hashtag', () => {
    const generic = { title: '#ホロライブ #hololive #VTuber 配信', durationMin: 240 };
    expect(sameSession(video('a', 'suisei', 0, generic), video('b', 'miko', 60, generic))).toBe(
      false,
    );
  });

  it('never joins a video that starts after the other has ended', () => {
    const first = video('s', 'suisei', 0, { durationMin: 10 });
    expect(sameSession(first, video('m', 'miko', 10))).toBe(false);
    expect(sameSession(first, video('m', 'miko', 9))).toBe(true);
  });
});

describe('different events', () => {
  it('keeps two events on the same day apart', () => {
    // A Minecraft collab at 21:00 on Suisei's channel and an Among Us one at 23:30
    // on Miko's, the same evening, with the same people.
    const views = [
      video('mc-s', 'suisei', 0, { title: '【Minecraft】#miComet', durationMin: 120 }),
      video('mc-m', 'miko', 2, { title: '【Minecraft】#miComet', durationMin: 118 }),
      video('au-m', 'miko', 150, { title: '【AmongUs】#miComet', durationMin: 90 }),
      video('au-s', 'suisei', 151, { title: '【AmongUs】#miComet', durationMin: 90 }),
    ];
    expect(ids(groupSessions(views))).toEqual([
      ['mc-s', 'mc-m'],
      ['au-m', 'au-s'],
    ]);
  });

  it('keeps an event apart from a short premiere during it, even with a shared hashtag', () => {
    const stream = video('live', 'flare', 0, { title: '【#しらけん/ニムト】', durationMin: 71 });
    const manga = video('manga', 'official', 44, {
      title: '【漫画動画】#しらけん',
      durationMin: 3,
    });
    expect(countCollab([stream, manga]).sessions).toBe(2);
  });

  it('keeps one host’s two streams apart, even back to back with the same people', () => {
    const views = [
      video('first', 'suisei', 0, { durationMin: 100 }),
      video('retake', 'suisei', 5, { durationMin: 60 }),
    ];
    expect(countCollab(views).sessions).toBe(2);
  });

  it('joins one host’s two streams only through another channel’s view of both', () => {
    // Flare's stream dropped and she started again; Miko's view covers both.
    const views = [
      video('flare-1', 'flare', 3, { durationMin: 41 }),
      video('miko', 'miko', 0, { durationMin: 200 }),
      video('flare-2', 'flare', 10, { durationMin: 150 }),
    ];
    expect(countCollab(views).sessions).toBe(1);
  });

  it('keeps apart videos at the same time that share fewer than two people', () => {
    // The branch matrix groups everyone's videos, not one pair's.
    const views = [
      video('a', 'suisei', 0, { participantIds: ['suisei', 'calli'] }),
      video('b', 'miko', 0, { participantIds: ['miko', 'calli'] }),
    ];
    expect(countCollab(views).sessions).toBe(2);
  });
});

describe('Shorts', () => {
  it('are told by the tag, by a length of a minute, or by #shorts within three minutes', () => {
    expect(isCollabShort({ tags: ['shorts'], durationMin: 30 })).toBe(true);
    expect(isCollabShort({ tags: [], durationMin: 1 })).toBe(true);
    expect(isCollabShort({ tags: [], durationMin: 3, title: 'ダンス #Shorts' })).toBe(true);
    expect(isCollabShort({ tags: [], durationMin: 4, title: 'ダンス #shorts' })).toBe(false);
    expect(isCollabShort({ tags: [], durationMin: 3, title: '漫画動画' })).toBe(false);
    expect(isCollabShort({ tags: [], durationMin: 2 })).toBe(false);
  });

  it('are not a length that is not known', () => {
    expect(isCollabShort({ tags: [], durationMin: 0 })).toBe(false);
  });

  it('are counted on their own, never in a session', () => {
    const views = [
      video('s', 'suisei', 0),
      video('m', 'miko', 0),
      video('short-1', 'miko', 5, { durationMin: 1 }),
      video('short-2', 'suisei', 600, { durationMin: 1 }),
    ];
    expect(countCollab(views)).toEqual({ sessions: 1, videos: 4, shorts: 2 });
    // Videos that start together are in id order.
    expect(ids(groupSessions(views))).toEqual([['m', 's']]);
  });
});

describe('videos without a start', () => {
  it('are a session each, after the dated ones', () => {
    const views = [
      video('b-undated', 'miko', 0, { startedAt: '' }),
      video('a-undated', 'suisei', 0, { startedAt: 'not a date' }),
      video('dated', 'suisei', 0),
    ];
    expect(ids(groupSessions(views))).toEqual([['dated'], ['a-undated'], ['b-undated']]);
    expect(sameSession(views[0], views[1])).toBe(false);
  });

  it('never join, whatever their length', () => {
    expect(countCollab([video('x', 'a', 0, { startedAt: '' })])).toEqual({
      sessions: 1,
      videos: 1,
      shorts: 0,
    });
  });
});

describe('a length that is not known', () => {
  it('never joins another view', () => {
    expect(sameSession(video('a', 'suisei', 0, { durationMin: 0 }), video('b', 'miko', 0))).toBe(
      false,
    );
  });
});

describe('the grouping', () => {
  it('is the same in any input order', () => {
    const views = [
      video('a', 'suisei', 0),
      video('b', 'miko', 3),
      video('c', 'suisei', 300),
      video('d', 'miko', 301),
      video('e', 'fubuki', 1000, { durationMin: 1 }),
    ];
    const reversed = [...views].reverse();
    expect(ids(groupSessions(reversed))).toEqual(ids(groupSessions(views)));
    expect(ids(groupSessions(views))).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ]);
  });

  it('is empty for no videos', () => {
    expect(groupSessions([])).toEqual([]);
    expect(countCollab([])).toEqual({ sessions: 0, videos: 0, shorts: 0 });
  });
});

describe('title hashtags', () => {
  it('reads full-width ＃, case and brackets as the same tag', () => {
    expect([...titleHashtags('【＃マイクラ肝試し2026】')]).toEqual(['マイクラ肝試し2026']);
    expect([...titleHashtags('#HoloAmongUs と #holoamongus')]).toEqual(['holoamongus']);
    expect([...titleHashtags('【#しらけん/ニムト】')]).toEqual(['しらけん']);
  });

  it('leaves out the generic ones and reads none from no title', () => {
    expect([...titleHashtags('#hololive #ホロライブ #VTuber #shorts')]).toEqual([]);
    expect([...titleHashtags(undefined)]).toEqual([]);
  });
});
