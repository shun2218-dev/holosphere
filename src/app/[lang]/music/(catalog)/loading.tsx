import { loadingPlaceholder } from '@/components/ui/loading-placeholder';
import { PageContainer } from '@/components/ui/PageContainer';

const CARD_SKELETONS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

/**
 * Streaming fallback for the music catalog route. With Cache Components this is
 * prefetched, so navigating to /music feels instant while the cached catalog
 * read resolves. Mirrors the real page's frame — title block, search box,
 * filter-chip rows, then the 2/3/4-column card grid — so nothing shifts when
 * the content lands.
 *
 * It lives in the `(catalog)` route group so that it wraps `/music` only. In
 * `music/` it also wrapped the song hubs, and a page under a `loading.tsx` has
 * already sent its 200 before it can call `notFound()` (#284).
 */
export default function Loading() {
  return (
    <PageContainer gap="md" aria-busy="true" {...loadingPlaceholder}>
      <div className="space-y-3">
        <div className="h-10 w-40 animate-pulse rounded bg-white/10 motion-reduce:animate-none" />
        <div className="h-4 w-full max-w-2xl animate-pulse rounded bg-white/5 motion-reduce:animate-none" />
      </div>
      {/* The search box: an underline, and nothing in it yet. */}
      <div className="h-[60px] border-accent border-b-2 md:h-[77px]" />
      <div className="flex flex-col gap-2">
        <div className="h-8 w-72 max-w-full animate-pulse rounded-full bg-white/5 motion-reduce:animate-none" />
        <div className="h-8 w-96 max-w-full animate-pulse rounded-full bg-white/5 motion-reduce:animate-none" />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
        {CARD_SKELETONS.map((id) => (
          <div
            key={id}
            className="aspect-[3/4] animate-pulse rounded-2xl border border-white/10 bg-white/[0.03] motion-reduce:animate-none"
          />
        ))}
      </div>
    </PageContainer>
  );
}
