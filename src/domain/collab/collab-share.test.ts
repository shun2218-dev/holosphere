import { describe, expect, it } from 'vitest';

import type { StreamKind } from '../types';
import { buildCollabShare } from './collab-share';

const stream = (startedAt: string, kind: StreamKind) => ({ startedAt, kind });

describe('buildCollabShare', () => {
  it('counts each year’s streams and collabs, oldest first', () => {
    const result = buildCollabShare([
      stream('2025-03-01T10:00:00Z', 'collab'),
      stream('2024-05-01T10:00:00Z', 'solo'),
      stream('2025-04-01T10:00:00Z', 'solo'),
      stream('2024-06-01T10:00:00Z', 'collab'),
      stream('2025-05-01T10:00:00Z', 'solo'),
      stream('2025-06-01T10:00:00Z', 'solo'),
    ]);
    expect(result.years).toEqual([
      { year: 2024, streams: 2, collabs: 1, share: 0.5 },
      { year: 2025, streams: 4, collabs: 1, share: 0.25 },
    ]);
  });

  it('uses the year in Japan', () => {
    // 2024-12-31 16:00 UTC is 2025-01-01 01:00 in Japan.
    const result = buildCollabShare([stream('2024-12-31T16:00:00Z', 'collab')]);
    expect(result.years.map((y) => y.year)).toEqual([2025]);
  });

  it('keeps the newest start, whatever the order', () => {
    const result = buildCollabShare([
      stream('2026-12-03T10:00:00Z', 'solo'),
      stream('2026-01-01T10:00:00Z', 'solo'),
    ]);
    expect(result.latest).toBe('2026-12-03T10:00:00Z');
  });

  it('leaves out years with no streams, and skips unreadable dates', () => {
    const result = buildCollabShare([
      stream('2020-01-01T10:00:00Z', 'solo'),
      stream('not a date', 'collab'),
      stream('2022-01-01T10:00:00Z', 'collab'),
    ]);
    expect(result.years.map((y) => [y.year, y.share])).toEqual([
      [2020, 0],
      [2022, 1],
    ]);
  });

  it('is empty with no streams', () => {
    expect(buildCollabShare([])).toEqual({ years: [], latest: null });
  });
});
