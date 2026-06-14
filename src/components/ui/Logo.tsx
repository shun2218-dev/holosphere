import { cn } from '@/utils/cn';

/** The brand name — the wordmark text and the default accessible label. */
const BRAND_NAME = 'HoloSphere';

export interface LogoProps {
  /** Classes for the wrapper. Set the font size here — the mark scales with it. */
  className?: string;
  /** Override the mark's size/classes (defaults to `1.4em`, tracking the font). */
  markClassName?: string;
  /** Render the `HoloSphere` wordmark beside the mark. Default `true`. */
  showWordmark?: boolean;
  /** Accessible label used when the wordmark is hidden (mark-only usage). */
  title?: string;
  /** Allow `data-*` passthrough (e.g. `data-testid`). */
  [dataAttribute: `data-${string}`]: string | number | boolean | undefined;
}

/**
 * Pure-SVG brand mark: a sphere with an orbiting satellite — the same
 * "collaboration orbit" motif the homepage hero is built around. The sphere
 * follows `currentColor` (white in the dark header) while the orbit + satellite
 * carry the brand fuchsia, mirroring the `Holo`/`Sphere` wordmark split.
 *
 * Decorative when paired with the wordmark (the text is the accessible name);
 * otherwise it exposes `role="img"` + a `<title>` so the mark stands alone.
 */
function LogoMark({
  className,
  decorative,
  title,
}: {
  className?: string;
  decorative: boolean;
  title: string;
}) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      className={className}
      role={decorative ? undefined : 'img'}
      aria-hidden={decorative ? true : undefined}
      aria-label={decorative ? undefined : title}
    >
      {decorative ? null : <title>{title}</title>}
      {/* Orbit ring + satellite in the brand fuchsia; rotated for a 3D tilt. The
          ring passes behind the sphere (drawn after) for the depth illusion. */}
      <g className="text-fuchsia-400" transform="rotate(-20 16 16)">
        <ellipse cx="16" cy="16" rx="13" ry="5.2" stroke="currentColor" strokeWidth="2.2" />
        <circle cx="29" cy="16" r="2.5" fill="currentColor" />
      </g>
      {/* The sphere — inherits the surrounding text color. */}
      <circle cx="16" cy="16" r="6.4" fill="currentColor" />
    </svg>
  );
}

/**
 * The HoloSphere logo: the orbit mark plus the two-tone wordmark. A reusable
 * `components/ui` primitive shared by the header (`NavBrand`) and the layout's
 * Suspense fallback so the brand never drifts. Directive-free, so it renders
 * from Server or Client Components alike.
 */
export function Logo({
  className,
  markClassName,
  showWordmark = true,
  title = BRAND_NAME,
  ...rest
}: LogoProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-2 font-bold tracking-tight text-white',
        className,
      )}
      {...rest}
    >
      <LogoMark
        className={cn('h-[1.4em] w-[1.4em] shrink-0', markClassName)}
        decorative={showWordmark}
        title={title}
      />
      {showWordmark ? (
        <span>
          Holo<span className="text-fuchsia-400">Sphere</span>
        </span>
      ) : null}
    </span>
  );
}
