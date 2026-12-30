import { describe, expect, it } from 'vitest';

import { TALENTS } from '@/data/hololive';

import {
  asHostVideo,
  type OwnVideo,
  overlapNote,
  overlapSign,
  overlapSigns,
  sharesTopic,
  timingOf,
} from './_phantom-mate-overlap';
import type { RosterTalent, SavedStream } from './_repair-phantom-mates';

// Every title and description here is invented.

const ROSTER: RosterTalent[] = TALENTS.map(
  ({ id, name, nameJp, generation, youtubeChannelId }) => ({
    id,
    name,
    nameJp: nameJp ?? null,
    generation,
    channelId: youtubeChannelId ?? null,
  }),
);
const SANA = ROSTER.find(({ id }) => id === 'tsukumo-sana') as RosterTalent;
const KRONII = 'ouro-kronii';

const stream = (change: Partial<SavedStream> = {}): SavedStream => ({
  id: 'host-video1',
  title: '【Raft】 Lost at sea',
  description: null,
  hostId: KRONII,
  kind: 'collab',
  startedAt: '2022-02-01T02:03:04.000Z',
  durationMin: 120,
  participantIds: [KRONII, SANA.id],
  ...change,
});
const own = (change: Partial<OwnVideo> = {}): OwnVideo => ({
  id: 'sana-video1',
  hostId: SANA.id,
  participantIds: [SANA.id],
  title: 'Painting the stars',
  description: null,
  startedAt: '2022-02-01T02:10:11.000Z',
  durationMin: 100,
  ...change,
});
const sign = (videos: OwnVideo[], video = stream()) =>
  overlapSign(asHostVideo(video), SANA, ROSTER, videos);

describe('timingOf', () => {
  const at = (startedAt: string, durationMin: number | null = 60) => ({
    startedAt: `2022-02-01T${startedAt}.000Z`,
    durationMin,
  });
  const base = at('10:05:07');

  it.each([
    ['the same time', at('10:05:07'), 'overlap', 60],
    ['a part of it', at('10:35:07'), 'overlap', 30],
    ['a video inside it', at('10:10:07', 10), 'overlap', 10],
    ['less than an hour later', at('12:00:07'), 'near', 0],
    ['exactly an hour later', at('12:05:07'), 'near', 0],
    ['exactly an hour before', at('08:05:07'), 'near', 0],
    ['one right after the other', at('11:05:07'), 'near', 0],
    ['less than an hour before', at('08:10:07'), 'near', 0],
    ['a start on the hour', at('11:00:00'), 'maybe', 0],
    ['an unknown length', at('02:00:07', 0), 'maybe', 0],
    ['no length at all', at('02:00:07', null), 'maybe', 0],
    ['only a date', at('00:00:00'), 'maybe', 0],
    ['only a date in Japan', at('15:00:00'), 'maybe', 0],
  ])('knows %s', (_, other, timing, minutes) => {
    expect(timingOf(base, other)).toEqual({ timing, minutes });
    expect(timingOf(other, base)).toEqual({ timing, minutes });
  });

  it.each([
    ['a second more than an hour later', at('12:05:08')],
    ['much earlier', at('08:04:07')],
    ['a start that cannot be read', { startedAt: 'never', durationMin: 60 }],
  ])('has nothing for %s', (_, other) => {
    expect(timingOf(base, other)).toBeNull();
  });
});

describe('sharesTopic', () => {
  it.each([
    ['【Raft】 Lost at sea', '≪RAFT #3≫ We build', true],
    ['【Raft】 Lost at sea', 'Raft again! Help', true],
    ['【マイクラ】家', 'マイクラで遊ぶ', true],
    ['[Portal 2] Thinking', '【PORTAL】 Cake', true],
    ['【Raft】 Lost', 'Drafting a letter', false],
    ['【Chatting】 Hello', '【Chatting】 Good morning', false],
    ['【hololive English】 Hi', '【hololive English】 Yo', false],
    ['【#3】 Hi', '【#3】 Yo', false],
    ['Lost at sea', 'Lost at sea', false],
  ])('%s / %s: %s', (a, b, expected) => {
    expect(sharesTopic(a, b)).toBe(expected);
    expect(sharesTopic(b, a)).toBe(expected);
  });
});

