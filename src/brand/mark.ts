/**
 * The HoloSphere mark (#439, design B "波形の球"): seven rounded bars, a sound
 * wave whose lengths fit a circle, with the third bar from the right poking out
 * above it. Kept free of React and `next/og` so the header logo and the share card
 * draw the same geometry.
 *
 * The favicons are not drawn from this: at 16px and 32px the bars are redrawn on
 * the pixel grid (5 and 7 bars). Their only sources are in `src/brand/icons/`;
 * `scripts/brand/build-icons.mjs` writes the files Next serves into `src/app/`.
 */

/** The mark is drawn on a 64 × 64 grid. */
export const MARK_VIEWBOX = 64;

/** Bar width and corner radius on the 64 grid. */
export const MARK_BAR_WIDTH = 5.6;
export const MARK_BAR_RADIUS = 2.8;

/** Left edge, top and height of each bar, left to right, on the 64 grid. */
export const MARK_BARS: readonly { x: number; y: number; height: number }[] = [
  { x: 4.6, y: 27.58, height: 16.84 },
  { x: 12.8, y: 15.82, height: 40.36 },
  { x: 21, y: 11.33, height: 49.34 },
  { x: 29.2, y: 10, height: 52 },
  { x: 37.4, y: 3, height: 57.67 },
  { x: 45.6, y: 15.82, height: 40.36 },
  { x: 53.8, y: 27.58, height: 16.84 },
];

/**
 * The mark's colour on a dark background. Fixed on purpose: a talent's page
 * recolours the accent, never the brand.
 */
export const MARK_COLOR = '#8fe3ff';
/** The navy the favicons and the share card sit on. */
export const BRAND_NAVY = '#0b1226';
