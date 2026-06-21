import { describe, expect, it } from 'vitest';

import { type ChannelCounts, channelStatsChanged } from './_channel-metrics-delta';

describe('channelStatsChanged (channel delta-on-change predicate)', () => {
  const base: ChannelCounts = { viewCount: 5_000_000, subscriberCount: 120_000, videoCount: 850 };

  it('treats a missing prior row (never-swept channel) as changed', () => {
    expect(channelStatsChanged(undefined, base)).toBe(true);
  });

  it('is false when every count is identical', () => {
    expect(channelStatsChanged(base, { ...base })).toBe(false);
  });

  it('detects a view-count change', () => {
    expect(channelStatsChanged(base, { ...base, viewCount: 5_000_001 })).toBe(true);
  });

  it('detects a subscriber-count change', () => {
    expect(channelStatsChanged(base, { ...base, subscriberCount: 121_000 })).toBe(true);
  });

  it('detects a video-count change', () => {
    expect(channelStatsChanged(base, { ...base, videoCount: 851 })).toBe(true);
  });

  it('treats null vs null (hidden subscribers, still hidden) as unchanged', () => {
    const hidden: ChannelCounts = { viewCount: 5_000_000, subscriberCount: null, videoCount: 850 };
    expect(channelStatsChanged(hidden, { ...hidden })).toBe(false);
  });

  it('treats null -> number (subscribers un-hidden) as changed', () => {
    expect(
      channelStatsChanged(
        { viewCount: 5_000_000, subscriberCount: null, videoCount: 850 },
        { viewCount: 5_000_000, subscriberCount: 120_000, videoCount: 850 },
      ),
    ).toBe(true);
  });

  it('treats number -> null (subscribers newly hidden) as changed', () => {
    expect(
      channelStatsChanged(
        { viewCount: 5_000_000, subscriberCount: 120_000, videoCount: 850 },
        { viewCount: 5_000_000, subscriberCount: null, videoCount: 850 },
      ),
    ).toBe(true);
  });

  it('does not confuse a real 0 (brand-new channel) with a hidden null', () => {
    expect(
      channelStatsChanged(
        { viewCount: 0, subscriberCount: 0, videoCount: 0 },
        { viewCount: 0, subscriberCount: null, videoCount: 0 },
      ),
    ).toBe(true);
  });
});