describe('overlapSign', () => {
  const LINKS = [
    'Follow holoCouncil',
    'Ouro Kronii',
    'https://twitter.com/ourokronii',
    'See you soon',
  ];
  /** Sana's other videos, all with her usual links. */
  const usual = Array.from({ length: 8 }, (_, i) =>
    own({
      id: `usual${i}`,
      startedAt: new Date(Date.UTC(2022, 0, 2 + i * 7, 20, 1, 2)).toISOString(),
      description: [`Star ${i}`, ...LINKS].join('\n'),
    }),
  );

  it('keeps her when the title of her own video names the host', () => {
    const found = sign([own({ title: 'Raft with Kronii!' })]);
    expect(found).toMatchObject({ reason: 'overlap-names-host', timing: 'overlap', minutes: 100 });
    // Also when it started soon after, or when nobody knows how long it was.
    const later = own({ title: 'Kronii was here', startedAt: '2022-02-01T04:40:11.000Z' });
    expect(sign([later])).toMatchObject({ reason: 'overlap-names-host', timing: 'near' });
    const unknown = own({
      title: 'Kronii!',
      startedAt: '2022-01-31T18:00:11.000Z',
      durationMin: 0,
    });
    expect(sign([unknown])).toMatchObject({ reason: 'overlap-names-host', timing: 'maybe' });
  });

  it('reads her description, but not the links that she always has there', () => {
    const only = own({ description: ['Painting', ...LINKS].join('\n') });
    expect(sign([only, ...usual])).toMatchObject({ reason: null });
    const named = own({ description: ['Kronii asked me over', ...LINKS].join('\n') });
    expect(sign([named, ...usual])).toMatchObject({ reason: 'overlap-names-host' });
    // With too little to compare with, nobody can tell, so she stays.
    expect(sign([only, ...usual.slice(0, 4)])).toMatchObject({ reason: 'overlap-unclear' });
  });

  it('knows the same event by a link either way, or by what the titles have in brackets', () => {
    const linked = { reason: 'overlap-same-event', detail: expect.stringContaining('リンク') };
    expect(sign([own({ description: 'https://youtu.be/host-video1' })])).toMatchObject(linked);
    const link = stream({ description: 'Her view: https://youtu.be/sana-video1' });
    expect(sign([own()], link)).toMatchObject(linked);
    expect(sign([own({ title: '【RAFT】 Sharks!' })])).toMatchObject({
      reason: 'overlap-same-event',
      detail: expect.stringContaining('かっこ'),
    });
  });

  it('cannot tell when her title only hints at others', () => {
    expect(sign([own({ title: 'A secret collab' })])).toMatchObject({ reason: 'overlap-unclear' });
    // Also when it only started soon after.
    const later = own({ title: 'A collab', startedAt: '2022-02-01T04:40:11.000Z' });
    expect(sign([later])).toMatchObject({ reason: 'overlap-unclear', timing: 'near' });
    // The hashtag is also on streams alone (#336).
    expect(sign([own({ title: 'Council time' })])).toMatchObject({ reason: 'overlap-unclear' });
    expect(sign([own({ title: 'A quiet evening #holoCouncil' })])).toMatchObject({ reason: null });
  });

  it('never lets a weak sign hide a strong one, for her or for the others', () => {
    const fauna = ROSTER.find(({ id }) => id === 'ceres-fauna') as RosterTalent;
    // Too few videos to tell whether the name is one of her usual links.
    for (const description of [null, 'Kronii']) {
      const videos = [own({ title: '【RAFT】 Sharks! A collab', description })];
      const signs = overlapSigns(asHostVideo(stream()), [SANA, fauna], ROSTER, videos);
      expect(signs.get(SANA.id)).toMatchObject({ reason: 'overlap-same-event' });
      expect(signs.get(fauna.id)).toMatchObject({ reason: 'overlap-unclear', ofOther: true });
    }
  });

  it('says the same whatever else was read, far from it in time', () => {
    const named = own({ description: ['Painting', ...LINKS].join('\n') });
    const far = usual.map((video, i) => ({
      ...video,
      id: `far${i}`,
      startedAt: new Date(Date.UTC(2022, 5, 2 + i * 7, 20, 1, 2)).toISOString(),
    }));
    expect(sign([named, ...far])).toEqual(sign([named]));
  });

  it('has no reason for one about something else, but shows it', () => {
    const found = sign([own()]);
    expect(found).toMatchObject({ reason: null, minutes: 100 });
    expect(found && overlapNote(found)).toBe(
      '本人の動画: https://www.youtube.com/watch?v=sana-video1「Painting the stars」、同じ時間（100分）',
    );
  });

  it('says nothing without a video of hers from that time', () => {
    expect(sign([])).toBeNull();
    // Another day, near but about something else, of someone else, and the video itself.
    expect(sign([own({ title: 'Kronii', startedAt: '2022-02-03T02:10:11.000Z' })])).toBeNull();
    const later = '2022-02-01T04:40:11.000Z';
    expect(sign([own({ startedAt: later })])).toBeNull();
    // The same game an hour later isn't the same event.
    expect(sign([own({ title: '【Raft】 Sharks', startedAt: later })])).toBeNull();
    expect(sign([own({ title: 'Kronii', hostId: 'ceres-fauna' })])).toBeNull();
    expect(sign([own({ title: 'Kronii', id: 'host-video1' })])).toBeNull();
  });

  it('removes nobody else from a video that one of them shows to be a collab', () => {
    const fauna = ROSTER.find(({ id }) => id === 'ceres-fauna') as RosterTalent;
    const of = (videos: OwnVideo[]) =>
      overlapSigns(asHostVideo(stream()), [SANA, fauna], ROSTER, videos);
    const found = of([own({ title: 'With Kronii' })]);
    expect(found.get(SANA.id)).toMatchObject({ reason: 'overlap-names-host' });
    expect(found.get(fauna.id)).toMatchObject({ reason: 'overlap-unclear', ofOther: true });
    // Only a clear one counts for others.
    expect(of([own({ title: 'A collab' })]).get(fauna.id)).toBeNull();
    expect(of([own()]).get(fauna.id)).toBeNull();
  });

  describe('on the shared channel (#663)', () => {
    const [FUWAWA, MOCOCO] = ['fuwawa-abyssgard', 'mococo-abyssgard'].map(
      (id) => ROSTER.find((person) => person.id === id) as RosterTalent,
    );
    const SHIORI = 'shiori-novella';
    const video = asHostVideo(stream({ hostId: SHIORI }));
    const theirs = (hostId: string, participantIds: string[]) => [
      own({ title: 'Raft with Shiori', hostId, participantIds }),
    ];
    const signs = (videos: OwnVideo[]) =>
      [FUWAWA, MOCOCO].map((mate) => overlapSign(video, mate, ROSTER, videos)?.reason ?? null);

    it('takes a video of both for the own video of each, whoever its host is', () => {
      for (const { id } of [FUWAWA, MOCOCO]) {
        expect(signs(theirs(id, [FUWAWA.id, MOCOCO.id]))).toEqual([
          'overlap-names-host',
          'overlap-names-host',
        ]);
      }
    });

    it('never takes a solo video of one for the own video of the other', () => {
      expect(signs(theirs(FUWAWA.id, [FUWAWA.id]))).toEqual(['overlap-names-host', null]);
      expect(signs(theirs(MOCOCO.id, [MOCOCO.id]))).toEqual([null, 'overlap-names-host']);
    });

    it('still never uses who is stored on the video of anyone else', () => {
      const videos = theirs('koseki-bijou', ['koseki-bijou', FUWAWA.id, MOCOCO.id]);
      expect(signs(videos)).toEqual([null, null]);
    });
  });

  it('takes the strongest of several, in any order', () => {
    const videos = [own(), own({ id: 'b', title: 'A collab' }), own({ id: 'c', title: 'Kronii' })];
    for (const order of [videos, [...videos].reverse()]) {
      expect(sign(order)).toMatchObject({ reason: 'overlap-names-host', own: { id: 'c' } });
    }
  });
});
