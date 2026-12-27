import { describe, expect, it } from 'vitest';

import { TALENTS } from './hololive';
import {
  channelHostOf,
  channelIdOf,
  isOwnVideo,
  SHARED_CHANNEL,
  SHARED_CHANNEL_VIDEOS,
  sharedVideoCredits,
  sharedVideoOwners,
} from './shared-channel';

const [FUWAWA, MOCOCO] = SHARED_CHANNEL.owners;
const BOTH = [FUWAWA, MOCOCO];
const ownersOfTitle = (title: string) => sharedVideoOwners({ id: 'not-listed', title });

describe('SHARED_CHANNEL', () => {
  it('matches the roster, where only the first owner has the channel', () => {
    const channelOf = (id: string) => TALENTS.find((talent) => talent.id === id)?.youtubeChannelId;
    expect(channelOf(FUWAWA)).toBe(SHARED_CHANNEL.channelId);
    expect(TALENTS.some(({ id }) => id === MOCOCO)).toBe(true);
    expect(channelOf(MOCOCO)).toBeUndefined();
  });

  it('lists videos by YouTube id', () => {
    for (const id of Object.keys(SHARED_CHANNEL_VIDEOS)) expect(id).toMatch(/^[\w-]{11}$/);
  });
});

describe('sharedVideoOwners', () => {
  it.each([
    ['【RISE OF THE RŌNIN】sharpening my BAUshido blade🐾🩵 【FUWAWA SOLO】', FUWAWA],
    ['【SOME GAME】fluffy adventure 🐾【MOCOCO SOLO】', MOCOCO],
    ['【SOME GAME】fluffy adventure 🐾【MOCOCO SOLO｜告知あり】', MOCOCO],
    ['【MV】キュートなカノジョ／CUTE NA KANOJO - FUWAWA ver. (Cover)【FUWAMOCO】', FUWAWA],
    ['【MV】キュートなカノジョ／CUTE NA KANOJO - MOCOCO ver. (Cover)【FUWAMOCO】', MOCOCO],
  ])('gives a clearly marked solo video to one talent: %s', (title, owner) => {
    expect(ownersOfTitle(title)).toEqual([owner]);
  });

  it.each([
    ['POV', '【ENIGMATIC RECOLLECTION】where does this fluffy journey begin【FUWAWA POV】'],
    ['POV', '【ENIGMATIC RECOLLECTION】where does this fluffy journey begin【MOCOCO POV】'],
    ['a birthday', '【BIRTHDAY】happy birthday mococo!!【FUWAMOCO】'],
    ['an announcement', '【お知らせ】モココからのお知らせ【FUWAMOCO】'],
    ['a watchalong', '【FUBUKI SOLO CONCERT WATCHALONG】lets cheer together【FUWAMOCO】'],
    ['a watchalong of their own', '【FUWAWA SOLO CONCERT WATCHALONG】cheer together【FUWAMOCO】'],
    ['a title without names', 'good morning ruffians!'],
    ['both marks', '【FUWAWA SOLO】【MOCOCO SOLO】'],
    ['the song by both', '【MV】キュートなカノジョ／CUTE NA KANOJO (Cover)【FUWAMOCO】'],
  ])('leaves %s with both: %s', (_, title) => {
    expect(ownersOfTitle(title)).toEqual(BOTH);
  });

  it('puts the hand-kept list before the title', () => {
    expect(sharedVideoOwners({ id: 'xuvZmeVhqY4', title: '【FUWAWA SOLO】' })).toEqual([MOCOCO]);
  });

  it('gives Fuwawa’s first solo karaoke to Fuwawa, though its title has no mark', () => {
    const title =
      "【ROCK N' RAWR PARTY】fuwawa's 1st time solo singin' + announcement🐾【FUWAMOCO｜告知あり】";
    expect(ownersOfTitle(title)).toEqual(BOTH);
    expect(
      sharedVideoCredits({ id: 'UrLISw5iDWU', title, hostId: FUWAWA, participantIds: BOTH }),
    ).toEqual({ hostId: FUWAWA, participantIds: [FUWAWA], kind: 'solo' });
  });

  it.each([
    [
      'PCYUtMzwJeo',
      "【TOUHOU: MOUNTAIN OF FAITH】i'm not ⑨, i'm fuwawa 🐾 #shorts 【FUWAWA SOLO 縦型配信 VERTICAL 東方風神録】",
    ],
    [
      'rXgdxfyLUd0',
      '【DOGS ORGANIZED NEATLY】dog here, dog there, dogs everywhere 🐾 #shorts 【FUWAWA SOLO 縦型配信 VERTICAL】',
    ],
  ])('gives %s to Fuwawa, though the mark has a note without a bar', (id, title) => {
    expect(ownersOfTitle(title)).toEqual(BOTH);
    expect(sharedVideoOwners({ id, title })).toEqual([FUWAWA]);
  });

  it('is not fooled by ids that are names of object properties', () => {
    expect(sharedVideoOwners({ id: 'constructor', title: 'x' })).toEqual(BOTH);
  });
});

