import { describe, expect, it } from 'vitest';

import {
  computeMilestones,
  GAME_STREAM_THRESHOLDS,
  MAJOR_GAME_TAGS,
  type MilestoneStream,
  MOST_VIEWED_STREAM,
  NTH_GAME_STREAM,
  normalizeTag,
  ordinal,
} from './_milestones';

/** Build a `MilestoneStream` tersely; `startedAt` accepts an ISO string. */
function stream(
  id: string,
  opts: { views?: number | null; tags?: string[]; at?: string } = {},
): MilestoneStream {
  return {
    id,
    startedAt: new Date(opts.at ?? '2024-01-01T00:00:00Z'),
    tags: opts.tags ?? [],
    viewCount: opts.views ?? null,
  };
}

/** Make `n` streams tagged with `game`, dated `day` apart so order is well-defined. */
function gameStreams(game: string, n: number, prefix = 's'): MilestoneStream[] {
  return Array.from({ length: n }, (_, i) =>
    // 2024-01-01 + i days; zero-padded so lexical id order matches chronological order.
    stream(`${prefix}${String(i).padStart(4, '0')}`, {
      tags: [game],
      at: new Date(Date.UTC(2024, 0, 1 + i)).toISOString(),
    }),
  );
}

describe('ordinal', () => {
  it('uses the right suffix for the common cases and the 11–13 exception', () => {
    expect(ordinal(1)).toBe('1st');
    expect(ordinal(2)).toBe('2nd');
    expect(ordinal(3)).toBe('3rd');
    expect(ordinal(4)).toBe('4th');
    expect(ordinal(11)).toBe('11th');
    expect(ordinal(12)).toBe('12th');
    expect(ordinal(13)).toBe('13th');
    expect(ordinal(21)).toBe('21st');
    expect(ordinal(100)).toBe('100th');
    expect(ordinal(300)).toBe('300th');
  });

  it('renders every shipped threshold as a clean "-th" ordinal', () => {
    for (const t of GAME_STREAM_THRESHOLDS) expect(ordinal(t).endsWith('th')).toBe(true);
  });
});

describe('MAJOR_GAME_TAGS', () => {
  it('contains specific games but not the generic category tag', () => {
    expect(MAJOR_GAME_TAGS.has('Minecraft')).toBe(true);
    expect(MAJOR_GAME_TAGS.has('Apex Legends')).toBe(true);
    expect(MAJOR_GAME_TAGS.has('game')).toBe(false); // generic category, not a game
    expect(MAJOR_GAME_TAGS.has('chatting')).toBe(false);
  });

  it('is stored NFKC-normalized so width/compatibility variants match', () => {
    // Full-width "Ｍｉｎｅｃｒａｆｔ" folds to the stored ASCII entry.
    expect(MAJOR_GAME_TAGS.has(normalizeTag('Ｍｉｎｅｃｒａｆｔ'))).toBe(true);
  });
});

describe('most-viewed-stream milestone', () => {
  it('picks the absolute highest view count', () => {
    const milestones = computeMilestones([
      stream('a', { views: 100 }),
      stream('b', { views: 5000 }),
      stream('c', { views: 999 }),
    ]);
    const mv = milestones.find((m) => m.kind === MOST_VIEWED_STREAM);
    expect(mv).toBeDefined();
    expect(mv?.streamId).toBe('b');
    expect(mv?.value).toBe(5000);
  });

  it('excludes hidden/absent view counts — never coerces null to 0', () => {
    // 'a' has a real, low count; 'b' is hidden (null). 'a' must win, not 'b'.
    const milestones = computeMilestones([stream('a', { views: 3 }), stream('b', { views: null })]);
    const mv = milestones.find((m) => m.kind === MOST_VIEWED_STREAM);
    expect(mv?.streamId).toBe('a');
    expect(mv?.value).toBe(3);
  });

  it('emits no most-viewed row when every stream has a hidden count', () => {
    const milestones = computeMilestones([
      stream('a', { views: null }),
      stream('b', { views: null }),
    ]);
    expect(milestones.find((m) => m.kind === MOST_VIEWED_STREAM)).toBeUndefined();
  });

  it('breaks view ties deterministically (earlier start, then id)', () => {
    const milestones = computeMilestones([
      stream('z', { views: 42, at: '2024-05-01T00:00:00Z' }),
      stream('a', { views: 42, at: '2024-03-01T00:00:00Z' }), // earlier → wins
      stream('m', { views: 42, at: '2024-05-01T00:00:00Z' }),
    ]);
    expect(milestones.find((m) => m.kind === MOST_VIEWED_STREAM)?.streamId).toBe('a');
  });
});

