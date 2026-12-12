/**
 * Runs in the browser before React hydrates (Next's `instrumentation-client` file).
 *
 * Next calls `onRouterTransitionStart` whenever a client-side navigation starts: a
 * `<Link>`, `router.push`, or back/forward. It starts the bar at the top of the window
 * (#490); the root layout's `NavCommitSignal` ends it.
 */
export { onRouterTransitionStart } from '@/components/NavProgress/nav-progress';
