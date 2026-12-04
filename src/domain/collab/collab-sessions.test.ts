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
  title: '',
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

  it('is joined through another view', () => {
    // c shares only Miko with a, so they aren't linked; c joins through b.
    const views = [
      video('a', 'suisei', 0),
      video('b', 'miko', 5, { participantIds: ['suisei', 'miko', 'fubuki'] }),
      video('c', 'fubuki', 14, { participantIds: ['miko', 'fubuki'] }),
    ];
    expect(sameSession(views[0], views[2])).toBe(false);
    expect(ids(groupSessions(views))).toEqual([['a', 'b', 'c']]);
  });
});

describe("one session's span", () => {
  it(`keeps a view more than ${SESSION_NEAR_MINUTES} minutes after the first apart, even through another view`, () => {
    // a–b and b–c are near; c starts 30 minutes after a, so it starts a session.
    const views = [
      video('a', 'suisei', 0),
      video('b', 'miko', SESSION_NEAR_MINUTES),
      video('c', 'fubuki', SESSION_NEAR_MINUTES * 2, {
        participantIds: ['suisei', 'miko', 'fubuki'],
      }),
    ];
    expect(sameSession(views[1], views[2])).toBe(true);
    expect(ids(groupSessions(views))).toEqual([['a', 'b'], ['c']]);
  });

  it('keeps a relay of tagged slots as one session per slot, not one long chain', () => {
    // Eight channels, each 100 minutes after the last, each 180 minutes long, one tag:
    // each slot is linked to the next, but no slot is within 120 minutes of two before.
    const relay = Array.from({ length: 8 }, (_, slot) =>
      video(`r${slot}`, `host-${slot}`, slot * 100, {
        durationMin: 180,
        title: '【#ホロ歌枠リレー】',
      }),
    );
    expect(sameSession(relay[0], relay[1])).toBe(true);
    const sessions = groupSessions(relay);
    // The second slot joins the first (100 ≤ 120); the third is 200 after it.
    expect(ids(sessions)).toEqual([
      ['r0', 'r1'],
      ['r2', 'r3'],
      ['r4', 'r5'],
      ['r6', 'r7'],
    ]);
    for (const session of sessions) {
      const starts = session.map((v) => Date.parse(v.startedAt));
      expect((Math.max(...starts) - Math.min(...starts)) / 60_000).toBeLessThanOrEqual(
        SESSION_TAG_WINDOW_MINUTES,
      );
    }
  });

  it('widens to the hashtag window only for a view that shares a tag with the session', () => {
    const tag = { title: '【#マイクラ肝試し2026】', durationMin: 180 };
    const views = [
      video('f', 'fubuki', 0, tag),
      video('m', 'miko', 60, tag),
      // Near m, but an hour after f and with no tag: not in f's session.
      video('s', 'suisei', 70, { durationMin: 180 }),
    ];
    expect(sameSession(views[1], views[2])).toBe(true);
    expect(ids(groupSessions(views))).toEqual([['f', 'm'], ['s']]);
  });

  it('gives a view the older of two sessions it could join', () => {
    const views = [
      video('a', 'suisei', 0),
      video('b', 'miko', 10, { participantIds: ['noel', 'flare'] }),
      // Linked to a (Suisei and Miko) and to b (Noel and Flare): it goes with a.
      video('c', 'fubuki', 12, { participantIds: ['suisei', 'miko', 'noel', 'flare'] }),
    ];
    expect(ids(groupSessions(views))).toEqual([['a', 'c'], ['b']]);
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

  it('keeps one host’s two streams apart even when another channel’s view covers both', () => {
    // Flare's stream dropped and she started again; Miko's view covers both. A session
    // holds one video per channel, so the retake is a second session (a known limit).
    const views = [
      video('flare-1', 'flare', 3, { durationMin: 41 }),
      video('miko', 'miko', 0, { durationMin: 200 }),
      video('flare-2', 'flare', 10, { durationMin: 150 }),
    ];
    expect(ids(groupSessions(views))).toEqual([['miko', 'flare-1'], ['flare-2']]);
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
    expect(isCollabShort({ tags: ['shorts'], durationMin: 30, title: '' })).toBe(true);
    expect(isCollabShort({ tags: [], durationMin: 1, title: '' })).toBe(true);
    expect(isCollabShort({ tags: [], durationMin: 3, title: 'ダンス #Shorts' })).toBe(true);
    expect(isCollabShort({ tags: [], durationMin: 4, title: 'ダンス #shorts' })).toBe(false);
    expect(isCollabShort({ tags: [], durationMin: 3, title: '漫画動画' })).toBe(false);
    expect(isCollabShort({ tags: [], durationMin: 2, title: '' })).toBe(false);
  });

  it('are not a length that is not known', () => {
    expect(isCollabShort({ tags: [], durationMin: 0, title: '' })).toBe(false);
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
  it(`joins a view that starts within ${SESSION_NEAR_MINUTES} minutes`, () => {
    const live = video('a', 'suisei', 0, { durationMin: 0 });
    expect(sameSession(live, video('b', 'miko', 0))).toBe(true);
    expect(sameSession(live, video('b', 'miko', SESSION_NEAR_MINUTES))).toBe(true);
    expect(sameSession(video('b', 'miko', 0), live)).toBe(true);
    expect(ids(groupSessions([live, video('b', 'miko', 5)]))).toEqual([['a', 'b']]);
  });

  it('gets no hashtag window', () => {
    const tag = { title: '【#マイクラ肝試し2026】' };
    const live = video('a', 'suisei', 0, { ...tag, durationMin: 0 });
    expect(sameSession(live, video('b', 'miko', SESSION_NEAR_MINUTES + 1, tag))).toBe(false);
    const laterLive = video('c', 'suisei', SESSION_NEAR_MINUTES + 1, { ...tag, durationMin: 0 });
    expect(sameSession(video('b', 'miko', 0, tag), laterLive)).toBe(false);
  });

  it('still needs another channel and two people', () => {
    const live = video('a', 'suisei', 0, { durationMin: 0 });
    expect(sameSession(live, video('b', 'suisei', 0))).toBe(false);
    expect(sameSession(live, video('b', 'miko', 0, { participantIds: ['miko', 'noel'] }))).toBe(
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
    expect([...titleHashtags('')]).toEqual([]);
  });

  it('leaves out a tag that is only a number, a part or episode count', () => {
    expect([...titleHashtags('【ARK】#5 みんなで')]).toEqual([]);
    expect([...titleHashtags('マリカ ＃１２')]).toEqual([]);
    // A number in an event's name is still the event.
    expect([...titleHashtags('#ホロライブ運動会2022')]).toEqual(['ホロライブ運動会2022']);
  });

  it('leaves out a game or a stream category', () => {
    expect([...titleHashtags('#Minecraft #マイクラ #マリカ #ARK #APEX')]).toEqual([]);
    expect([...titleHashtags('#雑談 #歌枠 #game #コラボ #ASMR')]).toEqual([]);
    expect([...titleHashtags('【#マイクラ肝試し2026】#Minecraft')]).toEqual(['マイクラ肝試し2026']);
  });

  it('never join two games that share a part number', () => {
    const ark = video('ark', 'suisei', 0, { title: '【ARK】#5 恐竜', durationMin: 240 });
    const kart = video('kart', 'miko', 90, { title: '【マリカ】#5 大会', durationMin: 60 });
    expect(sameSession(ark, kart)).toBe(false);
    expect(ids(groupSessions([ark, kart]))).toEqual([['ark'], ['kart']]);
    const minecraft = { title: '#Minecraft 建築', durationMin: 240 };
    expect(sameSession(video('a', 'suisei', 0, minecraft), video('b', 'miko', 60, minecraft))).toBe(
      false,
    );
  });
});

describe('count hashtags', () => {
  it('leaves out a count with its word: day, part, episode, round', () => {
    expect([...titleHashtags('#2日目 #第5回 #part5 #Day2 #5話 #ep3 #3rd')]).toEqual([]);
  });

  it('keeps a number that is part of an event name', () => {
    expect([...titleHashtags('【#ホロ7DTD】 #マイクラ肝試し2026')]).toEqual([
      'ホロ7dtd',
      'マイクラ肝試し2026',
    ]);
  });

  it('never joins two games on the same day count', () => {
    const ark = video('ark', 'suisei', 0, { title: '【ARK】#2日目 恐竜', durationMin: 240 });
    const kart = video('kart', 'miko', 90, { title: '【マリカ】#2日目 大会', durationMin: 60 });
    expect(sameSession(ark, kart)).toBe(false);
    expect(ids(groupSessions([ark, kart]))).toEqual([['ark'], ['kart']]);
  });
});

describe('tag spelling', () => {
  it('reads a game spelled over two words as the game, not as its first word', () => {
    expect([...titleHashtags('【#Among Us】人狼')]).toEqual([]);
    expect([...titleHashtags('#among us で遊ぶ')]).toEqual([]);
    // A tag that only starts like a game is still a tag.
    expect([...titleHashtags('#ホロAmongUs 本番')]).toEqual(['ホロamongus']);
  });

  it('drops emoji at the end of a tag, so it matches the same tag without them', () => {
    expect([...titleHashtags('#マイクラ肝試し2026🔥 #ホロ7DTD👻✨')]).toEqual([
      'マイクラ肝試し2026',
      'ホロ7dtd',
    ]);
    const plain = video('f', 'fubuki', 0, { title: '#マイクラ肝試し2026', durationMin: 200 });
    const emoji = video('m', 'miko', 60, { title: '#マイクラ肝試し2026🔥' });
    expect(sameSession(plain, emoji)).toBe(true);
  });

  it('leaves out short spellings of games', () => {
    expect([...titleHashtags('#モンハン #GTA #スプラ #スマブラ')]).toEqual([]);
  });
});

describe('one video per channel', () => {
  it("never puts a channel's second video in a session through another channel's view", () => {
    const views = [video('a1', 'suisei', 0), video('b', 'miko', 10), video('a2', 'suisei', 14)];
    // a2 is linked to b, but a1 from the same channel is in b's session already.
    expect(sameSession(views[1], views[2])).toBe(true);
    expect(ids(groupSessions(views))).toEqual([['a1', 'b'], ['a2']]);
  });
});

describe('videos that start together', () => {
  it('make a video of known length the first, so a tagged view later can join', () => {
    const tag = { title: '【#マイクラ肝試し2026】' };
    const views = [
      // Same start; by id alone the live would come first and allow only 15 minutes.
      video('a-live', 'suisei', 0, { ...tag, durationMin: 0 }),
      video('b-known', 'fubuki', 0, { ...tag, durationMin: 200 }),
      video('c', 'miko', 100, tag),
    ];
    expect(ids(groupSessions(views))).toEqual([['b-known', 'a-live', 'c']]);
    expect(ids(groupSessions([...views].reverse()))).toEqual([['b-known', 'a-live', 'c']]);
  });
});
