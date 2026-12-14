/**
 * The mark on every placeholder that holds a page's place while its data streams in:
 * each `<Suspense>` fallback and each `loading.tsx` inside `<main>` (#497). With
 * Cache Components the new route commits at once with its static shell, and the
 * data arrives into these placeholders; the bar at the top (`NavProgress`) keeps
 * going until none is left in `<main>`. `loading-placeholder.test.ts` finds a
 * fallback without it.
 *
 * Spread it on the placeholder's outermost element: `<div {...loadingPlaceholder}>`.
 */
export const LOADING_PLACEHOLDER_ATTR = 'data-loading-placeholder';

export const loadingPlaceholder = { [LOADING_PLACEHOLDER_ATTR]: '' } as const;
