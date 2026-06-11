import { describe, expect, it } from 'vitest';

import { collectTags } from './timeline';
import { packTimelineStreams, unpackTimelineStreams } from './timeline-wire';

const streams = [
  { startedAt: '2024-03-04T11:00:00.000Z', kind: 'collab' as const, tags: ['game', 'Minecraft'] },
  { startedAt: '2024-03-05T20:30:00.000Z', kind: 'solo' as const, tags: ['singing_stream'] },
  { startedAt: '2025-01-01T00:00:00.000Z', kind: 'solo' as const, tags: [] },
];

describe('packTimelineStreams / unpackTimelineStreams', () => {
  it('round-trips startedAt (minute precision), kind, and tags', () => {
    const unpacked = unpackTimelineStreams(packTimelineStreams(streams));
    expect(unpacked).toEqual(streams);
  });

  it('shares tags through the index table instead of repeating strings', () => {
    const many = Array.from({ length: 50 }, (_, i) => ({
      startedAt: `2024-06-${String((i % 28) + 1).padStart(2, '0')}T12:00:00.000Z`,
      kind: 'solo' as const,
      tags: ['game', 'Minecraft'],
    }));
    const wire = packTimelineStreams(many);
    // Code-point order ('M' < 'g') — deterministic across runtime locales.
    expect(wire.tags).toEqual(['Minecraft', 'game']);
    // Every row carries indices, not strings.
    expect(wire.rows).toHaveLength(50);
    for (const row of wire.rows)
      expect(row.slice(2).every((v) => typeof v === 'number')).toBe(true);
  });

  it('keeps the tag table consistent with collectTags on the unpacked rows', () => {
    const wire = packTimelineStreams(streams);
    expect(collectTags(unpackTimelineStreams(wire))).toEqual(
      wire.tags.filter((t) => streams.some((s) => s.tags.includes(t))),
    );
  });

  it('drops rows with an unparseable startedAt', () => {
    const wire = packTimelineStreams([
      ...streams,
      { startedAt: 'not-a-date', kind: 'solo' as const, tags: ['game'] },
    ]);
    expect(wire.rows).toHaveLength(streams.length);
  });

  it('sub-minute precision is rounded, not truncated', () => {
    const wire = packTimelineStreams([
      { startedAt: '2024-03-04T11:00:40.000Z', kind: 'solo', tags: [] },
    ]);
    const [row] = wire.rows;
    expect(new Date(row[0] * 60_000).toISOString()).toBe('2024-03-04T11:01:00.000Z');
  });
});
