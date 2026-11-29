import { buildSparkline } from '@/domain/sparkline';
import type { GrowthPoint } from '@/domain/talent/growth';

const SPARK_W = 96;
const SPARK_H = 28;

/** Adapt a bounded view-count series to the sparkline builder's `GrowthPoint` input. */
function sparkToPoints(spark: readonly (number | null)[]): GrowthPoint[] {
  return spark.map((views, i) => ({
    date: String(i),
    views,
    likes: null,
    comments: null,
    viewVelocity: null,
  }));
}

export interface SparklineGradientProps {
  /** Referenced by every row's sparkline in the same board — one def, no duplicate ids. */
  id: string;
  /** Board accent color (hex). */
  accent: string;
}

/** The off-screen `<defs>` block a board renders once, above its rows. */
export function SparklineGradient({ id, accent }: SparklineGradientProps) {
  return (
    <svg width="0" height="0" aria-hidden="true" className="absolute">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={accent} stopOpacity="0.35" />
          <stop offset="100%" stopColor={accent} stopOpacity="0" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export interface TrendSparklineProps {
  /** Bounded recent view-count series; a `null` reading renders as a gap. */
  spark: readonly (number | null)[];
  ariaLabel: string;
  /** Id of the {@link SparklineGradient} rendered by the owning board. */
  gradientId: string;
  accent: string;
  testId: string;
}

/**
 * A video's inline trend sparkline — zero-JS, built from the shared pure
 * geometry builder.
 *
 * `NowRising` and `Comeback` had byte-identical copies of this (only the
 * test-id and accent differed), so a fix to one silently left the other behind.
 *
 * Returns `null` below two known points: with a single reading there is no
 * trend to draw, and the row's rate text already carries the signal.
 */
export function TrendSparkline({
  spark,
  ariaLabel,
  gradientId,
  accent,
  testId,
}: TrendSparklineProps) {
  const geo = buildSparkline(sparkToPoints(spark), { width: SPARK_W, height: SPARK_H });
  if (!geo.hasLine) return null;

  return (
    <svg
      role="img"
      aria-label={ariaLabel}
      viewBox={`0 0 ${geo.width} ${geo.height}`}
      preserveAspectRatio="none"
      className="h-7 w-24 shrink-0"
      data-testid={testId}
    >
      {geo.areas.map((d) => (
        <path key={`a-${d}`} d={d} fill={`url(#${gradientId})`} stroke="none" />
      ))}
      {geo.lines.map((d) => (
        <path
          key={`l-${d}`}
          d={d}
          fill="none"
          stroke={accent}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      ))}
      {geo.endPoint && (
        <circle cx={geo.endPoint.x} cy={geo.endPoint.y} r={3} fill={accent} stroke="#0b1226" />
      )}
    </svg>
  );
}
