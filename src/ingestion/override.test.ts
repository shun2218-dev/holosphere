import { describe, expect, it } from 'vitest';

import { streamIngestSchema } from '@/app/api/ingest/schema';

import { SHARED_CHANNEL } from '@/data/shared-channel';

import { assertHostUploaded, buildOverrideCandidate } from './override';
import type { VideoDetails } from './youtube';

const rosterIds = new Set(['koyori', 'pekora']);

const video: VideoDetails = {
  id: '4R4Yizem9O0',
  title: '【Minecraft】quarantined stream',
  description: 'whatever tripped the safety filter',
  channelId: 'UC-host',
  channelTitle: 'Hakui Koyori Ch.',
  startedAt: '2022-03-26T11:00:00Z',
  durationMin: 123,
};

describe('buildOverrideCandidate', () => {
  it('builds a host-only solo candidate with operator-supplied tags — no Gemini involved', () => {
    const candidate = buildOverrideCandidate(video, 'koyori', ['game', 'Minecraft'], rosterIds);

    expect(candidate).toMatchObject({
      id: '4R4Yizem9O0',
      hostId: 'koyori',
      participantIds: ['koyori'],
      kind: 'solo',
      tags: ['game', 'Minecraft'],
      durationMin: 123,
    });
  });

  it('produces a candidate that passes the shared ingest schema', () => {
    const parsed = streamIngestSchema.safeParse(
      buildOverrideCandidate(video, 'koyori', ['game'], rosterIds),
    );
    expect(parsed.success).toBe(true);
  });

  it('works with no tags at all (deterministic fields only)', () => {
    const candidate = buildOverrideCandidate(video, 'koyori', [], rosterIds);
    expect(candidate.tags).toEqual([]);
    expect(streamIngestSchema.safeParse(candidate).success).toBe(true);
  });
});

describe('assertHostUploaded (#583)', () => {
  const [FUWAWA, MOCOCO] = SHARED_CHANNEL.owners;
  const hosts = new Map([
    ['UC-host', 'koyori'],
    [SHARED_CHANNEL.channelId, FUWAWA],
  ]);

  it("accepts the uploader, and either talent on the two's channel", () => {
    expect(() => assertHostUploaded(video, 'koyori', hosts)).not.toThrow();
    const shared = { ...video, channelId: SHARED_CHANNEL.channelId };
    expect(() => assertHostUploaded(shared, FUWAWA, hosts)).not.toThrow();
    expect(() => assertHostUploaded(shared, MOCOCO, hosts)).not.toThrow();
  });

  it('names the right host, and refuses a channel outside the roster', () => {
    expect(() => assertHostUploaded(video, 'pekora', hosts)).toThrow('Use --host koyori');
    expect(() => assertHostUploaded({ ...video, channelId: 'UC-x' }, 'koyori', hosts)).toThrow(
      'not in the roster',
    );
  });
});