describe('sharedVideoCredits', () => {
  const video = { id: 'v', title: 'x', hostId: FUWAWA as string, participantIds: [FUWAWA] };

  it('adds the other owner to a video of both', () => {
    expect(sharedVideoCredits(video)).toEqual({
      hostId: FUWAWA,
      participantIds: BOTH,
      kind: 'collab',
    });
  });

  it('moves a solo video to its talent, and drops the other one', () => {
    expect(
      sharedVideoCredits({ ...video, title: '【MOCOCO SOLO】', participantIds: BOTH }),
    ).toEqual({ hostId: MOCOCO, participantIds: [MOCOCO], kind: 'solo' });
  });

  it('keeps guests, so a solo mark on a collab leaves a collab', () => {
    expect(
      sharedVideoCredits({
        ...video,
        title: '【FUWAWA SOLO】',
        participantIds: [...BOTH, 'koseki-bijou'],
      }),
    ).toEqual({ hostId: FUWAWA, participantIds: [FUWAWA, 'koseki-bijou'], kind: 'collab' });
  });

  it('gives the same answer when run on its own result', () => {
    for (const title of ['x', '【FUWAWA SOLO】', '【MOCOCO SOLO】']) {
      const once = sharedVideoCredits({ ...video, title });
      expect(once && sharedVideoCredits({ ...video, title, ...once })).toEqual(once);
    }
  });

  it('leaves the videos of other channels alone, even with both on them', () => {
    expect(
      sharedVideoCredits({
        id: 'v',
        title: '【MOCOCO SOLO】',
        hostId: 'nerissa-ravencroft',
        participantIds: ['nerissa-ravencroft', FUWAWA, MOCOCO],
      }),
    ).toBeNull();
  });
});

describe('whose own a video is', () => {
  const own = (hostId: string, participantIds: string[]) =>
    [FUWAWA, MOCOCO, 'miko'].filter((id) => isOwnVideo({ hostId, participantIds }, id));

  it('is both owners’ only when both are on it', () => {
    expect(own(FUWAWA, BOTH)).toEqual(BOTH);
    expect(own(FUWAWA, [FUWAWA, 'miko'])).toEqual([FUWAWA]);
    expect(own(MOCOCO, [MOCOCO])).toEqual([MOCOCO]);
    expect(own('miko', ['miko', ...BOTH])).toEqual(['miko']);
  });

  it('has one channel for both', () => {
    expect(channelHostOf(MOCOCO)).toBe(FUWAWA);
    expect(channelHostOf('miko')).toBe('miko');
    expect(channelIdOf({ id: MOCOCO })).toBe(SHARED_CHANNEL.channelId);
    expect(channelIdOf({ id: 'miko', youtubeChannelId: null })).toBeNull();
  });
});
