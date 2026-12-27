/**
 * Controls stuck to the top of the window while the page scrolls under them: the talent
 * page's table of contents, and the tabs and chips of a talent's song list. For a direct
 * child of `PageContainer`'s padding, which it cancels and puts back.
 *
 * The band behind them (`::before`) is the page's own colour, solid, so nothing shows
 * through it (#530). The shadow carries the colour out to both edges of a window wider
 * than the page (a shadow, unlike a wider box, adds no sideways scrolling), and the clip
 * keeps it from spreading up and down. Only the band is clipped, never the controls, so
 * a focus ring on the first line shows whole.
 *
 * Until it is stuck, nothing is under it and the band is hidden, so it doesn't cut a
 * strip across the backdrop's artwork. A browser without `scroll-state()` queries always
 * shows the band.
 */
export const STICKY_BAND =
  "sticky top-0 z-30 -mx-5 px-5 [container-type:scroll-state] before:absolute before:inset-0 before:-z-10 before:bg-page before:shadow-[0_0_0_100vmax_var(--hs-page)] before:content-[''] before:[clip-path:inset(0_-100vmax)] md:-mx-10 md:px-10 [@container_not_scroll-state(stuck:top)]:before:opacity-0";
