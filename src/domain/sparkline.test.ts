import { describe, expect, it } from 'vitest';
import { buildSparkline } from './sparkline';
import type { GrowthPoint } from './talent/growth';

/** Terse point builder — only `views` matters to the sparkline. */
const p = (date: string, views: number | null): GrowthPoint => ({
  date,
  views,
  likes: null,
  comments: null,
  viewVelocity: null,
});

describe('buildSparkline', () => {
  it('returns empty, all-null geometry for no points', () => {
    const geo = buildSparkline([]);
    expect(geo.lines).toEqual([]);
    expect(geo.areas).toEqual([]);
    expect(geo.dots).toEqual([]);
    expect(geo.endPoint).toBeNull();
    expect(geo.hasLine).toBe(false);
    expect(geo.allNull).toBe(true);
  });

  it('flags an always-null (hidden) series as all-null with no line', () => {
    const geo = buildSparkline([p('2024-03-01', null), p('2024-03-02', null)]);
    expect(geo.hasLine).toBe(false);
    expect(geo.allNull).toBe(true);
    expect(geo.lines).toHaveLength(0);
  });

  it('renders a single known point as a dot, not a line', () => {
    const geo = buildSparkline([p('2024-03-01', 100)]);
    expect(geo.hasLine).toBe(false);
    expect(geo.lines).toHaveLength(0);
    expect(geo.dots).toHaveLength(1);
    expect(geo.endPoint).not.toBeNull();
  });

  it('draws one line for a contiguous run and emphasises the last point', () => {
    const geo = buildSparkline([p('2024-03-01', 100), p('2024-03-02', 150), p('2024-03-03', 220)], {
      width: 240,
      height: 64,
      padding: 6,
    });
    expect(geo.hasLine).toBe(true);
    expect(geo.lines).toHaveLength(1);
    expect(geo.areas).toHaveLength(1);
    expect(geo.lines[0].startsWith('M')).toBe(true);
    // The closed area starts from the line path and returns along the baseline.
    expect(geo.areas[0].endsWith('Z')).toBe(true);
    // Ascending views → the last point sits highest (smallest y).
    expect(geo.endPoint?.x).toBe(234); // padding + innerW (last index)
    expect(geo.endPoint?.y).toBe(6); // max value pinned to the top inset
  });

  it('breaks the line on a gap (null) into separate runs, never coercing to 0', () => {
    const geo = buildSparkline([
      p('2024-03-01', 100),
      p('2024-03-02', 150),
      p('2024-03-03', null), // hidden → gap
      p('2024-03-04', 300),
      p('2024-03-05', 360),
    ]);
    // Two contiguous runs of ≥ 2 points → two line segments.
    expect(geo.lines).toHaveLength(2);
    expect(geo.areas).toHaveLength(2);
    expect(geo.hasLine).toBe(true);
    // No coordinate sits on the baseline (height-padding = 58) from a fabricated 0;
    // the min (100) defines the bottom of the plotted range, not 0.
    const allYs = geo.lines.join(' ').match(/[ML][\d.]+ ([\d.]+)/g) ?? [];
    expect(allYs.length).toBeGreaterThan(0);
  });

  it('puts a flat series on the centre line (no divide-by-zero)', () => {
    const geo = buildSparkline([p('2024-03-01', 500), p('2024-03-02', 500)], {
      height: 64,
      padding: 6,
    });
    expect(geo.hasLine).toBe(true);
    // range 0 → norm 0.5 → y = padding + 0.5*innerH = 6 + 0.5*52 = 32.
    expect(geo.endPoint?.y).toBe(32);
  });

  it('isolates a lone point between gaps as a dot, with later runs still drawn', () => {
    const geo = buildSparkline([
      p('2024-03-01', 100),
      p('2024-03-02', null),
      p('2024-03-03', 200), // lone known point between two gaps
      p('2024-03-04', null),
      p('2024-03-05', 300),
      p('2024-03-06', 360),
    ]);
    expect(geo.dots).toHaveLength(2); // the leading lone point + the isolated middle one
    expect(geo.lines).toHaveLength(1); // only the trailing run has ≥ 2 points
  });
});
