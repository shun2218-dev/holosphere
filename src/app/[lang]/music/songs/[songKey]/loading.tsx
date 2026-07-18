import { PageContainer } from '@/components/ui/PageContainer';

const CARD_SKELETONS = ['a', 'b', 'c', 'd'];

/**
 * Streaming fallback for the song-hub route (issue #156). Mirrors the real
 * page's frame — breadcrumb, song title block, controls row, then the stack of
 * horizontal lineage cards — so nothing shifts when the content lands.
 */
export default function Loading() {
  return (
    <PageContainer gap="md" aria-busy="true">
      <div className="h-5 w-40 animate-pulse rounded bg-white/10 motion-reduce:animate-none" />
      <div className="space-y-3">
        <div className="h-10 w-72 max-w-full animate-pulse rounded bg-white/10 motion-reduce:animate-none" />
        <div className="h-4 w-52 animate-pulse rounded bg-white/5 motion-reduce:animate-none" />
      </div>
      <div className="h-8 w-96 max-w-full animate-pulse rounded-full bg-white/5 motion-reduce:animate-none" />
      <div className="flex flex-col gap-4">
        {CARD_SKELETONS.map((id) => (
          <div
            key={id}
            className="h-32 animate-pulse rounded-2xl border border-white/10 bg-white/[0.03] motion-reduce:animate-none"
          />
        ))}
      </div>
    </PageContainer>
  );
}
