import { describe, expect, it } from 'vitest';

import { SHARED_CHANNEL } from '@/data/shared-channel';

import { channelHostsOf, uploaderHostId } from './uploader';

const [FUWAWA, MOCOCO] = SHARED_CHANNEL.owners;
const fuwawa = { id: FUWAWA, youtubeChannelId: SHARED_CHANNEL.channelId };
const mococo = { id: MOCOCO, youtubeChannelId: null };
const flare = { id: 'flare', youtubeChannelId: 'UC-flare' };

describe('channelHostsOf', () => {
  it('leaves out talents without a channel', () => {
    expect([...channelHostsOf([flare, { id: 'new', youtubeChannelId: null }])]).toEqual([
      ['UC-flare', 'flare'],
    ]);
  });

  it.each([
    [[fuwawa, mococo]],
    [[mococo, fuwawa]],
  ])('gives the shared channel one host, in any roster order', (...[roster]) => {
    expect([...channelHostsOf(roster)]).toEqual([[SHARED_CHANNEL.channelId, FUWAWA]]);
  });

  it('leaves out the shared channel while the roster lacks one of the two', () => {
    expect(channelHostsOf([fuwawa, flare]).has(SHARED_CHANNEL.channelId)).toBe(false);
  });
});

describe('uploaderHostId', () => {
  const source = { channelId: 'UC-source', hostId: 'explicit' };
  const hosts = channelHostsOf([flare]);

  it("keeps the source's host for its own videos, even if it isn't in the roster", () => {
    expect(uploaderHostId({ channelId: 'UC-source' }, source, hosts)).toBe('explicit');
  });

  it("gives another talent's video to that talent, and an unknown channel's to nobody", () => {
    expect(uploaderHostId({ channelId: 'UC-flare' }, source, hosts)).toBe('flare');
    expect(uploaderHostId({ channelId: 'UC-else' }, source, hosts)).toBeNull();
  });
});
