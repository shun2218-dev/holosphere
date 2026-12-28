import { loadingPlaceholder } from '@/components/ui/loading-placeholder';

export interface PageLoadingProps {
  /** `main` when it stands in for the whole page, `div` inside a page's own `<main>`. */
  as?: 'main' | 'div';
}

const QUIET = 'min-h-dvh w-full';

/**
 * What a first visit shows while the page's data streams in (#618): nothing but quiet
 * space, a full screen tall so the footer stays below the window. No bars or boxes: they
 * never had the shape of the page that followed. Navigations inside the site never show
 * it (`PageSuspense`).
 *
 * `aria-busy` also tells `ScrollToHash` to wait for the section it was asked for.
 */
export function PageLoading({ as = 'div' }: PageLoadingProps) {
  if (as === 'main') return <main className={QUIET} aria-busy="true" {...loadingPlaceholder} />;
  return <div className={QUIET} aria-busy="true" {...loadingPlaceholder} />;
}
