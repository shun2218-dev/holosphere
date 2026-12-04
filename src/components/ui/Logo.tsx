import { MARK_BAR_RADIUS, MARK_BAR_WIDTH, MARK_BARS, MARK_COLOR, MARK_VIEWBOX } from '@/brand/mark';
import { cn } from '@/utils/cn';

/**
 * The mark alone (#439): the wave bars that make a sphere. Decorative — the lockup
 * names the site. It is 1.55em square, the height of the wordmark's line, so it
 * follows the lockup's text size.
 */
function LogoMark() {
  return (
    <svg
      viewBox={`0 0 ${MARK_VIEWBOX} ${MARK_VIEWBOX}`}
      aria-hidden="true"
      focusable="false"
      className="h-[1.55em] w-[1.55em] shrink-0"
    >
      {MARK_BARS.map((bar) => (
        <rect
          key={bar.x}
          x={bar.x}
          y={bar.y}
          width={MARK_BAR_WIDTH}
          height={bar.height}
          rx={MARK_BAR_RADIUS}
          fill={MARK_COLOR}
        />
      ))}
    </svg>
  );
}

export interface LogoProps {
  className?: string;
  /**
   * On a screen narrower than 360px, show the mark only (from 360px up, the
   * whole lockup). The header needs it: at
   * 320px the full lockup leaves no room for the nav links beside it. The
   * wordmark stays in the accessibility tree.
   */
  markOnlyWhenNarrow?: boolean;
  /** Allow `data-*` passthrough (e.g. `data-testid`). */
  [dataAttribute: `data-${string}`]: string | number | boolean | undefined;
}

/**
 * The HoloSphere lockup: the mark and the wordmark. "Holo" is Light and
 * "Sphere" Medium, so the part shared with the official name stays quiet and the
 * site's own name leads. The mark keeps its colour on a talent's page; only the
 * accent follows the talent. Set the size with a `text-*` class.
 */
export function Logo({ className, markOnlyWhenNarrow = false, ...rest }: LogoProps) {
  return (
    <span
      className={cn('inline-flex items-center gap-[0.45em] text-ink leading-none', className)}
      {...rest}
    >
      <LogoMark />
      <span
        data-wordmark
        className={cn('whitespace-nowrap', markOnlyWhenNarrow && 'max-[360px]:sr-only')}
      >
        <span className="font-light">Holo</span>
        <span className="font-medium">Sphere</span>
      </span>
    </span>
  );
}
