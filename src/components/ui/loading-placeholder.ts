/**
 * The mark on every placeholder that holds a page's place while its data streams in:
 * each `<Suspense>` fallback inside `<main>` (#497). The bar at the top (`NavProgress`)
 * keeps going until none is left in `<main>`. They show only on a first visit
 * (`PageSuspense`, #618). `loading-placeholder.test.ts` finds a fallback without the
 * mark, or one a navigation would show.
 *
 * Spread it on the placeholder's outermost element: `<div {...loadingPlaceholder}>`.
 */
export const LOADING_PLACEHOLDER_ATTR = 'data-loading-placeholder';

export const loadingPlaceholder = { [LOADING_PLACEHOLDER_ATTR]: '' } as const;
