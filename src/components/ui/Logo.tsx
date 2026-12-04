import { MARK_BAR_RADIUS, MARK_BAR_WIDTH, MARK_BARS, MARK_COLOR, MARK_VIEWBOX } from '@/brand/mark';
import { cn } from '@/utils/cn';

export interface LogoMarkProps {
  /**
   * Size classes (e.g. `size-8`). They replace the default `em` size rather than
   * joining it, because `cn` does not resolve conflicting utilities.
   */
  sizeClassName?: string;
}

/**
 * The mark alone (#439): the wave bars that make a sphere. Decorative — whatever
 * holds it names the site. By default it is 1.55em square, the height of the
 * wordmark's line in the lockup, so it follows the text around it.
 */
export function LogoMark({ sizeClassName = 'h-[1.55em] w-[1.55em]' }: LogoMarkProps) {
  return (
    <svg
      viewBox={`0 0 ${MARK_VIEWBOX} ${MARK_VIEWBOX}`}
      aria-hidden="true"
      focusable="false"
      className={cn('shrink-0', sizeClassName)}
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
   * On a screen under 360px wide, show the mark only. The header needs it: at
   * 320px the full lockup leaves no room for the nav links beside it. The
   * wordmark stays in the accessibility tree.
   */
  markOnlyWhenNarrow?: boolean;
  /** Allow `data-*` passthrough (e.g. `data-testid`). */
  [dataAttribute: `data-${string}`]: string | number | boolean | undefined;
}

/**
 * The HoloSphere lockup: the {@link LogoMark} and the wordmark. "Holo" is Light and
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
        className={cn('whitespace-nowrap', markOnlyWhenNarrow && 'max-[359px]:sr-only')}
      >
        <span className="font-light">Holo</span>
        <span className="font-medium">Sphere</span>
      </span>
    </span>
  );
}