describe('nth-game-stream milestone', () => {
  it('reports the highest threshold crossed and the achieving (Nth) stream', () => {
    const streams = gameStreams('Minecraft', 120); // crosses 10/25/50/100, not 200
    const ng = computeMilestones(streams).find((m) => m.kind === NTH_GAME_STREAM);
    expect(ng).toBeDefined();
    expect(ng?.value).toBe(100);
    expect(ng?.label).toBe('100th Minecraft stream');
    // The achiever is the 100th stream chronologically → index 99 → s0099.
    expect(ng?.streamId).toBe('s0099');
    expect(ng?.achievedAt).toEqual(new Date(Date.UTC(2024, 0, 100)));
  });

  it('produces nothing below the smallest threshold', () => {
    const ng = computeMilestones(gameStreams('Minecraft', 9)).find(
      (m) => m.kind === NTH_GAME_STREAM,
    );
    expect(ng).toBeUndefined();
  });

  it('ignores the generic "game" tag and other non-game tags', () => {
    const streams = Array.from({ length: 30 }, (_, i) =>
      stream(`g${i}`, {
        tags: ['game', 'chatting'],
        at: new Date(Date.UTC(2024, 0, 1 + i)).toISOString(),
      }),
    );
    expect(computeMilestones(streams).find((m) => m.kind === NTH_GAME_STREAM)).toBeUndefined();
  });

  it('counts a game once even if a stream is tagged with it twice', () => {
    const streams = Array.from({ length: 10 }, (_, i) =>
      stream(`d${i}`, { tags: ['Minecraft', 'Minecraft'] }),
    );
    // 10 streams, each counted once → exactly the 10th-stream threshold.
    const ng = computeMilestones(streams).find((m) => m.kind === NTH_GAME_STREAM);
    expect(ng?.value).toBe(10);
  });

  it('counts a game stored under an older spelling toward the canonical game (#383)', () => {
    // 6 × 「マイクラ」 + 4 × Minecraft, written before / after the alias → the 10th stream.
    const streams = [...gameStreams('マイクラ', 6, 'a'), ...gameStreams('Minecraft', 4, 'b')];
    const ng = computeMilestones(streams).find((m) => m.kind === NTH_GAME_STREAM);
    expect(ng?.value).toBe(10);
    expect(ng?.label).toBe('10th Minecraft stream');
  });

  it('picks the highest-threshold game as the single headline (Apex 300 > Minecraft 100)', () => {
    const ng = computeMilestones([
      ...gameStreams('Minecraft', 120, 'm'),
      ...gameStreams('Apex Legends', 300, 'a'),
    ]).find((m) => m.kind === NTH_GAME_STREAM);
    expect(ng?.value).toBe(300);
    expect(ng?.label).toBe('300th Apex Legends stream');
  });

  it('breaks an equal-threshold tie toward the more-played game', () => {
    // Both cross 100; Apex has more total streams → it wins the headline.
    const ng = computeMilestones([
      ...gameStreams('Minecraft', 105, 'm'),
      ...gameStreams('Apex Legends', 148, 'a'),
    ]).find((m) => m.kind === NTH_GAME_STREAM);
    expect(ng?.label).toBe('100th Apex Legends stream');
  });
});

describe('computeMilestones (combined, deterministic, idempotent)', () => {
  it('returns both kinds when both qualify', () => {
    const streams = [
      ...gameStreams('Minecraft', 50, 'm').map((s, i) => ({ ...s, viewCount: 1000 + i })),
      stream('big', { views: 9_000_000, tags: ['Minecraft'], at: '2024-06-01T00:00:00Z' }),
    ];
    const kinds = computeMilestones(streams)
      .map((m) => m.kind)
      .sort();
    expect(kinds).toEqual([MOST_VIEWED_STREAM, NTH_GAME_STREAM].sort());
  });

  it('is order-independent: shuffling the input yields identical milestones', () => {
    const base = [
      ...gameStreams('Minecraft', 60, 'm'),
      stream('v', { views: 12345, at: '2024-09-09T00:00:00Z' }),
    ];
    const shuffled = [...base].reverse();
    expect(computeMilestones(shuffled)).toEqual(computeMilestones(base));
  });

  it('emits no milestones for a talent with no counted streams and no major game', () => {
    expect(computeMilestones([stream('x', { tags: ['chatting'] })])).toEqual([]);
  });
});
