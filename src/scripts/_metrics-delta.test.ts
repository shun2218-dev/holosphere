import { describe, expect, it } from 'vitest';

import { type Counts, statsChanged } from './_metrics-delta';

describe('statsChanged (delta-on-change predicate)', () => {
  const base: Counts = { viewCount: 100, likeCount: 10, commentCount: 5 };

  it('treats a missing prior snapshot (new video) as changed', () => {
    expect(statsChanged(undefined, base)).toBe(true);
  });

  it('is false when every count is identical', () => {
    expect(statsChanged(base, { ...base })).toBe(false);
  });

  it('detects a view-count change', () => {
    expect(statsChanged(base, { ...base, viewCount: 101 })).toBe(true);
  });

  it('detects a like-count change', () => {
    expect(statsChanged(base, { ...base, likeCount: 11 })).toBe(true);
  });

  it('detects a comment-count change', () => {
    expect(statsChanged(base, { ...base, commentCount: 6 })).toBe(true);
  });

  it('treats null vs null (hidden count, still hidden) as unchanged', () => {
    const hidden: Counts = { viewCount: 100, likeCount: null, commentCount: null };
    expect(statsChanged(hidden, { ...hidden })).toBe(false);
  });

  it('treats null -> number (a hidden count un-hidden) as changed', () => {
    expect(
      statsChanged(
        { viewCount: 100, likeCount: null, commentCount: 5 },
        { viewCount: 100, likeCount: 10, commentCount: 5 },
      ),
    ).toBe(true);
  });

  it('treats number -> null (a count newly hidden) as changed', () => {
    expect(
      statsChanged(
        { viewCount: 100, likeCount: 10, commentCount: 5 },
        { viewCount: 100, likeCount: null, commentCount: 5 },
      ),
    ).toBe(true);
  });

  it('does not confuse a real 0 with a hidden null', () => {
    expect(
      statsChanged(
        { viewCount: 0, likeCount: 0, commentCount: 0 },
        { viewCount: 0, likeCount: null, commentCount: 0 },
      ),
    ).toBe(true);
  });
});
